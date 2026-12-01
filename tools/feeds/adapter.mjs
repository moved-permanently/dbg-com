/**
 * The onboarding kit for new feeds (order 100): a small declarative mapping per feed turns a sample
 * (CSV, JSON, XML or RSS/Atom) into our normalized records: news items in the shape of the EQS
 * import (POST /api/import/eqs: type, issuer, isin, wkn, headline, paragraphs, date) or instrument
 * rows of the instrument import (POST /api/import/instruments: isin, name, type, venue and the
 * optional columns). Pure: nothing here reads the network or writes anything. The dry-run CLI is
 * tools/feeds/try.mjs; the guide docs/feeds.md; tests test/feeds-adapter.test.mjs.
 *
 * A mapping (tools/feeds/mappings/*.json):
 *   { "name", "target": "news" | "instruments", "format": "csv" | "json" | "xml" | "rss",
 *     "records": "path.to.list" (json, xml; rss: rss.channel.item or feed.entry by itself),
 *     "csv": { "delimiter": ";" }, "key": "id" | ["guid", "id"] (duplicates; default per target),
 *     "fields": { "<our field>": "source.path" | { "from": path | [fallbacks], "type": "text" |
 *       "paragraphs" | "number" | "date" | "day" | "isin" | "map" | "value", "decimal": ",",
 *       "map": { "Source": "ours" }, "value": constant, "default": …, "nulls": ["open end"] } },
 *     "required": [extra required fields] }
 * Paths: dot segments, a number picks from a list (else its first item), @name an XML attribute.
 */
import { berlinToIso } from '../workers/dbg-edge/src/api/eurex.js';
import { parseInstruments, validIsin } from '../workers/dbg-edge/src/import/instruments.js';
import { eqsPage } from '../workers/dbg-edge/src/import/render.js';

/* ---------- parsing the four formats ---------- */

/** CSV into objects by the header row: a delimiter, quotes, "" in quotes, line breaks in quotes */
export function parseCsv(text, delimiter = ',') {
  const src = String(text).replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [head = [], ...body] = rows.filter((r) => r.some((c) => c.trim()));
  const names = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? '').trim()])));
}

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return ENTITIES[e.toLowerCase()] ?? all;
});

/**
 * XML into plain objects: { root: node }; a node with neither attributes nor child elements is
 * its text, else an object with "@attr" keys, children by name (repeated ones as a list) and
 * "#text". CDATA is kept as text; comments, the declaration and a DOCTYPE are skipped.
 */
export function parseXml(text) {
  const src = String(text).replace(/^﻿/, '');
  let i = 0;
  const fail = (why) => { throw new Error(`XML: ${why} at character ${i}`); };
  const skip = () => {
    for (;;) {
      while (/\s/.test(src[i] || '')) i += 1;
      if (src.startsWith('<?', i)) i = src.indexOf('?>', i) + 2;
      else if (src.startsWith('<!--', i)) i = src.indexOf('-->', i) + 3;
      else if (src.startsWith('<!DOCTYPE', i)) i = src.indexOf('>', i) + 1;
      else return;
      if (i <= 1) fail('unclosed declaration or comment');
    }
  };
  function element() {
    const open = /^<([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/.exec(src.slice(i));
    if (!open) fail('expected an element');
    i += open[0].length;
    const [, name, attrText, selfClosing] = open;
    const attrs = {};
    attrText.replace(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (all, k, a, b) => { attrs[`@${k}`] = decode(a ?? b); });
    const children = {};
    let textValue = '';
    let hasChildren = false;
    if (!selfClosing) {
      for (;;) {
        if (i >= src.length) fail(`<${name}> is not closed`);
        if (src.startsWith('</', i)) {
          const close = /^<\/([\w.:-]+)\s*>/.exec(src.slice(i));
          if (!close || close[1] !== name) fail(`</${close?.[1]}> does not close <${name}>`);
          i += close[0].length;
          break;
        }
        if (src.startsWith('<![CDATA[', i)) {
          const end = src.indexOf(']]>', i);
          if (end < 0) fail('unclosed CDATA');
          textValue += src.slice(i + 9, end);
          i = end + 3;
        } else if (src.startsWith('<!--', i)) {
          i = src.indexOf('-->', i) + 3;
        } else if (src[i] === '<') {
          const [childName, child] = element();
          hasChildren = true;
          if (childName in children) children[childName] = [].concat(children[childName], [child]);
          else children[childName] = child;
        } else {
          const next = src.indexOf('<', i);
          textValue += decode(src.slice(i, next < 0 ? src.length : next));
          i = next < 0 ? src.length : next;
        }
      }
    }
    if (!hasChildren && !Object.keys(attrs).length) return [name, textValue.trim()];
    const node = { ...attrs, ...children };
    if (textValue.trim()) node['#text'] = textValue.trim();
    return [name, node];
  }
  skip();
  const [name, node] = element();
  return { [name]: node };
}

/* ---------- paths and conversions ---------- */

/** the value at a dot path (or the first of fallback paths that has one) */
export function getPath(record, path) {
  if (Array.isArray(path)) {
    for (const p of path) {
      const v = getPath(record, p);
      if (v !== undefined && v !== null && v !== '' && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) return v;
    }
    return undefined;
  }
  return String(path).split('.').reduce((cur, seg) => {
    if (cur === undefined || cur === null) return undefined;
    if (/^\d+$/.test(seg)) return Array.isArray(cur) ? cur[Number(seg)] : (seg === '0' ? cur : undefined);
    const here = Array.isArray(cur) ? cur[0] : cur;
    return typeof here === 'object' && here !== null ? here[seg] : undefined;
  }, record);
}

/** the text of a value: an XML node's #text, a list's first item, numbers as written */
function textOf(v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return textOf(v[0]);
  if (typeof v === 'object') return textOf(v['#text']);
  return String(v);
}
const stripTags = (s) => decode(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function toDate(text) {
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (de) {
    const [, d, m, y, hh = '00', mm = '00', ss = '00'] = de;
    const local = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm}:${ss}`;
    if (!validDay(local.slice(0, 10))) return null;
    return new Date(berlinToIso(local));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return validDay(text) ? new Date(berlinToIso(`${text}T00:00:00`)) : null;
  const t = Date.parse(text);
  return Number.isNaN(t) ? null : new Date(t);
}
function validDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
function toDay(text) {
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const day = de ? `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}` : (/^(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null);
  return day && validDay(day) ? day : null;
}

/** a source value converted by a field spec: { value } or { error } */
export function convert(raw, spec = {}) {
  if (spec.type === 'value') return { value: spec.value };
  const text = textOf(raw).trim();
  if (!text) return { value: spec.default !== undefined ? spec.default : undefined };
  if ((spec.nulls || []).includes(text)) return { value: null };
  switch (spec.type || 'text') {
    case 'text': return { value: stripTags(text) };
    case 'paragraphs': {
      const parts = /<(p|br|div)\b/i.test(text) ? text.split(/<\/p>|<br\s*\/?>|<\/div>/i) : text.split(/\n\s*\n/);
      return { value: parts.map(stripTags).filter(Boolean) };
    }
    case 'number': {
      const clean = spec.decimal === ',' ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
      const n = Number(clean.replace(/\s/g, ''));
      return Number.isFinite(n) && clean.trim() ? { value: n } : { error: `not a number: ${text}` };
    }
    case 'date': {
      const d = toDate(text);
      return d ? { value: d.toISOString() } : { error: `not a date: ${text}` };
    }
    case 'day': {
      const d = toDay(text);
      return d ? { value: d } : { error: `not a date: ${text}` };
    }
    case 'isin': return { value: text.toUpperCase() };
    case 'map': {
      if (spec.map && text in spec.map) return { value: spec.map[text] };
      return spec.default !== undefined ? { value: spec.default } : { error: `no mapping for "${text}"` };
    }
    default: return { error: `unknown type ${spec.type}` };
  }
}
const KIND = {
  date: 'bad-date', day: 'bad-date', number: 'bad-number', map: 'bad-value',
};

/* ---------- mapping, validation, import preview ---------- */

function sourceRecords(mapping, text) {
  const list = (v) => (v === undefined || v === null ? [] : [].concat(v));
  switch (mapping.format) {
    case 'csv': return parseCsv(text, mapping.csv?.delimiter || ',');
    case 'json': {
      const doc = JSON.parse(text);
      return list(mapping.records ? getPath(doc, mapping.records) : doc);
    }
    case 'xml': return list(getPath(parseXml(text), mapping.records));
    case 'rss': {
      const doc = parseXml(text);
      if (mapping.records) return list(getPath(doc, mapping.records));
      return list(doc.rss?.channel?.item ?? doc.feed?.entry ?? doc['rdf:RDF']?.item);
    }
    default: throw new Error(`unknown format ${mapping.format}: csv, json, xml or rss`);
  }
}

/** the sample's records in our shape: { records, keys, issues: [{ record, field, kind, message }] } */
export function mapRecords(mapping, text) {
  const issues = [];
  const keys = [];
  const records = sourceRecords(mapping, text).map((raw, i) => {
    const out = {};
    Object.entries(mapping.fields).forEach(([field, specIn]) => {
      const spec = typeof specIn === 'string' ? { from: specIn } : specIn;
      const { value, error } = convert(spec.type === 'value' ? undefined : getPath(raw, spec.from), spec);
      if (error) issues.push({ record: i + 1, field, kind: KIND[spec.type] || 'bad-value', message: error });
      else if (value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length)) out[field] = value;
    });
    keys.push(mapping.key ? textOf(getPath(raw, mapping.key)) : '');
    return out;
  });
  return { records, keys, issues };
}

const REQUIRED = { news: ['headline', 'date'], instruments: ['isin', 'name', 'type', 'venue'] };
const INSTRUMENT_COLUMNS = ['isin', 'name', 'type', 'venue', 'wkn', 'symbol', 'issuer', 'underlying', 'currency', 'maturity', 'strike', 'segment'];

/** the validation report: { records, valid, issues (by record), byKind } */
export function validate(mapping, { records, keys, issues: found }) {
  const issues = [...found];
  const required = [...new Set([...REQUIRED[mapping.target], ...(mapping.required || [])])];
  const seen = new Map();
  records.forEach((r, i) => {
    const n = i + 1;
    required.forEach((f) => {
      if (r[f] === undefined && !found.some((x) => x.record === n && x.field === f)) {
        issues.push({ record: n, field: f, kind: 'missing', message: `${f} is empty` });
      }
    });
    if (r.isin && !validIsin(r.isin)) issues.push({ record: n, field: 'isin', kind: 'bad-isin', message: `${r.isin} is no valid ISIN (format or check digit)` });
    const key = mapping.target === 'instruments' ? r.isin : (keys[i] || `${r.headline}|${r.date}`);
    if (key) {
      if (seen.has(key)) issues.push({ record: n, field: mapping.target === 'instruments' ? 'isin' : 'key', kind: 'duplicate', message: `the same as record ${seen.get(key)}` });
      else seen.set(key, n);
    }
  });
  issues.sort((a, b) => a.record - b.record);
  const withIssues = new Set(issues.map((x) => x.record));
  const byKind = issues.reduce((acc, x) => ({ ...acc, [x.kind]: (acc[x.kind] || 0) + 1 }), {});
  return {
    records: records.length, valid: records.length - withIssues.size, issues, byKind,
  };
}

const csvCell = (v) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * what the import would get: instruments: the CSV file(s) of 500 rows, checked with the import's own
 * parser ({ accepted, files, rows, body, error }); news: the page each item would become
 * ({ accepted, pages: [{ path, title }], error })
 */
export function importPreview(target, records) {
  if (target === 'instruments') {
    const columns = INSTRUMENT_COLUMNS.filter((c, i) => i < 4 || records.some((r) => r[c] !== undefined));
    const files = [];
    for (let i = 0; i < records.length; i += 500) {
      files.push([columns.join(','), ...records.slice(i, i + 500).map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\n'));
    }
    try {
      files.forEach((f) => parseInstruments(f));
      return {
        accepted: true, files: files.length, rows: records.length, body: files[0] || '',
      };
    } catch (e) {
      return {
        accepted: false, files: files.length, rows: records.length, body: files[0] || '', error: e.message,
      };
    }
  }
  const pages = [];
  try {
    records.forEach((r) => {
      const p = eqsPage(r);
      pages.push({ path: p.path, title: p.title });
    });
    return { accepted: true, pages };
  } catch (e) {
    return { accepted: false, pages, error: e.message };
  }
}

const SAME = (a, b) => String(a ?? '') === String(b ?? '');

/**
 * The dry run: mapped records, the report, the import preview and, with `lookup(kind, key)`
 * (instrument: the live row or null; page: true when it exists), what the import would change.
 */
export async function dryRun(mapping, text, { lookup = null, first = 3 } = {}) {
  const mapped = mapRecords(mapping, text);
  const report = validate(mapping, mapped);
  const preview = importPreview(mapping.target, mapped.records);
  let changes = null;
  if (lookup) {
    changes = [];
    if (mapping.target === 'instruments') {
      for (const r of mapped.records.filter((x) => x.isin)) {
        // eslint-disable-next-line no-await-in-loop
        const live = await lookup('instrument', r.isin);
        if (!live) changes.push({ key: r.isin, change: 'new' });
        else {
          const fields = INSTRUMENT_COLUMNS.filter((c) => c !== 'isin' && c in live && r[c] !== undefined && !SAME(live[c], r[c]))
            .map((c) => ({ field: c, from: live[c], to: r[c] }));
          changes.push({ key: r.isin, change: fields.length ? 'update' : 'unchanged', fields });
        }
      }
    } else {
      for (const p of preview.pages) {
        // eslint-disable-next-line no-await-in-loop
        const exists = await lookup('page', p.path);
        changes.push({ key: p.path, change: exists ? 'update' : 'new' });
      }
    }
  }
  return {
    name: mapping.name, target: mapping.target, format: mapping.format, first: mapped.records.slice(0, first), report, preview, changes,
  };
}

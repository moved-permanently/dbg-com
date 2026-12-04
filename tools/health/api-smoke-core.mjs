/**
 * The pure parts of the nightly API smoke test (order 125, tools/health/api-smoke.mjs): the plan
 * (every GET example address of the OpenAPI description, the same the API page links), the
 * GraphQL examples of the API page, and the verdict per answer: HTTP 200 and the documented shape
 * (the description's JSON Schema subset for JSON; a well-formed feed, page or text otherwise).
 * Tests: test/api-smoke.test.mjs.
 */
import { endpointGroups } from '../../blocks/api-index/api-index-core.js';

const typeOf = (v) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
};

/** the errors of a value against a schema of the description ($ref, type, enum, required, additionalProperties, anyOf, items) */
export function schemaErrors(spec, schemaIn, value, at = '$') {
  let schema = schemaIn;
  if (schema?.$ref) {
    schema = spec.components?.schemas?.[schema.$ref.replace('#/components/schemas/', '')];
    if (!schema) return [`${at}: unknown $ref ${schemaIn.$ref}`];
  }
  if (!schema || Object.keys(schema).length === 0) return [];
  if (schema.anyOf) {
    const results = schema.anyOf.map((s) => schemaErrors(spec, s, value, at));
    return results.some((r) => !r.length) ? [] : [`${at}: matches none of anyOf (${results.map((r) => r[0]).join(' | ')})`];
  }
  if (schema.type) {
    const types = [].concat(schema.type);
    const t = typeOf(value);
    if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) return [`${at}: ${t}, want ${types.join('|')}`];
  }
  const errors = [];
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: ${JSON.stringify(value)} not in enum`);
  if (typeOf(value) === 'object') {
    const props = schema.properties || {};
    (schema.required || []).forEach((k) => { if (!(k in value)) errors.push(`${at}: missing ${k}`); });
    Object.entries(value).forEach(([k, v]) => {
      if (props[k]) errors.push(...schemaErrors(spec, props[k], v, `${at}.${k}`));
      else if (schema.additionalProperties === false) errors.push(`${at}: unexpected ${k}`);
      else if (typeof schema.additionalProperties === 'object') errors.push(...schemaErrors(spec, schema.additionalProperties, v, `${at}.${k}`));
    });
  }
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => errors.push(...schemaErrors(spec, schema.items, v, `${at}[${i}]`)));
  return errors;
}

const KINDS = [
  ['application/json', 'json'], ['application/vnd.cyclonedx+json', 'json'], ['application/rss+xml', 'rss'], ['application/atom+xml', 'atom'],
  ['text/html', 'html'], ['text/markdown', 'text'], ['text/plain', 'text'],
];

/**
 * every GET with its example address (as the api-index block builds it), what kind of answer
 * it documents and, for JSON, its schema: [{ method, path, url, kind, type, schema }]
 */
export function smokePlan(spec) {
  return endpointGroups(spec).flatMap((g) => g.endpoints).filter((e) => e.method === 'GET' && e.example).map((e) => {
    const content = spec.paths[e.path].get.responses?.['200']?.content || {};
    const [type, kind] = KINDS.find(([t]) => content[t]) || ['', 'text'];
    return {
      method: 'GET',
      path: e.path,
      url: e.example,
      kind,
      type,
      schema: content[type]?.schema || null,
      // order 204: a path parameter whose value must come from a list answer (x-example-from)
      from: spec.paths[e.path].get['x-example-from'] || null,
    };
  });
}

/**
 * the address to check for an entry whose parameter comes from a list (order 204: a vendor number
 * of GET /api/vendors, as DBG's files change the numbers): the value at from.pick (dotted, array
 * indexes as numbers) of the list's answer in place of {param}; the entry's own example without a
 * hint; null when the list has no such value
 */
export function exampleFromList(entry, listBody) {
  if (!entry?.from) return entry?.url ?? null;
  const value = String(entry.from.pick).split('.').reduce((v, k) => (v == null ? v : v[k]), listBody);
  if (value === undefined || value === null || value === '') return null;
  return entry.path.replace(`{${entry.from.param}}`, encodeURIComponent(String(value)));
}

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'",
};
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
  if (ENTITIES[e]) return ENTITIES[e];
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return all;
});

/** the graphql-example block's queries in a page's .plain.html: [{ title, query }] */
export function graphqlQueries(html) {
  const at = String(html).indexOf('class="graphql-example"');
  if (at < 0) return [];
  const block = html.slice(at);
  const rows = [...block.matchAll(/<div>\s*<div>([\s\S]*?)<\/div>\s*<div>\s*<pre><code>([\s\S]*?)<\/code><\/pre>/g)];
  return rows.map(([, title, query]) => ({ title: decode(title.replace(/<[^>]+>/g, '')).trim(), query: decode(query).trim() }));
}

/** the problems of an answer { status, type, text } for a plan entry; [] when it is as documented */
export function answerProblems(spec, entry, { status, type, text }) {
  if (status !== 200) return [`HTTP ${status}`];
  // a JSON answer with its documented media type (application/json, or one like application/vnd.cyclonedx+json)
  const want = entry.kind === 'json' ? entry.type || 'application/json' : { rss: 'application/rss+xml', atom: 'application/atom+xml', html: 'text/html' }[entry.kind];
  if (want && !String(type || '').startsWith(want)) return [`content-type ${type}, want ${want}`];
  if (entry.kind === 'json') {
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return ['not JSON'];
    }
    return entry.schema ? schemaErrors(spec, entry.schema, body).slice(0, 5) : [];
  }
  if (entry.kind === 'rss') return /<rss\b[^>]*version="2\.0"[\s\S]*<channel>/.test(text) ? [] : ['no RSS 2.0 <channel>'];
  if (entry.kind === 'atom') return /<feed\b[\s\S]*<id>/.test(text) ? [] : ['no Atom <feed> with an <id>'];
  if (entry.kind === 'html') return /<html\b[\s\S]*<h1\b/i.test(text) ? [] : ['no HTML page with an <h1>'];
  return String(text || '').trim() ? [] : ['empty body'];
}

/** the problems of a GraphQL answer { status, body }: HTTP 200, no errors, every root field with data */
export function graphqlProblems({ status, body }) {
  const problems = [];
  if (status !== 200) problems.push(`HTTP ${status}`);
  if (body?.errors?.length) problems.push(`errors: ${body.errors.map((e) => e.message).join('; ')}`);
  if (!problems.length) {
    Object.entries(body?.data || {}).filter(([, v]) => v === null).forEach(([k]) => problems.push(`data.${k} is null`));
    if (!body?.data) problems.push('no data');
  }
  return problems;
}

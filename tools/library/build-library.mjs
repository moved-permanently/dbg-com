#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Builds a site's DA block library (/library/blocks/<block>.html and /library/blocks.json) for
 * the DA Blocks panel, the Experience Workspace insert dialog and the Edit Block extension
 * (adobe-rnd/ew-extensions tools/block-editor, a3133e0). It only writes local files.
 *
 * Every block table gets an H2 right before it, "<Block title>: <plain words> (<options exactly
 * as in the table header>)", and a library-metadata table right after it with description (what
 * it looks like and when to use it, then how many pages use it), searchtags and fields (one label
 * per field, mirroring the table's rows; multi blocks: the first item only). Cells are written as
 * the DA editor stores them. Words and labels: ./spec.mjs. blocks.json: the sheets blocks (name,
 * path), editor (block | multi) and options (blocks, key, values).
 *
 * Samples: --src <dir> holds the current library documents (<block>.html, DA source); their
 * tables are kept in order, with their sample content. --add <block[:options]>,… adds an entry for
 * a variant the pages use, its sample a page block cut to the model most of the variant's blocks
 * share (structure.mjs chooseModel, trimToModel; a site without a library starts from --add).
 * Usage: --pages <dir> holds the DA source of the site's pages
 * (<path>.html, as ~/projects/dbg/work/block-library-2026-12-18/pages/scan.py reads them).
 *
 * usage: node tools/library/build-library.mjs --site dbg-com --pages <dir> --out <dir>
 *          [--src <dir>] [--add cards:listing,teaser] [--used] [--columns] [--refit]
 *   --used: add an entry for every block and variant the pages use that has a spec and none yet
 *   --refit: a variant whose first entry fits fewer than half of its pages gets the shape most of
 *            its page blocks share as its first entry; the old one stays if 3 pages fit it
 * Then: node tools/library/check-library.mjs --site <site> --lib <out> --pages <dir>
 */
import {
  readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import {
  parse, describeBlockDiv, variantKey, chooseModel, chooseModels, trimToModel, libraryEntries,
  fitPages,
} from './structure.mjs';
import {
  headingText, defaultLabels, fieldsTableHtml, metadataHtml, usageSentence, indexSheets,
  normalizeBlockHtml,
} from './compose.mjs';
import { SPEC, OPTIONS } from './spec.mjs';

const ORG = 'moved-permanently';
const argv = process.argv.slice(2);
const opt = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const SITE = opt('site');
const OUT = opt('out');
const PAGES = opt('pages');
const SRC = opt('src');
if (!SITE || !OUT || !PAGES) throw new Error('usage: build-library.mjs --site <site> --pages <dir> --out <dir> [--src <dir>] [--add …] [--used]');

/** the page blocks (not page or section metadata) of every page: variant key -> [{path, block}] */
function pageBlocks(dir) {
  const files = [];
  const walk = (d) => readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.html')) files.push(p);
  });
  walk(dir);
  const usage = new Map();
  files.sort().forEach((file) => {
    const path = `/${relative(dir, file).replace(/\.html$/, '')}`.replace(/\/index$/, '/');
    const doc = parse(readFileSync(file, 'utf8'));
    doc.querySelectorAll('main > div > div[class]').forEach((block) => {
      const [name] = block.className.trim().split(/\s+/);
      if (['metadata', 'section-metadata', 'library-metadata'].includes(name)) return;
      const d = describeBlockDiv(block);
      const key = variantKey(d.name, d.variant);
      if (!usage.has(key)) usage.set(key, { name: d.name, variant: d.variant, uses: [] });
      usage.get(key).uses.push({ path, block });
    });
  });
  return usage;
}

const usage = pageBlocks(PAGES);
const pagesOf = (key) => [...new Set((usage.get(key)?.uses || []).map((u) => u.path))];

/** the spec of an entry: its words and description start, by options and occurrence */
function words(name, variant, n) {
  const spec = SPEC[name];
  if (!spec) throw new Error(`no spec for block ${name}`);
  const id = n > 1 ? `${variant}#${n}` : variant;
  const v = spec.variants[id];
  if (!v) throw new Error(`no spec for ${name} (${id})`);
  return v;
}

/** a block as the editor stores it and its Fields table (multi: the first item; no rows: header) */
function fieldsFor(block) {
  const spec = SPEC[describeBlockDiv(block).name];
  const html = normalizeBlockHtml(block);
  const t = describeBlockDiv(parse(html).querySelector('body > div'));
  if (spec.multi) {
    if (!t.rows.length) return { html, fields: '' };
    const item = spec.columnLabels
      ? t.rows[0].cells.map((c, i) => c.fields.map((_, fi) => `Column ${i + 1}${fi ? `, line ${fi + 1}` : ''}`))
      : spec.labels?.item;
    // an item is content, never a key/value setting ("Institutionelle Investoren | 90,0%")
    const labels = defaultLabels({ ...t.rows[0], key: '' }, item);
    return { html, fields: fieldsTableHtml([t.rows[0]], [labels]) };
  }
  const labels = t.rows.map((r, i) => defaultLabels(r, spec.labels?.[i]));
  return { html, fields: fieldsTableHtml(t.rows, labels) };
}

/** how many of a variant's pages resolve against a block as its library entry */
function fitOf(block, uses) {
  const { html, fields } = fieldsFor(block);
  const [entry] = libraryEntries(`<main><div>${html}${metadataHtml({ fields })}</div></main>`);
  return fitPages(entry, uses, !!SPEC[entry.name].multi).length;
}

const columns = (n) => (n === 1 ? '1 column' : `${n} columns`);

/**
 * an entry's HTML: H2, the block as the editor stores it, its library-metadata; extra: an entry
 * --columns added (the variant's words); byColumns blocks name their column count
 */
function entryHtml(block, n, extra) {
  const d = describeBlockDiv(block);
  const spec = SPEC[d.name];
  const [base, sentence] = words(d.name, d.variant, extra ? 1 : n);
  const plain = spec.byColumns && d.rows.length ? `${base}, ${columns(d.rows[0].cells.length)}` : base;
  const indexed = pagesOf(variantKey(d.name, d.variant));
  const pages = !indexed.length && spec.usedOn ? [spec.usedOn] : indexed;
  const { html, fields } = fieldsFor(block);
  const entry = {
    block: d.name,
    variant: d.variant,
    n,
    heading: headingText(spec.title, plain, d.variant),
    pages: pages.length,
  };
  return {
    entry,
    html: `<h2>${entry.heading.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</h2>\n${html}\n${metadataHtml({
      description: `${sentence}. ${usageSentence(pages)}`,
      searchtags: spec.tags,
      fields,
    })}`,
  };
}

/** one library document from sections of [block, extra content after it] */
function documentHtml(name, sections) {
  const counts = new Map();
  const entries = [];
  const body = sections.map((items) => `<div>\n${items.map(({ block, after, extra }) => {
    const d = describeBlockDiv(block);
    const k = variantKey(d.name, d.variant);
    if (!extra) counts.set(k, (counts.get(k) || 0) + 1);
    const { entry, html } = entryHtml(block, counts.get(k) || 1, extra);
    entries.push(entry);
    return `${html}${after.length ? `\n${after.map((el) => el.outerHTML).join('\n')}` : ''}`;
  }).join('\n')}\n</div>`).join('\n');
  return { entries, html: `<body><header></header><main>${body}</main><footer></footer></body>\n` };
}

/**
 * The sections of a current library document: per section its blocks, each with the elements
 * that followed it (sample text) other than its metadata; headings right before a block go
 * (the entry gets its own), other leading content is kept after the first block.
 */
function currentSections(html) {
  const doc = parse(html);
  return [...doc.querySelectorAll('main > div')].map((section) => {
    const items = [];
    let lead = [];
    [...section.children].forEach((el) => {
      if (el.classList.contains('library-metadata')) return;
      if (el.tagName === 'DIV') {
        items.push({ block: el, after: [] });
        lead = [];
        return;
      }
      const next = el.nextElementSibling;
      if (/^H[1-6]$/.test(el.tagName) && next?.tagName === 'DIV' && !next.classList.contains('library-metadata')) return;
      if (items.length) items[items.length - 1].after.push(el);
      else lead.push(el);
    });
    if (lead.length && items.length) items[0].after.unshift(...lead);
    return items;
  }).filter((items) => items.length);
}

/**
 * a sample for a variant the pages use: of the blocks that fit the model most of its blocks share
 * (structure.mjs chooseModel), the first (pages sorted), cut to the model
 */
function sampleBlock(key) {
  const u = usage.get(key);
  if (!u) throw new Error(`no page uses ${key}`);
  const multi = !!SPEC[u.name]?.multi;
  const m = chooseModel(u.uses.map((x) => x.block), multi);
  const from = u.uses.find((x) => x.block === m.sample).path;
  return {
    block: trimToModel(m.sample, m.model, multi), from, fits: m.fits, of: u.uses.length,
  };
}

const docs = new Map();
if (SRC) {
  readdirSync(SRC).filter((f) => f.endsWith('.html')).sort().forEach((f) => {
    docs.set(f.replace(/\.html$/, ''), currentSections(readFileSync(join(SRC, f), 'utf8')));
  });
}
// --refit: a variant whose first entry fits fewer than half of its pages gets the shape most of its
// page blocks share as its first entry (chooseModel, cut to it); the old sample stays as a later
// entry only where at least 3 pages fit it
const refits = [];
if (argv.includes('--refit')) {
  [...docs.entries()].forEach(([name, sections]) => {
    const multi = !!SPEC[name]?.multi;
    const seen = new Set();
    sections.flat().forEach((item) => {
      const d = describeBlockDiv(item.block);
      const key = variantKey(d.name, d.variant);
      if (seen.has(key)) return;
      seen.add(key);
      const uses = usage.get(key)?.uses || [];
      const pages = pagesOf(key).length;
      const fit = fitOf(item.block, uses);
      if (pages < 2 || fit * 2 >= pages) return;
      const m = chooseModel(uses.map((u) => u.block), multi);
      const sample = trimToModel(m.sample, m.model, multi);
      const now = fitOf(sample, uses);
      if (now <= fit) {
        refits.push(`${key}: first entry ${fit}/${pages}, no shape fits more`);
        return;
      }
      const at = sections.findIndex((sec) => sec.includes(item));
      const fresh = { block: sample, after: [] };
      sections.splice(at, 0, [fresh]);
      const from = uses.find((u) => u.block === m.sample).path;
      if (fit < 3) {
        const sec = sections[at + 1];
        fresh.after = item.after;
        sec.splice(sec.indexOf(item), 1);
        if (!sec.length) sections.splice(at + 1, 1);
      }
      refits.push(`${key}: first entry ${fit}/${pages} -> ${now}/${pages} (from ${from})${fit < 3 ? ', old sample dropped' : ', old sample kept second'}`);
    });
  });
}
refits.forEach((r) => console.log(`refit ${r}`));

const have = new Set([...docs.values()].flat(2).map(({ block }) => {
  const d = describeBlockDiv(block);
  return variantKey(d.name, d.variant);
}));
const adds = (opt('add') || '').split(',').filter(Boolean).map((a) => {
  const [name, options = ''] = a.split(':');
  return variantKey(name, options.split('+').join(','));
});
if (argv.includes('--used')) {
  [...usage.entries()].filter(([, u]) => SPEC[u.name]?.variants[u.variant])
    .forEach(([key]) => adds.push(key));
}
const added = [];
[...new Set(adds)].filter((key) => !have.has(key)).forEach((key) => {
  const {
    block, from, fits, of,
  } = sampleBlock(key);
  const { name } = describeBlockDiv(block);
  if (!docs.has(name)) docs.set(name, []);
  docs.get(name).push([{ block, after: [] }]);
  added.push(`${key} (from ${from}, its model fits ${fits} of ${of} blocks)`);
});

// --columns: for blocks whose items are table rows (spec byColumns), an entry per further column
// count at least 3 blocks of the variant use, so the extension finds one that fits
if (argv.includes('--columns')) {
  [...docs.entries()].filter(([name]) => SPEC[name]?.byColumns).forEach(([, sections]) => {
    const own = sections.flat().map(({ block }) => describeBlockDiv(block));
    [...new Set(own.map((d) => variantKey(d.name, d.variant)))].forEach((key) => {
      const counts = new Set(own.filter((d) => variantKey(d.name, d.variant) === key)
        .map((d) => d.rows[0]?.cells.length));
      chooseModels((usage.get(key)?.uses || []).map((x) => x.block), true).forEach((m) => {
        const n = m.model[0].length;
        if (counts.has(n)) return;
        counts.add(n);
        sections.push([{ block: trimToModel(m.sample, m.model, true), after: [], extra: true }]);
        added.push(`${key}, ${columns(n)} (fits ${m.fits} blocks)`);
      });
    });
  });
}

mkdirSync(join(OUT, 'blocks'), { recursive: true });
const manifest = [];
const names = [...docs.keys()].sort();
names.forEach((name) => {
  const { entries, html } = documentHtml(name, docs.get(name));
  writeFileSync(join(OUT, 'blocks', `${name}.html`), html);
  manifest.push(...entries.map((e) => ({ doc: name, ...e })));
});
const base = `https://content.da.live/${ORG}/${SITE}/library/blocks`;
const index = indexSheets({
  blocks: names.map((n) => ({ name: SPEC[n].title, path: `${base}/${n}` })),
  editor: names.filter((n) => SPEC[n].multi).map((n) => ({ block: n, property: 'multi' })),
  options: OPTIONS.map((o) => ({ ...o, blocks: o.blocks.split(', ').filter((b) => names.includes(b)).join(', ') }))
    .filter((o) => o.blocks),
});
writeFileSync(join(OUT, 'blocks.json'), `${JSON.stringify(index, null, 2)}\n`);
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
// every variant the pages use, with its pages, for the checker and the report
const used = Object.fromEntries([...usage.entries()].map(([k, u]) => [k, {
  name: u.name, variant: u.variant, pages: pagesOf(k).length, blocks: u.uses.length,
}]));
writeFileSync(join(OUT, 'usage.json'), `${JSON.stringify(used, null, 1)}\n`);
const missing = Object.entries(used)
  .filter(([k]) => !have.has(k) && !added.some((a) => a.startsWith(k)));
console.log(`build-library ${SITE}: ${names.length} documents, ${manifest.length} entries, editor ${index.editor?.data.length || 0}, options ${index.options?.data.length || 0}${added.length ? `; added ${added.join('; ')}` : ''}`);
console.log(`  variants on pages without an entry: ${missing.length}${existsSync(PAGES) ? '' : ' (no pages)'}`);
missing.sort((a, b) => b[1].pages - a[1].pages).forEach(([, u]) => console.log(`    ${u.name}${u.variant ? ` (${u.variant})` : ''}: ${u.pages} pages`));

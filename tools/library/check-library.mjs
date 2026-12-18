#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Checks a block library offline as the Edit Block extension (adobe-rnd/ew-extensions
 * tools/block-editor, a3133e0) reads it:
 *
 * 1. Library: every entry's fields against its own table (fields.js buildBlockFieldDefinitions:
 *    a single "Fields" header cell, then one label row per template row, multi blocks from the
 *    index's editor sheet exactly one; per cell one label per field), a heading right before
 *    every table, metadata right after it, the index's first sheet the blocks list.
 * 2. Fit: for every variant the pages use, how many of its pages resolve against the variant's
 *    first entry (every labelled field of every block of the variant on the page, at its place
 *    and of its type: resolveBlockFields), and against the entry the extension picks
 *    (getBlockFieldTemplate: the first entry whose fields fit the block).
 *
 * Reads the library from --lib (blocks/*.html, blocks.json, as build-library.mjs writes it, or
 * the DA copies) and the pages' DA source from --pages; never the network. Writes
 * <lib>/check.md and <lib>/check.json.
 * usage: node tools/library/check-library.mjs --lib <dir> --pages <dir>
 */
import {
  readFileSync, writeFileSync, readdirSync, statSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import {
  parse, describeBlockDiv, variantKey, libraryEntries, fieldDefinitions, resolveBlock, pickEntry,
} from './structure.mjs';

const argv = process.argv.slice(2);
const opt = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const LIB = opt('lib');
const PAGES = opt('pages');
if (!LIB || !PAGES) throw new Error('usage: check-library.mjs --lib <dir> --pages <dir>');

const index = JSON.parse(readFileSync(join(LIB, 'blocks.json'), 'utf8'));
const first = index[':names']?.[0];
const problems = [];
if (first && first !== 'blocks') problems.push(`the index's first sheet is ${first}, not blocks`);
const multiBlocks = new Set((index.editor?.data || []).filter((r) => r.property?.toLowerCase().trim() === 'multi')
  .map((r) => r.block.toLowerCase().replace(/[\s_-]+/g, ' ').trim()));
const isMulti = (name) => multiBlocks.has(name.toLowerCase().replace(/[\s_-]+/g, ' ').trim());
const docNames = (index[first]?.data || index.data || []).map((r) => r.path.split('/').pop());

// 1. library entries, in index order
const entries = [];
docNames.forEach((doc) => {
  const html = readFileSync(join(LIB, 'blocks', `${doc}.html`), 'utf8');
  libraryEntries(html).forEach((e) => {
    const multi = isMulti(e.name);
    const { errors } = fieldDefinitions(e, { multi });
    const issues = [...errors];
    if (!e.heading) issues.push('no heading before the table');
    if (!e.description) issues.push('no description');
    const next = e.block.nextElementSibling;
    if (!next?.classList.contains('library-metadata')) issues.push('no metadata right after the table');
    entries.push({
      doc, e, multi, key: variantKey(e.name, e.variant), issues,
    });
  });
});

// 2. the pages' blocks per variant
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => {
  const p = join(d, f);
  if (statSync(p).isDirectory()) walk(p);
  else if (f.endsWith('.html')) files.push(p);
});
walk(PAGES);
const byKey = new Map();
files.sort().forEach((file) => {
  const path = `/${relative(PAGES, file).replace(/\.html$/, '')}`.replace(/\/index$/, '/');
  parse(readFileSync(file, 'utf8')).querySelectorAll('main > div > div[class]').forEach((block) => {
    const d = describeBlockDiv(block);
    if (['metadata', 'section-metadata', 'library-metadata'].includes(d.name)) return;
    const key = variantKey(d.name, d.variant);
    if (!byKey.has(key)) byKey.set(key, { name: d.name, variant: d.variant, uses: [] });
    byKey.get(key).uses.push({ path, block });
  });
});

const variants = [];
const keys = [...new Set(entries.map((x) => x.key))];
keys.forEach((key) => {
  const own = entries.filter((x) => x.key === key);
  const { multi } = own[0];
  const firstDefs = fieldDefinitions(own[0].e, { multi }).defs;
  const uses = byKey.get(key)?.uses || [];
  const pages = new Map();
  uses.forEach(({ path, block }) => {
    if (!pages.has(path)) pages.set(path, { first: [], picked: [] });
    const p = pages.get(path);
    p.first.push(...resolveBlock(block, firstDefs, { multi }));
    const picked = pickEntry(own.map((x) => x.e), block, multi);
    p.picked.push(...resolveBlock(block, fieldDefinitions(picked, { multi }).defs, { multi }));
  });
  const list = [...pages.entries()];
  variants.push({
    key,
    label: `${own[0].e.name}${own[0].e.variant ? ` (${own[0].e.variant})` : ''}`,
    entries: own.length,
    pages: list.length,
    blocks: uses.length,
    first: list.filter(([, p]) => !p.first.length).length,
    picked: list.filter(([, p]) => !p.picked.length).length,
    failing: list.filter(([, p]) => p.picked.length)
      .map(([path, p]) => ({ path, issues: [...new Set(p.picked)].slice(0, 3) })),
    failingFirst: list.filter(([, p]) => p.first.length).map(([path]) => path),
  });
});
const unlisted = [...byKey.entries()].filter(([k]) => !keys.includes(k))
  .map(([, u]) => ({ label: `${u.name}${u.variant ? ` (${u.variant})` : ''}`, pages: new Set(u.uses.map((x) => x.path)).size }))
  .sort((a, b) => b.pages - a.pages);

const valid = entries.filter((x) => !x.issues.length).length;
const sum = (f) => variants.reduce((n, v) => n + v[f], 0);
const lines = [
  `# Block library check: ${LIB}`, '',
  `${entries.length} entries in ${docNames.length} documents: ${valid} with valid fields, a heading and metadata right after the table; ${entries.length - valid} with problems.${problems.length ? ` ${problems.join('; ')}.` : ''}`,
  `Pages: ${sum('pages')} page uses of ${variants.length} library variants; ${sum('first')} resolve against the variant's first entry, ${sum('picked')} against the entry the extension picks. ${unlisted.length} variants on pages have no entry.`, '',
  '## Entries with problems', '',
  ...entries.filter((x) => x.issues.length).map((x) => `- ${x.doc}: ${x.e.heading || x.key}: ${x.issues.join('; ')}`), '',
  '## Fit per variant', '',
  '| Variant | Entries | Pages | Resolve (first entry) | Resolve (picked) | Pages that do not resolve (picked) |', '| --- | --- | --- | --- | --- | --- |',
  ...variants.map((v) => `| ${v.label} | ${v.entries} | ${v.pages} | ${v.first} | ${v.picked} | ${v.failing.slice(0, 5).map((f) => `${f.path}: ${f.issues.join('; ').replace(/\|/g, '/')}`).join('<br>')}${v.failing.length > 5 ? `<br>… ${v.failing.length - 5} more` : ''} |`), '',
  '## Variants on pages without an entry', '',
  ...unlisted.map((u) => `- ${u.label}: ${u.pages} pages`), '',
];
writeFileSync(join(LIB, 'check.md'), lines.join('\n'));
writeFileSync(join(LIB, 'check.json'), `${JSON.stringify({
  entries: entries.map((x) => ({
    doc: x.doc, heading: x.e.heading, key: x.key, multi: x.multi, issues: x.issues,
  })),
  variants,
  unlisted,
  problems,
}, null, 1)}\n`);
console.log(lines.slice(2, 4).join('\n'));
if (entries.length - valid || problems.length) process.exitCode = 1;

/* order 151: every route with a lang parameter names it, with its values and what it does, in the OpenAPI description (the DA page /dbg-en/demo/api lists it from there) and in the API README */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const README = readFileSync(new URL('../docs/api/README.md', import.meta.url), 'utf8');
const PAGE = readFileSync(new URL('../content/dbg-en/demo/api.plain.html', import.meta.url), 'utf8');
const LANG_ROUTES = ['/api/news', '/api/news.rss', '/api/search', '/api/changes', '/api/changes.atom', '/api/service-status'];

const param = (p) => (p.$ref ? OPENAPI.components.parameters[p.$ref.split('/').pop()] : p);
const langOf = (path) => (OPENAPI.paths[path].get.parameters || []).map(param).find((p) => p.name === 'lang');

test('OpenAPI: exactly the routes that read lang have it; each says its values, the default and what another value gets', () => {
  const withLang = Object.entries(OPENAPI.paths).filter(([, ops]) => (ops.get?.parameters || []).map(param).some((p) => p.name === 'lang')).map(([p]) => p);
  assert.deepEqual(withLang.sort(), [...LANG_ROUTES].sort());
  LANG_ROUTES.forEach((path) => {
    const lang = langOf(path);
    assert.deepEqual(lang.schema.enum, ['de', 'en'], path);
    assert.match(lang.description || '', /^`de` or `en`/, `${path}: the values first (the DA page shows the description, not the enum)`);
    assert.match(lang.description, /without it|absent/i, `${path}: what no lang means`);
    assert.match(lang.description, /400/, `${path}: another value is a 400`);
  });
  assert.match(langOf('/api/news').description, /Eurex circulars/);
  assert.match(langOf('/api/news').description, /Eurex news.*English/);
  assert.match(langOf('/api/search').description, /Eurex/);
});

test('OpenAPI: /api/content/{path} has no lang parameter; its description says the language comes from the folder, /ex-de included', () => {
  assert.equal(langOf('/api/content/{path}'), undefined);
  const text = [OPENAPI.paths['/api/content/{path}'].get.description, ...(OPENAPI.paths['/api/content/{path}'].get.parameters || []).map(param).map((p) => p.description)].join(' ');
  assert.match(text, /no `lang` parameter/);
  assert.match(text, /\/ex-de/);
  assert.doesNotMatch(text, /none yet/, 'the Eurex map has pairs since order 149');
});

test('README: a language table names every route with lang, and content and the GraphQL Lang argument', () => {
  const at = README.indexOf('## Language (`lang`) per route');
  assert.ok(at > 0, 'the section exists');
  const section = README.slice(at, README.indexOf('\n## ', at + 5));
  [...LANG_ROUTES, '/api/content/{path}', '/api/search-index.json', 'GraphQL'].forEach((r) => assert.ok(section.includes(r), r));
  assert.match(section, /eurex-circulars/);
  assert.match(section, /eurex-news/);
  assert.match(section, /400/);
  assert.doesNotMatch(README, /Eurex pages from both/, 'the search section follows the Eurex rule of order 138');
  assert.match(README, /`\/dbg-de\/…` and `\/ex-de\/…` de/);
});

test('the DA page /dbg-en/demo/api names the routes with lang above the generated list', () => {
  ['/api/news', '/api/search', '/api/service-status', '/api/changes', '/api/content/'].forEach((r) => assert.ok(PAGE.includes(r), r));
  assert.match(PAGE, /lang=de/);
});

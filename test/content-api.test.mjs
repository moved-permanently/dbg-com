import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  contentApiPath, pageOptions, toViewModel, foldSections, safeUrl, codeSample, timingLine, label,
} from '../blocks/content-api/view-model.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url)));
const page = fixture('content-dbg-de-investor-relations-live.json');
const index = fixture('search-index-dbg-live.json');

test('a page path or URL becomes its /api/content path', () => {
  assert.equal(contentApiPath('/dbg-de/investor-relations'), '/api/content/dbg-de/investor-relations');
  assert.equal(contentApiPath('dbg-de/investor-relations/'), '/api/content/dbg-de/investor-relations');
  assert.equal(contentApiPath('https://deutsche-boerse.goeslive.today/dbg-de/media?x=1#top'), '/api/content/dbg-de/media');
  assert.equal(contentApiPath('/dbg-de/media.html'), '/api/content/dbg-de/media');
  assert.equal(contentApiPath('/dbg-de/über uns'), '/api/content/dbg-de/%C3%BCber%20uns');
  assert.equal(contentApiPath('/dbg-de/../secret'), null);
  assert.equal(contentApiPath(''), null);
  assert.equal(contentApiPath(undefined), null);
});

test('picker options: one group per type, pages by path, news newest first, brand filter', () => {
  const groups = pageOptions(index.items, 'dbg', 'de');
  assert.deepEqual(groups.map((g) => g.label), ['Seiten', 'News', 'Pressemitteilungen']);
  const pages = groups[0].options.map((o) => o.value);
  assert.deepEqual(pages, [...pages].sort());
  assert.ok(groups[0].options.every((o) => o.label && o.value.startsWith('/dbg-de/')));
  const news = index.items.filter((i) => i.type === 'news');
  const newest = [...news].sort((a, b) => b.lastModified - a.lastModified)[0];
  assert.equal(groups[1].options[0].value, newest.path);
  assert.deepEqual(pageOptions(index.items, 'eurex', 'de'), []);
  assert.deepEqual(pageOptions([{ path: '/a', title: 'A' }, { path: '/a', title: 'A' }, { title: 'no path' }], undefined, 'en'), [
    { label: 'Pages', options: [{ value: '/a', label: 'A' }] },
  ]);
  assert.deepEqual(pageOptions(undefined, 'dbg', 'de'), []);
});

test('view model of a live page: sections, blocks with labels and sizes, text items', () => {
  const vm = toViewModel(page);
  assert.equal(vm.title, 'Investor Relations');
  assert.equal(vm.path, '/dbg-de/investor-relations');
  assert.equal(vm.sections.length, 15);
  assert.equal(vm.stats.sections, 15);
  assert.equal(vm.stats.blocks, 13);
  assert.equal(vm.stats.texts, 6);
  const stage = vm.sections[2].items[0];
  assert.equal(stage.kind, 'block');
  assert.equal(stage.label, 'stage (headline)');
  assert.equal(stage.columns, 3);
  assert.equal(stage.rows.length, 1);
  const text = vm.sections[3].items[0];
  assert.deepEqual(text, { kind: 'html', html: '<h2 id="unsere-aktie">UNSERE AKTIE</h2>' });
});

test('view model survives missing and odd fields', () => {
  assert.deepEqual(toViewModel(null), {
    title: '', description: '', path: '', url: '', lang: '', sections: [], stats: { sections: 0, blocks: 0, texts: 0 },
  });
  const vm = toViewModel({
    sections: [{ content: [{ type: 'block', name: 'cards' }, { type: 'default' }, { type: 'other' }, null] }, {}],
  });
  assert.equal(vm.sections.length, 2);
  assert.deepEqual(vm.sections[0].items, [{
    kind: 'block', name: 'cards', label: 'cards', variants: [], rows: [], columns: 0,
  }]);
  assert.deepEqual(vm.sections[1].items, []);
});

test('the JSON folds into the page head and one part per section', () => {
  const parts = foldSections(page, 'de');
  assert.equal(parts.length, 16);
  assert.equal(parts[0].open, true);
  assert.equal(parts[0].label, 'Seite /dbg-de/investor-relations');
  assert.deepEqual(Object.keys(JSON.parse(parts[0].json)), ['path', 'url', 'lang', 'metadata', 'meta']);
  assert.equal(parts[1].open, false);
  assert.equal(parts[1].label, 'Abschnitt 1 · breadcrumb');
  assert.equal(parts[4].label, 'Abschnitt 4 · 1 Text');
  assert.deepEqual(JSON.parse(parts[3].json), page.sections[2]);
  const en = foldSections(page, 'en');
  assert.equal(en[0].label, 'Page /dbg-de/investor-relations');
  assert.equal(en[1].label, 'Section 1 · breadcrumb');
  const many = foldSections({ sections: [{ content: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ type: 'block', name })).concat([{ type: 'default', html: '' }, { type: 'default', html: '' }]) }] }, 'en');
  assert.equal(many[1].label, 'Section 1 · 2 texts, a, b, c +2');
  assert.deepEqual(foldSections(undefined, 'de').map((p) => p.label), ['Seite –']);
});

test('only http(s) and relative URLs survive, resolved against the page', () => {
  const base = 'https://deutsche-boerse.goeslive.today/dbg-de/investor-relations';
  assert.equal(safeUrl('/dbg-de/media', base), 'https://deutsche-boerse.goeslive.today/dbg-de/media');
  assert.equal(safeUrl('https://www.eurex.com/x', base), 'https://www.eurex.com/x');
  assert.equal(safeUrl('javascript:alert(1)', base), null);
  assert.equal(safeUrl(' JavaScript:alert(1)', base), null);
  assert.equal(safeUrl('data:text/html,x', base), null);
  assert.equal(safeUrl('mailto:ir@deutsche-boerse.com', base), 'mailto:ir@deutsche-boerse.com');
  assert.equal(safeUrl('', base), null);
});

test('the code sample fetches the shown URL and walks sections', () => {
  const code = codeSample('https://deutsche-boerse.goeslive.today/api/content/dbg-de/media');
  assert.match(code, /^const res = await fetch\('https:\/\/deutsche-boerse\.goeslive\.today\/api\/content\/dbg-de\/media'\);/);
  assert.match(code, /for \(const section of page\.sections\)/);
  assert.match(code, /item\.type === 'block'/);
  assert.doesNotMatch(codeSample("https://x/api/content/a'b"), /a'b/, 'quotes are escaped');
});

test('request time line with the server share', () => {
  assert.equal(timingLine(640.4, 220, 'de'), 'Antwort in 640 ms, davon 220 ms auf dem Server');
  assert.equal(timingLine(640.4, 220, 'en'), 'Answer in 640 ms, 220 ms of it on the server');
  assert.equal(timingLine(80, undefined, 'en'), 'Answer in 80 ms');
  assert.equal(timingLine(1834.6, 12, 'de'), 'Antwort in 1.835 ms, davon 12 ms auf dem Server');
});

test('labels in German and English', () => {
  assert.equal(label('pick', 'de'), 'Seite auswählen');
  assert.equal(label('pick', 'en-GB'), 'Choose a page');
  assert.equal(label('missing-key', 'de'), 'missing-key');
});

test('picker options on English pages: the English pages only; German pages keep their list as it is', () => {
  const items = [
    { brand: 'dbg', path: '/dbg-de/media', title: 'Media', lang: 'de', type: 'page' },
    { brand: 'dbg', path: '/dbg-en/media', title: 'Media', lang: 'en', type: 'page' },
    { brand: 'dbg', path: '/dbg-en/investor-relations', title: 'Investor Relations', lang: 'en', type: 'page' },
    { brand: 'dbg', path: '/dbg-de/feeds/eqs/x', title: 'Mainufer', lang: 'de', type: 'news' },
  ];
  assert.deepEqual(pageOptions(items, 'dbg', 'en').flatMap((g) => g.options.map((o) => o.value)), ['/dbg-en/investor-relations', '/dbg-en/media']);
  assert.deepEqual(pageOptions(items, 'dbg', 'de').flatMap((g) => g.options.map((o) => o.value)).sort(),
    ['/dbg-de/feeds/eqs/x', '/dbg-de/media', '/dbg-en/investor-relations', '/dbg-en/media'], 'unchanged on German pages');
  assert.equal(pageOptions([{ brand: 'dbg', path: '/x', title: 'X' }], 'dbg', 'en').length, 1, 'items without a language stay');
});

/* order 116: a structured form of the most used blocks, next to their cells, from real pages */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageToJson } from '../tools/workers/dbg-edge/src/api/content.js';
import { structuredBlocks, blockData, MAPPED_BLOCKS } from '../tools/workers/dbg-edge/src/api/block-data.js';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { execute, limitErrors, queryCost } from '../tools/workers/dbg-edge/src/api/graphql.js';
import { resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';

const HOST = 'https://deutsche-boerse.goeslive.today';
const fixture = (name) => readFileSync(new URL(`./fixtures/blocks/${name}.plain.html`, import.meta.url), 'utf8');
/** the blocks of a saved page (published .plain.html, 1 Dec 2026), as /api/content gives them */
function blocksOf(name, path) {
  const url = `${HOST}${path}`;
  const { sections } = pageToJson(`<main>${fixture(name)}</main>`, url);
  return structuredBlocks(sections, url).flatMap((s, section) => s.content
    .filter((c) => c.type === 'block').map((b) => ({ ...b, section })));
}
const find = (blocks, name, n = 0) => blocks.filter((b) => b.name === name)[n];

test('the mapped blocks: the most used of both sites (538 published pages counted), others get no structured form', () => {
  assert.deepEqual([...MAPPED_BLOCKS].sort(), ['accordion', 'breadcrumb', 'cards', 'columns', 'further-information', 'lightbox-image',
    'news-feed', 'stage', 'sub-navigation', 'table', 'tabs', 'teaser', 'teaser-grid', 'video']);
  assert.equal(blockData({ type: 'block', name: 'chart', rows: [['<p>x</p>']] }, HOST), null);
  assert.equal(blockData({ type: 'block', name: 'cards', rows: [] }, HOST)?.entries.length, 0, 'an empty block: empty entries');
});

test('cards, stage and teaser (the group home page): items with title, text, image, link', () => {
  const blocks = blocksOf('dbg-de', '/dbg-de');
  const cards = find(blocks, 'cards');
  assert.equal(cards.structured.form, 'items');
  assert.equal(cards.structured.entries.length, 4);
  const [first] = cards.structured.entries;
  assert.equal(first.title, 'Unsere Strategie');
  assert.deepEqual(first.link, {
    href: 'https://www.deutsche-boerse.com/dbg-de/media/news-stories/news-stories-insights/insights-horizon2026-de/Leading-the-Transformation-Strategie-f-r-anhaltendes-Wachstum-4846988',
    label: 'Unsere Strategie',
  });
  assert.match(first.text, /^Unsere Strategie „Leading the Transformation” ist die Basis für anhaltendes Wachstum bis 2028/);
  assert.match(first.image.src, /^https:\/\/deutsche-boerse\.goeslive\.today\/.*media_1f168ecf6869feb2e521031bcc1cc75a434421c41\.jpg/);
  assert.equal(typeof first.image.alt, 'string');
  assert.ok(Number.isInteger(first.image.width) || first.image.width === null);
  assert.deepEqual(cards.rows, pageToJson(`<main>${fixture('dbg-de')}</main>`, `${HOST}/dbg-de`).sections[cards.section].content.find((c) => c.name === 'cards').rows, 'the cells stay as they are');

  const stage = find(blocks, 'stage');
  assert.equal(stage.structured.entries.length, stage.rows.length, 'one entry per slide');
  assert.match(stage.structured.entries[0].title, /^Deutsche Börse Group erhält Freigabe der Europäischen Kommission/);
  assert.equal(stage.structured.entries[0].link.label, 'MEHR ERFAHREN');
  assert.deepEqual(stage.structured.entries[0].options, ['blue', 'right'], 'the options cell, not text');
  assert.equal(stage.structured.entries[0].text, null, 'the CTA is the link, not text');
  assert.equal(stage.structured.entries[1].text, 'Die Brücke zwischen traditionellen und digitalen Märkten.');

  const teaser = find(blocks, 'teaser');
  assert.equal(teaser.structured.entries.length, 1, 'a teaser is one item, whatever its rows');
  assert.equal(teaser.structured.entries[0].title, 'Die Prinzipien, durch die wir Vertrauen schaffen.');
  assert.equal(teaser.structured.entries[0].link.label, 'VERHALTENSKODEX');
  assert.ok(teaser.structured.entries[0].links.length >= 2);
});

test('the IR home page: tabs with panels, a video slide, cards without images', () => {
  const blocks = blocksOf('dbg-de-investor-relations', '/dbg-de/investor-relations');
  const tabs = find(blocks, 'tabs');
  assert.equal(tabs.structured.form, 'tabs');
  assert.equal(tabs.structured.panels, true, 'the next sections are the panels, one per tab');
  assert.deepEqual(tabs.structured.entries.map((e) => [e.title, e.current, e.link]), [
    ['Ad-hoc-Meldungen', true, null], ['Stimmrechtsmitteilungen', false, null], ['Sonstige regulatorische Meldungen', false, null],
  ]);
  const slides = blocks.filter((b) => b.name === 'stage').find((b) => b.variants.includes('inline')).structured.entries;
  assert.equal(slides[3].title, 'Finanzkalender');
  assert.equal(slides[3].video, `${HOST}/media/landing/stage-abstract2.mp4`);
  assert.equal(slides[3].image, null);
  const half = blocks.find((b) => b.name === 'cards' && b.variants.includes('half'));
  assert.equal(half.structured.entries[0].title, 'Handelsstatistiken und Geschäftszahlen');
  assert.equal(half.structured.entries[0].image, null);
});

test('breadcrumb and sub-navigation (links with their level), further-information, a table with its header', () => {
  const blocks = blocksOf('dbg-de-kennzahlen-und-dividende', '/dbg-de/investor-relations/aktie-und-anleihen/kennzahlen-und-dividende');
  const crumbs = find(blocks, 'breadcrumb').structured;
  assert.equal(crumbs.form, 'links');
  assert.deepEqual(crumbs.entries.map((e) => [e.title, e.level]), [
    ['Deutsche Börse Group', 0], ['Investor Relations', 0], ['Aktie & Anleihen', 0], ['Kennzahlen & Dividende', 0],
  ]);
  assert.equal(crumbs.entries[1].link.href, `${HOST}/dbg-de/investor-relations`);
  const sub = find(blocks, 'sub-navigation').structured.entries;
  assert.equal(sub.length, 8);
  assert.deepEqual([sub[0].title, sub[0].level, sub[1].title, sub[1].level], ['Aktie & Anleihen', 0, 'Stammdaten', 1]);
  const more = find(blocks, 'further-information').structured.entries[0];
  assert.equal(more.title, 'Weitere Informationen');
  assert.deepEqual(more.links, [{ href: `${HOST}/dbg-de/investor-relations/auf-einen-blick/unternehmenskennzahlen`, label: 'Unternehmenskennzahlen' }]);
  const table = find(blocks, 'table').structured;
  assert.equal(table.form, 'table');
  assert.deepEqual(table.table.header, ['', '2025', '2024'], 'a bold first row is the header');
  assert.deepEqual(table.table.rows[0], ['Grundkapital (zum 31. Dezember)', '188,3 Mio. €', '188,3 Mio. €']);
  assert.equal(table.table.rows.length, find(blocks, 'table').rows.length - 1);
});

test('accordion: one item per block, and how many of the following items its panel adopts', () => {
  const blocks = blocksOf('dbg-de-stammdaten', '/dbg-de/investor-relations/aktie-und-anleihen/stammdaten');
  const first = find(blocks, 'table').structured.table;
  assert.equal(first.header, null, 'an empty first row is spacing: no header');
  assert.deepEqual(first.rows[0], ['Name', 'Deutsche Börse AG']);
  const items = blocks.filter((b) => b.name === 'accordion').map((b) => b.structured);
  assert.ok(items.every((s) => s.form === 'accordion'));
  assert.deepEqual(items.map((s) => [s.entries[0].title, s.adopts]), [
    ['Angaben zum Wertpapier', 1], ['Zugehörige Indizes', 1], ['Handelsparameter', 2],
  ], 'the table after it, up to the next accordion; the last one also the text after its table');
});

test('tabs as links to their pages, person cards, the news-feed\'s options, video, quotes and facts', () => {
  const tabs = find(blocksOf('dbg-de-aktionaers-struktur', '/dbg-de/investor-relations/aktie-und-anleihen/aktionaersstruktur/aktionaers-struktur'), 'tabs').structured;
  assert.equal(tabs.panels, false);
  assert.deepEqual([tabs.entries[0].title, tabs.entries[0].current, tabs.entries[0].link], ['Aktionärsstruktur', true, null]);
  assert.deepEqual(tabs.entries[1].link, { href: 'https://www.deutsche-boerse.com/dbg-de/investor-relations/aktie-und-anleihen/aktionaersstruktur/geografische-aktionaersstruktur', label: 'Geografische Aktionärsstruktur' });

  const people = blocksOf('dbg-de-investor-relations-kontakt', '/dbg-de/investor-relations/kontakt')
    .filter((b) => b.name === 'teaser-grid').map((b) => b.structured.entries).find((e) => e[0]?.title === 'Jan Strecker');
  assert.ok(people, 'the person cards');
  assert.ok(people[0].image?.src);
  assert.match(people[0].text, /Leiter Investor Relations/);
  assert.deepEqual(people[0].links.map((l) => l.href), ['mailto:jan.strecker@deutsche-boerse.com', 'https://www.linkedin.com/in/janstrecker/']);

  const feed = find(blocksOf('dbg-de-ir-media-releases', '/dbg-de/investor-relations/mitteilungen-und-services/media-releases'), 'news-feed');
  assert.deepEqual(feed.structured, {
    form: 'news-feed',
    feed: {
      source: 'dbg-press', limit: 10, tag: null, options: [{ name: 'source', value: 'dbg-press' }, { name: 'limit', value: '10' }],
    },
  });

  const ipo = blocksOf('dbg-de-25-jahre-ipo', '/dbg-de/ueber-uns/deutsche-boerse-group/25-jahre-ipo');
  const video = find(ipo, 'video').structured;
  assert.equal(video.form, 'video');
  assert.equal(video.video.src, `${HOST}/media/landing/the-story-behind-the-pages-video-en.mp4`);
  assert.match(video.video.poster.src, /media_13598aa0de004d0ebf6d16962330b3ff18b63112a\.png/);
  const quotes = ipo.find((b) => b.name === 'columns' && b.variants.includes('quote')).structured.entries;
  assert.equal(quotes.length, 3, 'a quote per row: portrait and words');
  assert.ok(quotes[0].image.src);
  assert.match(quotes[0].text, /Boris Rhein, Hessischer Ministerpräsident/);

  const facts = find(blocksOf('ex-en-dax-futures', '/ex-en/markets/idx/dax/dax-futures-139902'), 'columns').structured.entries;
  assert.deepEqual(facts.map((e) => [e.row, e.column]), [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], 'columns: one entry per cell');
  assert.equal(facts[0].text, 'Bloomberg L.P.\nGXA Index');
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('GET /api/content: structured next to rows; GraphQL page content: form, entries, table, feed, video, panels, adopts', async () => {
  const html = `<html><head><title>Start</title></head><body><main>${fixture('dbg-de')}</main></body></html>`;
  globalThis.fetch = async () => new Response(html, { headers: { 'content-type': 'text/html' } });
  const body = await (await worker.fetch(new Request(`${HOST}/api/content/dbg-de`), { ORIGINS }, { waitUntil: () => {} })).json();
  const cards = body.sections.flatMap((s) => s.content).find((c) => c.name === 'cards');
  assert.ok(Array.isArray(cards.rows) && cards.structured.form === 'items');
  assert.ok(body.sections.flatMap((s) => s.content).filter((c) => c.type === 'default').every((c) => !('structured' in c)));

  const call = async (path) => (path.startsWith('/api/search-index.json')
    ? { status: 200, body: { items: [] }, meta: {} }
    : { status: 200, body, meta: {} });
  const query = '{ page(path: "/dbg-de") { content { items { name form panels adopts entries { title text video options image { src alt width height } link { href label } links { href } } table { header rows } feed { source limit tag options { name value } } video { src title poster { src } } } } } }';
  assert.deepEqual(limitErrors(query), [], 'entries > image > src is depth 6');
  assert.equal(queryCost({ query }), 11, 'the structured form comes with the content: no extra cost');
  const r = await execute({ query }, { resolvers, call });
  assert.equal(r.errors, undefined, JSON.stringify(r.errors));
  const items = r.data.page.content.items.filter((i) => i.name === 'cards');
  assert.equal(items[0].form, 'items');
  assert.equal(items[0].entries[0].title, 'Unsere Strategie');
  assert.equal(r.data.page.content.items.find((i) => i.name === 'news-feed')?.feed?.source ?? 'dbg-press', 'dbg-press');
  assert.ok(r.data.page.content.items.filter((i) => !i.name).every((i) => i.form === null && i.entries.length === 0), 'default content: no form');
});

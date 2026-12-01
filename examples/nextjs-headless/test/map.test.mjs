/* the data mapping of the headless example (order 107): plain functions, no React, no network */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  htmlToNodes, contentView, pressList, instrumentView, pressQuery, INSTRUMENT_QUERY, KNOWN_BLOCKS,
} from '../lib/map.mjs';

const HOST = 'https://deutsche-boerse.goeslive.today';

test('htmlToNodes: headings, paragraphs with links, lists and images; nothing else gets through', () => {
  const html = `<h1 id="x">Deutsche Börse Group</h1>
    <p>Its <a href="${HOST}/dbg-en/about-us/business-areas">business areas</a> &amp; <strong>more</strong>.</p>
    <ul><li>One</li><li><a href="javascript:alert(1)">Two</a></li></ul>
    <picture><source type="image/webp" srcset="${HOST}/m.jpg?width=2000&#x26;format=webply"><img loading="lazy" alt="Trading floor" src="${HOST}/m.jpg?width=750&#x26;format=jpg" width="1600" height="900"></picture>
    <script>alert(1)</script><iframe src="https://evil.example"></iframe>`;
  assert.deepEqual(htmlToNodes(html), [
    { type: 'heading', level: 1, text: 'Deutsche Börse Group' },
    { type: 'paragraph', parts: [{ text: 'Its ' }, { text: 'business areas', href: `${HOST}/dbg-en/about-us/business-areas` }, { text: ' & more.' }] },
    { type: 'list', ordered: false, items: [[{ text: 'One' }], [{ text: 'Two' }]] },
    { type: 'image', src: `${HOST}/m.jpg?width=750&format=jpg`, alt: 'Trading floor', width: 1600, height: 900 },
  ]);
  assert.deepEqual(htmlToNodes(''), []);
  assert.deepEqual(htmlToNodes('<p>   </p>'), []);
});

const PAGE = {
  path: '/dbg-en/about-us/deutsche-boerse-group',
  url: `${HOST}/dbg-en/about-us/deutsche-boerse-group`,
  lang: null,
  metadata: { title: 'Deutsche Börse Group', description: 'About us' },
  sections: [
    {
      metadata: {},
      content: [
        { type: 'block', name: 'breadcrumb', variants: [], rows: [['<ul><li>Home</li></ul>']] },
        { type: 'default', html: '<h1>Deutsche Börse Group</h1><p>We create trust.</p>' },
        { type: 'block', name: 'teaser', variants: ['background'], rows: [[`<picture><img src="${HOST}/t.jpg" alt="Teaser"></picture>`, '<h3>Careers</h3><p>Join us.</p>']] },
        { type: 'block', name: 'video', variants: [], rows: [['<p>https://www.youtube.com/watch?v=x</p>']] },
      ],
    },
  ],
};

test('contentView: title, language from the path when the page has none, sections; known blocks from their cells, others as a named box', () => {
  assert.deepEqual(KNOWN_BLOCKS, ['teaser', 'cards', 'columns', 'lightbox-image']);
  const v = contentView(PAGE);
  assert.equal(v.title, 'Deutsche Börse Group');
  assert.equal(v.description, 'About us');
  assert.equal(v.lang, 'en');
  assert.equal(v.url, PAGE.url);
  const [section] = v.sections;
  assert.deepEqual(section.items.map((i) => (i.type === 'block' ? `${i.name}:${i.known}` : i.type)), ['breadcrumb:false', 'content', 'teaser:true', 'video:false']);
  const teaser = section.items[2];
  assert.deepEqual(teaser.variants, ['background']);
  assert.deepEqual(teaser.cells.flat().map((n) => n.type), ['image', 'heading', 'paragraph']);
  assert.equal(section.items[3].cells, undefined, 'an unknown block keeps only its name');
  assert.equal(contentView({ ...PAGE, lang: 'de-DE' }).lang, 'de-DE');
  assert.throws(() => contentView({ error: 'not-found', message: 'no content at /x' }), /no content at \/x/);
});

test('pressList: the newest press releases from GraphQL news; errors are thrown', () => {
  const body = {
    data: {
      news: {
        items: [{ date: '2026-11-30', title: 'BKG Property Group Joins the Scale Segment', url: 'https://www.deutsche-boerse.com/dbg-en/media/x' }],
        meta: { source: 'Deutsche Börse press releases', asOf: '2026-12-01T20:00:00.000Z', stale: false },
      },
    },
  };
  assert.deepEqual(pressList(body), {
    items: [{ date: '2026-11-30', title: 'BKG Property Group Joins the Scale Segment', url: 'https://www.deutsche-boerse.com/dbg-en/media/x' }],
    source: 'Deutsche Börse press releases',
    asOf: '2026-12-01T20:00:00.000Z',
    stale: false,
    total: null,
    more: false,
  });
  assert.throws(() => pressList({ errors: [{ message: 'Argument "limit" of "Query.news": the limit is 50 (found 60)' }] }), /the limit is 50/);
  // order 108: the API says whether the list is cut off (total, more)
  const cut = pressList({ data: { news: { ...body.data.news, total: 3527, more: true } } });
  assert.deepEqual([cut.total, cut.more], [3527, true]);
  assert.deepEqual([pressList(body).total, pressList(body).more], [null, false], 'an older answer without the fields');
  assert.match(pressQuery('en'), /\{ total more items/);
  assert.match(pressQuery('de'), /news\(source: DBG_PRESS, lang: DE, limit: \d+\)/);
  assert.match(pressQuery('en'), /lang: EN/);
});

test('instrumentView: one instrument by ISIN as facts; null when GraphQL finds none', () => {
  const body = {
    data: {
      instrument: {
        isin: 'DE0005810055', wkn: '581005', symbol: 'DB1', name: 'DEUTSCHE BOERSE NA O.N.', type: 'Share', issuer: null, underlying: null, currency: 'EUR', venue: 'Xetra', maturity: null, strike: null, segment: 'Prime Standard', testData: false,
      },
    },
  };
  assert.deepEqual(instrumentView(body), {
    isin: 'DE0005810055',
    name: 'DEUTSCHE BOERSE NA O.N.',
    testData: false,
    facts: [['ISIN', 'DE0005810055'], ['WKN', '581005'], ['Symbol', 'DB1'], ['Type', 'Share'], ['Currency', 'EUR'], ['Venue', 'Xetra'], ['Segment', 'Prime Standard']],
  });
  assert.equal(instrumentView({ data: { instrument: null } }), null);
  assert.match(INSTRUMENT_QUERY, /query \(\$isin: String\)/);
});

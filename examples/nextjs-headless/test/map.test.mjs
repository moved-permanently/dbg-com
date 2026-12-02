/* the data mapping of the headless example (order 107): plain functions, no React, no network */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  htmlToNodes, contentView, pageView, PAGE_QUERY, pressList, instrumentView, pressQuery, INSTRUMENT_QUERY, KNOWN_BLOCKS, CARD_BLOCKS,
  searchUrl, searchView, PUBLIC_API,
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
    items: [{
      date: '2026-11-30', title: 'BKG Property Group Joins the Scale Segment', url: 'https://www.deutsche-boerse.com/dbg-en/media/x', showcase: false,
    }],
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

test('pressList: an item links the showcase\'s own copy when the API names one (order 111), else www', () => {
  const list = pressList({
    data: {
      news: {
        items: [
          { date: '2026-11-27', title: 'A', url: 'https://www.deutsche-boerse.com/dbg-en/media/a', showcaseUrl: `${HOST}/dbg-en/media/a` },
          { date: '2026-11-26', title: 'B', url: 'https://www.deutsche-boerse.com/dbg-en/media/b', showcaseUrl: null },
          { date: '2026-11-25', title: 'C', url: 'https://www.deutsche-boerse.com/dbg-en/media/c', showcaseUrl: 'javascript:alert(1)' },
        ],
        meta: {},
      },
    },
  });
  assert.deepEqual(list.items.map((i) => [i.url, i.showcase]), [
    [`${HOST}/dbg-en/media/a`, true],
    ['https://www.deutsche-boerse.com/dbg-en/media/b', false],
    ['https://www.deutsche-boerse.com/dbg-en/media/c', false],
  ]);
  assert.match(pressQuery('en'), /items \{ date title url showcaseUrl \}/);
});

const GQL_PAGE = {
  data: {
    page: {
      path: '/dbg-en/about-us/deutsche-boerse-group',
      url: `${HOST}/dbg-en/about-us/deutsche-boerse-group`,
      title: 'Deutsche Börse Group',
      content: {
        title: 'Deutsche Börse Group',
        description: 'About us',
        lang: 'en',
        items: [
          {
            section: 0, kind: 'block', name: 'breadcrumb', variants: [], html: null, cells: [{ row: 0, column: 0, html: '<ul><li>Home</li></ul>' }],
          },
          {
            section: 1, kind: 'default', name: null, variants: [], html: '<h1>Deutsche Börse Group</h1><p>We create trust.</p>', cells: [],
          },
          {
            section: 1,
            kind: 'block',
            name: 'teaser',
            variants: ['background'],
            html: null,
            cells: [{ row: 0, column: 0, html: `<img src="${HOST}/t.jpg" alt="Teaser" width="800" height="450">` }, { row: 0, column: 1, html: '<h3>Careers</h3><p>Join us.</p>' }, { row: 1, column: 0, html: '<p>More</p>' }],
            // the structured form (order 116)
            form: 'items',
            entries: [{
              title: 'Careers',
              text: 'Join us.\nMore',
              image: {
                src: `${HOST}/t.jpg`, alt: 'Teaser', width: 800, height: 450,
              },
              link: { href: `${HOST}/careers`, label: 'Careers' },
            }],
          },
          {
            section: 1,
            kind: 'block',
            name: 'lightbox-image',
            variants: [],
            html: null,
            cells: [{ row: 0, column: 0, html: `<img src="${HOST}/l.jpg" alt="Chart">` }],
            form: 'items',
            entries: [{ title: null, text: null, image: { src: `${HOST}/l.jpg`, alt: 'Chart' }, link: null }],
          },
          {
            section: 1,
            kind: 'block',
            name: 'cards',
            variants: [],
            html: null,
            cells: [],
            form: 'items',
            entries: [
              {
                title: 'Strategy', text: null, image: null, link: { href: 'javascript:alert(1)', label: 'Strategy' },
              },
              {
                title: null, text: 'A figure', image: { src: 'data:image/png;base64,x', alt: '' }, link: null,
              },
            ],
          },
        ],
      },
    },
  },
};

test('pageView: the page from GraphQL page(path:) { content } (order 111), the same view as contentView', () => {
  const v = pageView(GQL_PAGE);
  assert.deepEqual([v.path, v.url, v.title, v.description, v.lang], ['/dbg-en/about-us/deutsche-boerse-group', `${HOST}/dbg-en/about-us/deutsche-boerse-group`, 'Deutsche Börse Group', 'About us', 'en']);
  assert.equal(v.sections.length, 2, 'grouped by section');
  assert.deepEqual(v.sections.map((s) => s.items.map((i) => (i.type === 'block' ? `${i.name}:${i.known}` : i.type))), [['breadcrumb:false'], ['content', 'teaser:true', 'lightbox-image:true', 'cards:true']]);
  // order 116: card-like blocks from their structured entries, no cell parsing
  assert.deepEqual(CARD_BLOCKS, ['cards', 'teaser', 'teaser-grid', 'columns']);
  const teaser = v.sections[1].items[1];
  assert.equal(teaser.cells, undefined, 'a card-like block is rendered from its entries');
  assert.deepEqual(teaser.entries, [{
    title: 'Careers',
    text: ['Join us.', 'More'],
    image: {
      src: `${HOST}/t.jpg`, alt: 'Teaser', width: 800, height: 450,
    },
    link: { href: `${HOST}/careers`, label: 'Careers' },
  }]);
  const lightbox = v.sections[1].items[2];
  assert.deepEqual(lightbox.cells.flat().map((n) => n.type), ['image'], 'other known blocks keep their cells');
  const cards = v.sections[1].items[3].entries;
  assert.deepEqual([cards[0].link, cards[1].image, cards[1].text], [null, null, ['A figure']], 'unsafe links and images are left out');
  assert.throws(() => pageView({ data: { page: null } }), /no page/);
  assert.throws(() => pageView({ errors: [{ message: 'content is only available on page(path:)' }] }), /only available/);
  assert.match(PAGE_QUERY, /query \(\$path: String!\) \{ page\(path: \$path\)/);
  assert.match(PAGE_QUERY, /content \{ title description lang items \{ section kind name variants html cells \{ row column html \} form entries \{ title text image \{ src alt width height \} link \{ href label \} \} \} \}/);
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

test('searchUrl and searchView: the browser asks /api/search (order 128) and shows its answer', () => {
  assert.equal(PUBLIC_API, 'https://deutsche-boerse.goeslive.today');
  assert.equal(searchUrl({ q: '  eurex   repo ', lang: 'en' }), 'https://deutsche-boerse.goeslive.today/api/search?q=eurex+repo&lang=en&limit=20');
  assert.equal(searchUrl({ q: 'dax', lang: 'de', brand: 'eurex', offset: 20 }), 'https://deutsche-boerse.goeslive.today/api/search?q=dax&lang=de&limit=20&brand=eurex&offset=20');
  assert.equal(searchUrl({ q: 'a', lang: 'de' }), null, 'one letter: nothing asked (the API would answer 400)');
  assert.equal(searchUrl({ q: '', lang: 'de' }), null);
  const view = searchView({
    total: 2,
    items: [
      { path: '/ex-en/markets/idx/dax', url: 'https://eurex.goeslive.today/ex-en/markets/idx/dax', title: 'DAX', description: 'The index', brand: 'eurex', type: 'page', date: '2026-11-30T21:00:00.000Z', other: false },
      { path: '/x', url: 'javascript:alert(1)', title: null, description: null, brand: 'dbg', type: 'news', date: null, other: true },
    ],
    index: { asOf: '2026-12-02T03:45:00.000Z', pages: 538 },
  });
  assert.deepEqual(view, {
    total: 2,
    asOf: '2026-12-02T03:45:00.000Z',
    pages: 538,
    items: [
      { key: '/ex-en/markets/idx/dax', href: 'https://eurex.goeslive.today/ex-en/markets/idx/dax', title: 'DAX', description: 'The index', brand: 'Eurex', type: 'page', date: '2026-11-30', other: false },
      { key: '/x', href: null, title: '/x', description: '', brand: 'Deutsche Börse Group', type: 'news', date: null, other: true },
    ],
  });
  assert.throws(() => searchView({ error: 'bad-request', message: 'q needs at least 2 letters or digits' }), /at least 2 letters/);
});

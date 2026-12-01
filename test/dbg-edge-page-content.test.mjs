/* order 111: page content in GraphQL (one API for a headless frontend) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeHtml, plainText, imagesOf, contentFor, CONTENT_COST,
} from '../tools/workers/dbg-edge/src/api/page-content.js';
import {
  execute, limitErrors, queryCost, LIMITS,
} from '../tools/workers/dbg-edge/src/api/graphql.js';
import { resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';

const HOST = 'https://deutsche-boerse.goeslive.today';
const BASE = `${HOST}/dbg-en/about-us/deutsche-boerse-group`;

test('sanitizeHtml: an allow-list of text markup; scripts, frames, styles and event handlers are gone; links and images absolute', () => {
  const html = `<h2 id="x" style="color:red">Title</h2><p onclick="steal()">Its <a href="/dbg-en/x" target="_blank">areas</a> &amp; <strong>more</strong><br></p>
    <script>alert(1)</script><iframe src="https://evil.example"></iframe><a href="javascript:alert(1)">no</a>
    <picture><source srcset="${HOST}/m.jpg?width=2000"><img src="./media_1.jpg?width=750" alt="Floor" width="1600" height="900" loading="lazy"></picture>
    <div class="x"><ul><li>One</li></ul></div><svg><circle/></svg>`;
  assert.equal(sanitizeHtml(html, BASE), `<h2>Title</h2><p>Its <a href="${HOST}/dbg-en/x">areas</a> &amp; <strong>more</strong><br></p>
    no
    <img src="${HOST}/dbg-en/about-us/media_1.jpg?width=750" alt="Floor" width="1600" height="900">
    <ul><li>One</li></ul>`);
  assert.equal(sanitizeHtml('', BASE), '');
});

test('plainText and imagesOf', () => {
  assert.equal(plainText('<h1>Deutsche Börse</h1><p>We create <a href="/x">trust</a> &amp; more.</p><ul><li>One</li><li>Two</li></ul>'), 'Deutsche Börse\nWe create trust & more.\nOne\nTwo');
  assert.deepEqual(imagesOf(`<picture><img src="${HOST}/a.jpg" alt="A" width="10" height="5"></picture><img src="/b.png"><img src="javascript:x">`, BASE), [
    {
      src: `${HOST}/a.jpg`, alt: 'A', width: 10, height: 5,
    },
    {
      src: `${HOST}/b.png`, alt: '', width: null, height: null,
    },
  ]);
});

const PAGE = {
  path: '/dbg-en/about-us/deutsche-boerse-group',
  url: BASE,
  lang: 'en',
  metadata: { title: 'Deutsche Börse Group', description: 'About us', 'og:image': `${HOST}/og.jpg` },
  sections: [
    { metadata: {}, content: [{ type: 'default', html: '<h1>Deutsche Börse Group</h1><p>We create trust.</p>' }] },
    {
      metadata: { style: 'grey' },
      content: [{
        type: 'block', name: 'teaser', variants: ['background'], rows: [[`<picture><img src="${HOST}/t.jpg" alt="Teaser" width="800" height="450"></picture>`, '<h3>Careers</h3><p>Join us.</p>']],
      }],
    },
  ],
};

test('contentFor: what /api/content answers, flattened so a query stays within the depth limit', () => {
  const c = contentFor(PAGE);
  assert.deepEqual([c.title, c.description, c.lang], ['Deutsche Börse Group', 'About us', 'en']);
  assert.deepEqual(c.metadata[2], { name: 'og:image', value: `${HOST}/og.jpg` });
  assert.deepEqual(c.sections, [{ index: 0, metadata: [] }, { index: 1, metadata: [{ name: 'style', value: 'grey' }] }]);
  assert.equal(c.items.length, 2);
  assert.deepEqual({ ...c.items[0], html: undefined }, {
    section: 0,
    kind: 'default',
    name: null,
    variants: [],
    html: undefined,
    text: 'Deutsche Börse Group\nWe create trust.',
    images: [],
    cells: [],
    // since order 116 the structured form's fields, empty for default content
    form: null,
    entries: [],
    table: null,
    feed: null,
    video: null,
    panels: null,
    adopts: null,
  });
  const teaser = c.items[1];
  assert.deepEqual([teaser.section, teaser.kind, teaser.name, teaser.variants], [1, 'block', 'teaser', ['background']]);
  assert.deepEqual(teaser.cells.map((cell) => [cell.row, cell.column, cell.text, cell.images.length]), [[0, 0, '', 1], [0, 1, 'Careers\nJoin us.', 0]]);
  assert.deepEqual(teaser.cells[0].images[0], {
    src: `${HOST}/t.jpg`, alt: 'Teaser', width: 800, height: 450,
  });
  assert.equal(teaser.html, null);
});

const INDEX = {
  status: 200,
  body: {
    items: [{
      path: '/dbg-en/about-us/deutsche-boerse-group', url: BASE, title: 'Deutsche Börse Group', description: 'About us', lang: 'en', brand: 'dbg', type: 'page', lastModified: 1796000000,
    }],
  },
  meta: {},
};
const stub = () => {
  const calls = [];
  return {
    calls,
    call: async (path) => {
      calls.push(path);
      if (path.startsWith('/api/search-index.json')) return INDEX;
      if (path === '/api/content/dbg-en/about-us/deutsche-boerse-group' || path === '/api/content/dbg-en/demo/status') {
        return { status: 200, body: { ...PAGE, path: path.slice('/api/content'.length) }, meta: {} };
      }
      return { status: 404, body: { error: 'not-found', message: `no content at ${path}` }, meta: {} };
    },
  };
};
const Q = `{ page(path: "/dbg-en/about-us/deutsche-boerse-group") { title date content { lang items { section kind name text cells { row column text images { src alt width height } } } } } }`;

test('GraphQL page(path:) { content }: the page JSON through GraphQL, one route call more', async () => {
  const s = stub();
  const r = await execute({ query: Q }, { resolvers, call: s.call });
  assert.equal(r.errors, undefined, JSON.stringify(r.errors));
  assert.equal(r.data.page.title, 'Deutsche Börse Group');
  assert.equal(r.data.page.content.lang, 'en');
  assert.deepEqual(r.data.page.content.items[1].cells[0].images[0], {
    src: `${HOST}/t.jpg`, alt: 'Teaser', width: 800, height: 450,
  });
  assert.deepEqual(s.calls, ['/api/search-index.json', '/api/content/dbg-en/about-us/deutsche-boerse-group']);
  const plain = stub();
  await execute({ query: '{ page(path: "/dbg-en/about-us/deutsche-boerse-group") { title } }' }, { resolvers, call: plain.call });
  assert.deepEqual(plain.calls, ['/api/search-index.json'], 'no content asked: no content fetched');
});

test('GraphQL page(path:): a published page the index does not list still answers, from its content', async () => {
  const s = stub();
  const r = await execute({ query: '{ page(path: "/dbg-en/demo/status") { path title brand content { title } } }' }, { resolvers, call: s.call });
  assert.equal(r.errors, undefined, JSON.stringify(r.errors));
  assert.deepEqual(r.data.page, {
    path: '/dbg-en/demo/status', title: 'Deutsche Börse Group', brand: 'DBG', content: { title: 'Deutsche Börse Group' },
  });
  const none = await execute({ query: '{ page(path: "/dbg-en/nope") { title } }' }, { resolvers, call: stub().call });
  assert.equal(none.data.page, null);
});

test('the cost and the limits: content costs 10 more, only on page(path:), and fits the depth rule', () => {
  assert.equal(CONTENT_COST, 10);
  assert.equal(queryCost({ query: Q }), 1 + CONTENT_COST);
  assert.equal(queryCost({ query: '{ page(path: "/x") { title } }' }), 1);
  assert.deepEqual(limitErrors(Q), [], 'page > content > items > cells > images > src is depth 6');
  assert.equal(LIMITS.depth, 6);
  assert.match(limitErrors('{ pages(limit: 5) { items { content { title } } } }').join(), /content is only available on page\(path:\)/);
  const five = `{ ${[0, 1, 2, 3, 4].map((i) => `p${i}: page(path: "/x${i}") { content { title } }`).join(' ')} }`;
  assert.equal(queryCost({ query: five }), 5 * (1 + CONTENT_COST), 'five pages with content in one query: 55');
});

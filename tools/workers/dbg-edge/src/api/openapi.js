/**
 * The OpenAPI 3.1 description of the public read API of dbg-edge (order 99), served at
 * GET /api/openapi.json. Import, approval and dark-site switch routes are not described: they need
 * the import token or a sign-in. test/dbg-edge-openapi.test.mjs keeps it honest: every public
 * route of the router is described and nothing else, and the examples and the real answers
 * (saved live answers, the Worker's own answers) match these schemas, which allow no other fields.
 */
// the examples are real answers, one object per line, so they read like the answers they mirror
/* eslint-disable max-len */

const str = { type: 'string' };
const strOrNull = { type: ['string', 'null'] };
const num = { type: 'number' };
const numOrNull = { type: ['number', 'null'] };
const int = { type: 'integer' };
const bool = { type: 'boolean' };
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties, required = Object.keys(properties), extra = {}) => ({
  type: 'object', properties, required, additionalProperties: false, ...extra,
});
const arrayOf = (items) => ({ type: 'array', items });
const mapOf = (values) => ({ type: 'object', additionalProperties: values });

const META_EXAMPLE = (source, extra = {}) => ({
  source, asOf: '2026-11-30T16:30:00.000Z', delayMinutes: null, mock: false, tookMs: 42, ...extra,
});

const json = (schema, example, description = 'OK') => ({
  description, content: { 'application/json': { schema, ...(example ? { example } : {}) } },
});
// conditional requests (order 122): every JSON, Atom and RSS GET answers 304 for its ETag
const NOT_MODIFIED = { 304: { $ref: '#/components/responses/NotModified' } };
const COMMON = {
  ...NOT_MODIFIED,
  400: { $ref: '#/components/responses/BadRequest' },
  429: { $ref: '#/components/responses/TooMany' },
  502: { $ref: '#/components/responses/Upstream' },
};
const query = (name, schema, example, description, required = false) => ({
  name, in: 'query', required, schema, example, ...(description ? { description } : {}),
});
const pathParam = (name, schema, example, description) => ({
  name, in: 'path', required: true, schema, example, ...(description ? { description } : {}),
});
const ISIN = pathParam('isin', { type: 'string', pattern: '^[A-Z0-9]{12}$' }, 'DE0008469008', 'ISIN of the index (DE0008469008 = DAX)');
const NEWS_SOURCES = ['eurex-circulars', 'eurex-news', 'dbg-press', 'dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory', 'feeds', 'all'];
const FILTER = (name, example, description) => query(name, { type: 'array', items: str }, example, `${description} (may repeat: OR inside the facet)`);

export const OPENAPI = {
  openapi: '3.1.0',
  info: {
    title: 'Deutsche Börse Group showcase: public read API (dbg-edge)',
    version: '2026-12-01',
    license: { name: 'Proprietary: showcase data for the demo, no license granted' },
    description: [
      'Read-only data APIs of the showcase, answered by the Cloudflare Worker dbg-edge on both brand hosts.',
      'Every answer is JSON with a `meta` object (`source`, `asOf`, `delayMinutes`, `mock`, `tookMs`); errors are',
      '`{ "error": "<code>", "message": "<text>" }`. All routes answer CORS (`Access-Control-Allow-Origin: *`).',
      'Rate limits per client address and route group (60 s, per Cloudflare location): GraphQL 1,200 cost units,',
      'search, news and content 600 requests, other reads 1,200 requests; over the limit 429 with `Retry-After`.',
      'Every counted answer carries `x-rate-limit: <group>; cost=<units>; <state>`.',
      'Conditional requests (since order 122): every 200 JSON, Atom and RSS answer of a GET or HEAD has a weak `ETag`',
      '(a hash of the body without the time it was read: `meta.asOf`, `meta.tookMs`, an RSS `lastBuildDate`, an Atom',
      'feed\'s own `updated`); a request with `If-None-Match` naming it gets 304 without a body, with the same `ETag` and',
      '`Cache-Control`. CORS exposes `ETag` and `x-rate-limit`, and the preflight allows `If-None-Match`.',
      'Not described here: `/api/import/*` (feed and instrument import, approvals, schedule, audit) and',
      '`POST /api/darksite/switch`, which need the import token or a sign-in.',
      'Human-readable reference: docs/api/README.md in the repository moved-permanently/dbg-com.',
    ].join(' '),
  },
  // public: no route of this description needs authentication
  security: [],
  servers: [
    { url: 'https://deutsche-boerse.goeslive.today', description: 'Deutsche Börse Group' },
    { url: 'https://eurex.goeslive.today', description: 'Eurex' },
  ],
  tags: [
    { name: 'market', description: 'Index and Eurex futures data' },
    { name: 'news', description: 'News lists and feeds' },
    { name: 'search', description: 'Instrument search and the search index of the pages' },
    { name: 'content', description: 'Published pages as JSON, and their archive' },
    { name: 'graphql', description: 'Read-only GraphQL over the routes above' },
    { name: 'status', description: 'Dark site state and this description' },
    { name: 'imports', description: 'Data the Import Center\'s plans write (order 162): the market data vendor list, suspensions of price determination' },
    { name: 'docs', description: 'Read-only copies of the API documentation, the TypeScript types, the headless example\'s source and the SBOMs, built into the Worker with each deploy' },
  ],
  paths: {
    '/api/market/index/{isin}': {
      get: {
        operationId: 'getIndexSnapshot',
        tags: ['market'],
        summary: 'Index snapshot (last, change, day range)',
        parameters: [ISIN],
        responses: {
          200: json(ref('IndexSnapshot'), {
            isin: 'DE0008469008',
            name: 'DAX',
            last: 25514.2,
            change: 72.96,
            changePercent: 0.29,
            dayHigh: 25619.76,
            dayLow: 25165.72,
            prevClose: 25441.24,
            currency: 'PTS',
            time: '2026-11-30T16:30:00.000Z',
            meta: META_EXAMPLE('Simulated index feed for the demo (previous close: Eurex)', { delayMinutes: 0, mock: true }),
          }),
          ...COMMON,
        },
      },
    },
    '/api/market/index/{isin}/intraday': {
      get: {
        operationId: 'getIndexIntraday',
        'x-example': 'resolution=5',
        tags: ['market'],
        summary: 'Intraday points of an index',
        parameters: [ISIN, query('resolution', { type: 'integer', enum: [1, 5, 15] }, 5, 'minutes between points')],
        responses: {
          200: json(ref('IndexIntraday'), {
            isin: 'DE0008469008',
            resolution: 5,
            prevClose: 25441.24,
            points: [{ t: '2026-11-30T08:00:00.000Z', v: 25441.24 }, { t: '2026-11-30T08:05:00.000Z', v: 25416.88 }],
            meta: META_EXAMPLE('Simulated index feed for the demo (previous close: Eurex)', { delayMinutes: 0, mock: true }),
          }),
          ...COMMON,
        },
      },
    },
    '/api/market/index/{isin}/constituents': {
      get: {
        operationId: 'getIndexConstituents',
        'x-example': 'sort=turnover&order=desc',
        tags: ['market'],
        summary: 'Constituents of an index',
        parameters: [
          ISIN,
          query('sort', { type: 'string', enum: ['turnover', 'change', 'name'] }, 'turnover'),
          query('order', { type: 'string', enum: ['desc', 'asc'] }, 'desc'),
        ],
        responses: {
          200: json(ref('IndexConstituents'), {
            isin: 'DE0008469008',
            items: [{
              isin: 'DE0007164600', wkn: '716460', name: 'SAP SE', last: 191.18, change: -0.8, changePercent: -0.42, volume: 7966024, turnover: 1522944468.32, time: '2026-11-30T16:30:00.000Z',
            }],
            meta: META_EXAMPLE('Simulated index feed for the demo (previous close: Eurex)', { delayMinutes: 0, mock: true }),
          }),
          ...COMMON,
        },
      },
    },
    '/api/market/eurex/futures/{product}': {
      get: {
        operationId: 'getFutures',
        tags: ['market'],
        summary: 'Eurex futures of a product, one row per expiry (15 min delayed)',
        description: 'The products are the rows of the DA sheet /data/eurex-products on dbg-eurex (code, www product id, name, underlying, currency, decimals, order book fragment and page under /ex-en/), read at most every 5 minutes; while the sheet cannot be read, FDAX, FESX and FGBL answer. A code the list does not hold answers 404 `unknown-product`, naming the known codes. Since order 209 `figures` says where volume, open interest and trades come from: `report` (the newest imported Eurex report "Trading Quantities", when it is not older than the last completed trading day; then every expiry has them from that report, with `trades`, and `date` is its business date) or `www` (www.eurex.com\'s order book, no trades). The quotes are www.eurex.com\'s either way.',
        parameters: [pathParam('product', str, 'FDAX', 'Eurex product code, a row of the products sheet (e.g. FDAX, FESX, FGBL, FBEU); case does not matter')],
        responses: {
          200: json(ref('Futures'), {
            product: 'FDAX',
            name: 'DAX Futures',
            currency: 'EUR',
            underlying: 'DAX',
            url: 'https://www.eurex.com/ex-en/markets/idx/dax/DAX-Futures-139902',
            expiries: [{
              expiry: '2026-12', bidSize: 2, bid: 25479, ask: 25481, askSize: 4, last: 25479, changePercent: -0.3, volume: 17318, openInterest: 38178, change: -76.7, settlement: 25471,
            }],
            figures: { source: 'www' },
            meta: META_EXAMPLE('Eurex (www.eurex.com)', { delayMinutes: 15 }),
          }),
          404: { $ref: '#/components/responses/NotFound' },
          ...COMMON,
        },
      },
    },
    '/api/news': {
      get: {
        operationId: 'getNews',
        'x-example': 'source=dbg-press&lang=en&limit=5',
        tags: ['news'],
        summary: 'The latest items of a news source',
        parameters: [
          query('source', { type: 'string', enum: NEWS_SOURCES, default: 'all' }, 'dbg-press'),
          query('limit', {
            type: 'integer', minimum: 1, maximum: 300, default: 10,
          }, 5, 'at most 50 for all and feeds; up to 300 for the lists read across www\'s pages: the IR lists (dbg-ad-hoc, dbg-voting-rights, dbg-regulatory: since order 158 the whole list when www\'s total fits 300 items, else the last 3 years) and the press lists (dbg-press, eurex-circulars, eurex-news, the last 12 months, read beyond www\'s first page only when more than 10 are asked)'),
          query('lang', { type: 'string', enum: ['de', 'en'], default: 'en' }, 'en', '`de` or `en`, en without it; another value is 400. The page language: the German or English press and IR lists and, since order 147, Eurex circulars (`eurex-circulars` with `de` is www\'s German list, with German titles); the Eurex news (`eurex-news`) are English in both'),
          query('tag', str, 'Focus', 'only items with this tag (case-insensitive)'),
        ],
        responses: {
          200: json(ref('NewsList'), {
            items: [{
              source: 'dbg-press', date: '2026-11-27', title: 'Deutsche Börse Group receives unconditional clearance', url: 'https://www.deutsche-boerse.com/dbg-en/media/press-releases/x', tags: ['Press release'],
            }],
            meta: META_EXAMPLE('Deutsche Börse press releases'),
          }),
          ...COMMON,
        },
      },
    },
    '/api/news.rss': {
      get: {
        operationId: 'getNewsRss',
        'x-example': 'source=dbg-press&lang=en',
        tags: ['news'],
        summary: 'The same news as an RSS 2.0 feed',
        parameters: [
          query('source', { type: 'string', enum: NEWS_SOURCES, default: 'all' }, 'dbg-press'),
          query('lang', { type: 'string', enum: ['de', 'en'], default: 'en' }, 'en', '`de` or `en`, en without it; another value is 400. As for /api/news (the items), and the channel\'s language, source names and link'),
        ],
        responses: {
          200: { description: 'RSS 2.0', content: { 'application/rss+xml': { schema: str } } },
          ...COMMON,
        },
      },
    },
    '/api/instruments/search': {
      get: {
        operationId: 'searchInstruments',
        'x-example': 'q=turbo+dax&limit=5',
        tags: ['search'],
        summary: 'Instrument search; with an ISIN or WKN as q, the detail of one instrument',
        description: 'Words match name, ISIN, WKN and symbol by prefix. An ISIN or WKN as `q` finds that instrument (the detail lookup; there is no separate detail route). Rows with `testData: true` are invented for the demo (ISINs starting QZ).',
        parameters: [
          query('q', str, 'turbo dax', 'ISIN, WKN or words of the name'),
          FILTER('type', ['Knock-out'], 'instrument type'),
          FILTER('issuer', ['Mainufer Bank'], 'issuer'),
          FILTER('underlying', ['DAX'], 'underlying'),
          FILTER('currency', ['EUR'], 'currency'),
          FILTER('venue', ['Frankfurt'], 'venue'),
          query('maturityFrom', { type: 'string', format: 'date' }, '2027-01-01'),
          query('maturityTo', { type: 'string', format: 'date' }, '2027-12-31'),
          query('sort', { type: 'string', enum: ['relevance', 'name', 'maturity'] }, 'relevance'),
          query('limit', {
            type: 'integer', minimum: 1, maximum: 100, default: 20,
          }, 5),
          query('offset', { type: 'integer', minimum: 0, default: 0 }, 0),
          query('scope', { type: 'string', enum: ['all', 'eurex'], default: 'all' }, 'all'),
        ],
        responses: {
          200: json(ref('InstrumentSearch'), {
            total: 215579,
            estimated: true,
            offset: 0,
            limit: 5,
            items: [{
              isin: 'QZTVXF3Q7L67', wkn: 'QZTVXF', symbol: null, name: 'Turbo Short DAX 27.800', type: 'Knock-out', issuer: 'Taunus Capital', underlying: 'DAX', currency: 'EUR', venue: 'Frankfurt', maturity: null, strike: 27800, segment: 'Zertifikate & Hebelprodukte', testData: true,
            }],
            facets: {
              type: { 'Knock-out': 215579 }, issuer: { 'Taunus Capital': 30191 }, underlying: { DAX: 215579 }, currency: { EUR: 215579 }, venue: { Frankfurt: 215579 }, maturityYear: { 2027: 24465 },
            },
            meta: META_EXAMPLE('Xetra tradable instruments and Eurex products (public reference data) plus invented certificates and warrants (test data)', { mock: true }),
          }),
          ...COMMON,
        },
      },
    },
    '/api/search': {
      get: {
        operationId: 'search',
        'x-example': 'q=dax&lang=de&limit=5',
        tags: ['search'],
        summary: 'Full-text search over the pages of both brands, ranked as the site search (order 128)',
        description: 'The site search block\'s own ranking (blocks/site-search/search.js): every word must match, as a whole word, a word prefix or (from three letters) inside a word, title before description before path; accents fold, ae/oe/ue match ä/ö/ü. With `lang`, pages in that language come first and a page whose twin is in it is left out. Reads the same query indexes as /api/search-index.json (no request to www). Since order 154 a word also matches the page text (headings, paragraphs, list items, block cells of the published page, kept by the Worker in D1 and read from aem.live), as a word or word prefix; such a result ranks after every title and description match and carries `snippet`. Short, empty, odd or long `q` and unknown values answer 400.',
        parameters: [
          query('q', { type: 'string', minLength: 2, maxLength: 100 }, 'dax', 'the words to search for: at least 2 letters or digits, at most 100 characters and 8 words', true),
          query('brand', { type: 'string', enum: ['dbg', 'eurex', 'both'], default: 'both' }, 'both', 'one brand, or both'),
          query('lang', { type: 'string', enum: ['de', 'en'] }, 'de', '`de` or `en`; without it no language view (pages of both languages); another value is 400. The page language, as the site search on a German or English page: pages in that language first, a page whose twin is in it left out. Eurex (since order 138): a German /ex-de page never appears with `en`; an English Eurex page appears with `de` unless its German twin is indexed'),
          query('limit', {
            type: 'integer', minimum: 1, maximum: 50, default: 10,
          }, 5),
          query('offset', {
            type: 'integer', minimum: 0, maximum: 500, default: 0,
          }, 0),
          query('type', { type: 'array', items: { type: 'string', enum: ['page', 'news', 'press release', 'circular', 'announcement'] } }, ['page'], 'only these kinds (as the block\'s type filter)'),
          query('date', { type: 'string', enum: ['7d', '30d', '1y'] }, '30d', 'only pages changed in this period'),
          query('sort', { type: 'string', enum: ['relevance', 'date'], default: 'relevance' }, 'relevance'),
        ],
        responses: {
          200: json(ref('SearchResult'), {
            q: 'dax',
            total: 11,
            offset: 0,
            limit: 1,
            items: [{
              path: '/ex-en/markets/idx/dax', url: 'https://eurex.goeslive.today/ex-en/markets/idx/dax', title: 'DAX® Derivatives', description: null, brand: 'eurex', lang: 'en', image: null, type: 'page', date: '2026-11-30T21:00:00.000Z', other: false, snippet: null,
            }],
            facets: {
              brand: { dbg: 6, eurex: 5 },
              type: {
                page: 11, news: 0, 'press release': 0, circular: 0, announcement: 0,
              },
            },
            index: { asOf: '2026-12-02T03:30:00.000Z', pages: 538, bodyPages: 538 },
            meta: META_EXAMPLE('Query indexes of the brand sites, ranked as the site search'),
          }),
          ...COMMON,
        },
      },
    },
    '/api/search-index.json': {
      get: {
        operationId: 'getSearchIndex',
        'x-example': 'brand=dbg',
        tags: ['search'],
        summary: 'All published pages of both brands, from their query indexes',
        parameters: [query('brand', { type: 'string', enum: ['dbg', 'eurex'] }, 'dbg', 'only the pages of one brand')],
        responses: {
          200: json(ref('SearchIndex'), {
            items: [{
              path: '/dbg-de/investor-relations', title: 'Investor Relations', description: 'Die offizielle Website der Deutsche Börse Group', image: '/dbg-de/media_1.png', lastModified: 1796057765, lang: 'de', type: 'page', brand: 'dbg', url: 'https://deutsche-boerse.goeslive.today/dbg-de/investor-relations',
            }],
            meta: META_EXAMPLE('Query indexes of the brand sites'),
          }),
          ...COMMON,
        },
      },
    },
    '/api/content/{path}': {
      get: {
        operationId: 'getContent',
        tags: ['content'],
        summary: 'A published page as JSON: metadata, sections, default content and blocks',
        description: 'The page path without its leading slash; it contains slashes (`dbg-de/investor-relations`), which may also be sent encoded as %2F. Since order 116 the most used blocks also carry `structured` (schema Structured): items (cards, teaser, teaser-grid, stage, columns, lightbox-image, further-information), links (breadcrumb, sub-navigation), accordion, tabs, table, news-feed or video, next to their unchanged rows; other blocks have none. Since order 134 `alternates` names the page and its twin in the other language from its brand\'s language map (lang, path, url absolute on the brand host), as the hreflang links in the page\'s head; empty for a page without a twin. Since order 138 also on the Eurex host: German pages under /ex-de are lang de and pair with /ex-en pages through the Eurex language map. There is no `lang` parameter: the path\'s language folder decides (/dbg-de and /ex-de de, /dbg-en and /ex-en en; `lang` null for paths without one). Since order 135 a trailing slash names the folder\'s index page (`dbg-de/maerkte-services/ims/`, a DA document named index), without one the page next to it (`dbg-de/maerkte-services/ims`); a trailing slash where the folder has no index page is 404.',
        parameters: [pathParam('path', str, 'dbg-de/investor-relations', 'page path without the leading slash')],
        responses: {
          200: json(ref('Content'), {
            path: '/dbg-de/investor-relations',
            url: 'https://deutsche-boerse.goeslive.today/dbg-de/investor-relations',
            lang: null,
            metadata: { title: 'Investor Relations', description: 'Die offizielle Website der Deutsche Börse Group' },
            sections: [{
              metadata: {},
              content: [
                {
                  type: 'block',
                  name: 'breadcrumb',
                  variants: [],
                  rows: [['<ul><li><a href="https://deutsche-boerse.goeslive.today/dbg-de">Deutsche Börse Group</a></li></ul>']],
                  structured: {
                    form: 'links',
                    entries: [{
                      title: 'Deutsche Börse Group', text: null, image: null, video: null, link: { href: 'https://deutsche-boerse.goeslive.today/dbg-de', label: 'Deutsche Börse Group' }, links: [], options: [], level: 0, current: null, row: null, column: null,
                    }],
                  },
                },
                { type: 'default', html: '<h1>Investor Relations</h1>' },
              ],
            }],
            alternates: [
              { lang: 'de', path: '/dbg-de/investor-relations', url: 'https://deutsche-boerse.goeslive.today/dbg-de/investor-relations' },
              { lang: 'en', path: '/dbg-en/investor-relations', url: 'https://deutsche-boerse.goeslive.today/dbg-en/investor-relations' },
            ],
            meta: META_EXAMPLE('Published page (Edge Delivery Services)'),
          }),
          404: { $ref: '#/components/responses/NotFound' },
          ...COMMON,
        },
      },
    },
    '/api/archive': {
      get: {
        operationId: 'getArchive',
        tags: ['content'],
        summary: 'Archived versions of a page; with `at`, the version published at that time',
        parameters: [
          query('path', str, '/dbg-de/demo/geplante-veroeffentlichung', 'page path, starting with /', true),
          query('at', { type: 'string', format: 'date-time' }, '2026-11-30T20:00:00Z', 'ISO time: the version valid then'),
        ],
        responses: {
          200: json({ anyOf: [ref('ArchiveVersions'), ref('ArchiveAt')] }, {
            path: '/dbg-de/demo/geplante-veroeffentlichung',
            items: [{
              id: 12, title: 'Geplante Veröffentlichung (Demo)', validFrom: '2026-11-30T20:10:00.000Z', capturedAt: '2026-11-30T20:10:05.000Z', sha: '3f9a0c', url: 'https://deutsche-boerse.goeslive.today/_archive/12/dbg-de/demo/geplante-veroeffentlichung',
            }],
            meta: META_EXAMPLE('Archive of the published pages'),
          }),
          404: { $ref: '#/components/responses/NotFound' },
          ...COMMON,
        },
      },
    },
    '/api/changes': {
      get: {
        operationId: 'getChanges',
        'x-example': 'brand=dbg',
        tags: ['content'],
        summary: 'Publish event feed: pages published or unpublished, newest first',
        description: 'From the admin logs of both brand sites. One entry per publish or unpublish of a page; previews, sheets, media and non-public paths stay out, and nothing personal from the log is ever included. Poll with since= the newest `at` you have seen. At most 200 entries; `truncated` is true when there were more, or when since was more than 7 days back (then it starts 7 days back). Cached 60 s.',
        parameters: [
          query('since', { type: 'string', format: 'date-time' }, '2026-12-01T10:00:00Z', 'only changes after this time (default: the last 24 hours, at most 7 days back)'),
          query('brand', { type: 'string', enum: ['dbg', 'eurex'] }, 'dbg'),
          query('lang', { type: 'string', enum: ['de', 'en'] }, 'de', '`de` or `en`: only pages of that language folder (/dbg-de and /ex-de de, /dbg-en and /ex-en en); without it both; another value is 400'),
          query('type', { type: 'string', enum: ['page', 'announcement', 'circular', 'all'], default: 'page' }, 'announcement', 'since order 167b: `page` (the default: every publish except the copies of the import plans), `announcement` (the IR notices of plan 9600, about 1,000 during its backfill on 3 Dec 2026), `circular` (since order 203: the Eurex circulars of the circulars plan), `all` (every one); another value is 400. The 200 newest are cut after this filter'),
        ],
        responses: {
          200: json(ref('Changes'), {
            since: '2026-12-01T10:00:00.000Z',
            truncated: false,
            truncatedBy: [],
            items: [{
              brand: 'dbg', action: 'publish', path: '/dbg-de/demo/geplante-veroeffentlichung', url: 'https://deutsche-boerse.goeslive.today/dbg-de/demo/geplante-veroeffentlichung', lang: 'de', at: '2026-12-01T16:31:02.000Z', type: 'page',
            }],
            meta: META_EXAMPLE('Admin logs of the brand sites (publish and unpublish)'),
          }),
          ...COMMON,
          503: { $ref: '#/components/responses/Unavailable' },
        },
      },
    },
    '/api/changes.atom': {
      get: {
        operationId: 'getChangesAtom',
        'x-example': 'brand=dbg&lang=de',
        tags: ['content'],
        summary: 'The same publish event feed as Atom 1.0',
        parameters: [
          query('since', { type: 'string', format: 'date-time' }, '2026-12-01T10:00:00Z'),
          query('brand', { type: 'string', enum: ['dbg', 'eurex'] }, 'dbg'),
          query('lang', { type: 'string', enum: ['de', 'en'] }, 'de', '`de` or `en`: only pages of that language folder (/dbg-de and /ex-de de, /dbg-en and /ex-en en); without it both; another value is 400'),
          query('type', { type: 'string', enum: ['page', 'announcement', 'circular', 'all'], default: 'page' }, 'announcement', 'since order 167b: `page` (the default: every publish except the copies of the import plans), `announcement` (the IR notices of plan 9600, about 1,000 during its backfill on 3 Dec 2026), `circular` (since order 203: the Eurex circulars of the circulars plan), `all` (every one); another value is 400. The 200 newest are cut after this filter'),
        ],
        responses: {
          200: { description: 'Atom 1.0', content: { 'application/atom+xml': { schema: str } } },
          ...COMMON,
          503: { $ref: '#/components/responses/Unavailable' },
        },
      },
    },
    '/api/version': {
      get: {
        operationId: 'getVersion',
        tags: ['status'],
        summary: 'Which commit the Worker is running (order 145)',
        description: 'The commit, the run of the Deploy dbg-edge workflow that deployed it and the deploy time, passed at deploy as wrangler vars. Never cached (`Cache-Control: no-store`). The same, short, is the `x-showcase-version` header of every API answer ("de07b30 run 46830000001 2026-12-02T10:22:00.000Z", or "unknown"). Nulls where the Worker was deployed without them.',
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('Version'), {
            commit: 'de07b30a1b2c3d4e5f60718293a4b5c6d7e8f901',
            shortCommit: 'de07b30',
            commitUrl: 'https://github.com/moved-permanently/dbg-com/commit/de07b30a1b2c3d4e5f60718293a4b5c6d7e8f901',
            runId: '46830000001',
            runUrl: 'https://github.com/moved-permanently/dbg-com/actions/runs/46830000001',
            deployedAt: '2026-12-02T10:22:00.000Z',
          }),
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/service-status': {
      get: {
        operationId: 'getServiceStatus',
        tags: ['status'],
        summary: 'www\'s Service Status: report distribution, systems and interfaces (order 144)',
        description: 'The three tabs of the Service Status on www.deutsche-boerse.com (Information Technology), read from the public fragments www\'s own widget loads, cached 60 s: Reports (pending reports, then each report\'s status per system), Systems (end-of-day and availability times, each system\'s state and last message) and Interfaces (test gateways and heartbeats). Each status is available (green), pending (red) or stand-by (grey). A fragment that does not answer leaves its tab empty with `error` and sets `meta.partial`; none answering is 502.',
        parameters: [query('lang', { type: 'string', enum: ['de', 'en'], default: 'en' }, 'en', '`de` or `en`, en without it; another value is 400. The page language: www\'s German or English Service Status (tab names, legend, messages)')],
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('ServiceStatus'), {
            lang: 'en',
            legend: [{ status: 'available', label: 'Available' }, { status: 'pending', label: 'Pending' }, { status: 'stand-by', label: 'Stand-by' }],
            tabs: [{
              id: 'systems',
              name: 'Systems',
              rss: 'https://www.deutsche-boerse.com/dbg-en/markets-services/ps-technology/service-status/3802!rssFeed',
              notes: ['Information on delays during the technical start-of-day or end-of-day process.'],
              sections: [{
                heading: null,
                groups: [{
                  title: 'Eurex-T7', status: 'available', message: null, columns: [], rows: [{ status: null, cells: ['01.12.2026 23:25 h', 'System is available.', ''] }],
                }],
              }],
            }],
            meta: META_EXAMPLE('Service Status of www.deutsche-boerse.com (automatically generated messages; times CE(S)T)'),
          }),
          ...COMMON,
        },
      },
    },
    '/api/vendors': {
      get: {
        operationId: 'getVendors',
        tags: ['imports'],
        summary: 'The market data vendor list: information products and vendors (orders 162, 198)',
        description: 'Written by three Import Center plans: 367 (`<time>_367_iproduct.csv`: ID, IPRODUCT, SORTORDER), 250 (`<time>_250_ip_vendorlist.csv`: ID_VENDOR, ID_IPRODUCT) and 187, the vendor master (`<time>_187_vendor.csv`: ID, ID_P_CONTRACT, NAME, URL, STRASSE_POSTFACH, PLZ_ORT, PLZ_LAND, PHONE, FAX; order 198); each file replaces its list. A vendor of the master takes its `name`, address, `url`, `phone` and `fax` from it (`nameSource` master) and lists its `contracts`; a master vendor without products is listed with an empty `products`. For a number the master lacks, the public match below names it (`nameSource` public), else none. Products in the file\'s order with their vendor counts (`family` and `access` are the name before and after its last slash: Real-time, Delayed, Member Connection or a sub-vendor). The vendor file holds numbers only: a number the master lacks gets a `name` (and the address) from the public vendor list of Market Data + Services only when its set of product names equals exactly one public vendor\'s and no other number has that set (`match` exact); otherwise `name` is null and `reason` says why (ambiguous, shared, none, unknown-product). Vendors A to Z, numbers without a name after them. On the showcase the three files are built from the public vendor list (invented numbers).',
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('Vendors'), {
            counts: {
              vendors: 2, named: 1, fromMaster: 1, fromPublic: 0, products: 2, pairs: 3, contracts: 2,
            },
            products: [
              {
                id: 1001, name: 'Xetra® Core Level 1/Real-time', sort: 1, family: 'Xetra® Core Level 1', access: 'Real-time', vendors: 2,
              },
              {
                id: 1002, name: 'Xetra® Core Level 1/Delayed', sort: 2, family: 'Xetra® Core Level 1', access: 'Delayed', vendors: 1,
              },
            ],
            vendors: [
              {
                id: 500017, name: 'ARIVA.DE AG', nameSource: 'master', slug: 'ariva-de-ag-500017', match: 'exact', reason: null, street: 'Neufeldtstraße 9', city: '24118 Kiel', country: 'Germany', url: null, phone: null, fax: null, source: 'https://www.mds.deutsche-boerse.com/mds-en/real-time-data/vendorlist/ARIVA.DE-AG-1739678', contracts: [5101, 5902], products: [1001, 1002],
              },
              {
                id: 500042, name: null, nameSource: 'none', slug: 'vendor-500042', match: 'ambiguous', reason: '3 public vendors have these products: A, B, C', street: null, city: null, country: null, url: null, phone: null, fax: null, source: null, contracts: [], products: [1001],
              },
            ],
            sources: {
              names: { source: 'https://www.mds.deutsche-boerse.com/mds-en/real-time-data/vendorlist', read: '2026-12-03T00:40:00.000Z' },
              files: [{
                plan: 250, table: 'md_pairs', file: '091500_250_ip_vendorlist.csv', at: '2026-12-03T09:15:02.000Z', rows: 3,
              }],
            },
            meta: META_EXAMPLE('DBG Import Center, plans 367 (information products), 250 (vendor products) and 187 (vendor master); a vendor number the master lacks is named from the public vendor list of Market Data + Services when its products match'),
          }),
          ...COMMON,
        },
      },
    },
    '/api/vendors/{id}': {
      get: {
        operationId: 'getVendor',
        tags: ['imports'],
        summary: 'One vendor of the vendor list with its products by name (order 162)',
        description: 'By its vendor number or its slug (`ariva-de-ag-500017`, `vendor-500042`). A number the list does not hold is 404. The vendor numbers come from DBG\'s vendor files and can change with each file: take a current one from `GET /api/vendors` (the example 500017 is an invented number).',
        parameters: [pathParam('id', { type: 'string', pattern: '^[a-z0-9-]{1,90}$' }, '500017', 'vendor number or slug (the example is an invented number; a current one is in GET /api/vendors)')],
        // order 204: the nightly smoke test checks a number the list answers, not the example
        'x-example-from': { path: '/api/vendors', pick: 'vendors.0.id', param: 'id' },
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('Vendor'), {
            id: 500017,
            name: 'ARIVA.DE AG',
            nameSource: 'master',
            slug: 'ariva-de-ag-500017',
            match: 'exact',
            reason: null,
            street: 'Neufeldtstraße 9',
            city: '24118 Kiel',
            country: 'Germany',
            url: null,
            phone: null,
            fax: null,
            source: 'https://www.mds.deutsche-boerse.com/mds-en/real-time-data/vendorlist/ARIVA.DE-AG-1739678',
            contracts: [5101, 5902],
            products: [{
              id: 1001, name: 'Xetra® Core Level 1/Real-time', family: 'Xetra® Core Level 1', access: 'Real-time',
            }],
            sources: { names: { source: 'https://www.mds.deutsche-boerse.com/mds-en/real-time-data/vendorlist', read: '2026-12-03T00:40:00.000Z' }, files: [] },
            meta: META_EXAMPLE('DBG Import Center, plans 367 (information products) and 250 (vendor products); vendor names and addresses matched from the public vendor list of Market Data + Services'),
          }),
          404: { $ref: '#/components/responses/NotFound' },
          ...COMMON,
        },
      },
    },
    '/api/suspensions': {
      get: {
        operationId: 'getSuspensions',
        tags: ['imports'],
        summary: 'Current suspensions of price determination, the notices and the daily PDF (order 162)',
        description: 'Plan 394 reads `<time>_394_Web_Sus_Announcement_<yymmdd>_<n>.xls` (sheet "Meta data": Nr., ISIN, Name, Marktsegment, Wertpapierart, Antragstyp; every ISIN\'s check digit checked, one bad row refuses the file) and publishes a notice page per file under /dbg-de/feeds/aussetzung/. `rows` are the current suspensions: the latest day\'s files, an ISIN once. `pdf` is the public daily notice of the Open Market, kept as it is by a daily plan (one request a day) and served on the group host with its date (from the PDF\'s creation date).',
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('Suspensions'), {
            date: '2026-12-02',
            rows: [{
              nr: 1, isin: 'SG1Q02920318', name: 'PLACE HOLDINGS SD -,05', segment: 'Freiverkehr', type: 'Aktie', request: 'Aussetzung',
            }],
            notices: [{
              date: '2026-12-02', seq: 1, file: '090000_394_Web_Sus_Announcement_261202_1.xls', path: '/dbg-de/feeds/aussetzung/2026-12-02-1', url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/aussetzung/2026-12-02-1', rows: 1,
            }],
            pdf: {
              url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/dokumente/sus-announcement.pdf', date: '2026-12-02', read: '2026-12-03T06:00:01.000Z', checked: '2026-12-03T06:00:01.000Z', size: 12372, source: 'https://www.cashmarket.deutsche-boerse.com/resource/blob/5801258/092e6535437af33160b28245270c6653/data/Sus_Announcement.pdf',
            },
            meta: META_EXAMPLE('DBG Import Center, plan 394 (suspension files) and the public daily notice PDF (Bekanntmachung Freiverkehr)'),
          }),
          ...COMMON,
        },
      },
    },
    '/api/status': {
      get: {
        operationId: 'getStatus',
        tags: ['status'],
        summary: 'How the showcase works right now: its own probes of its upstreams, the last 24 hours',
        description: 'Every 5 minutes the Worker probes both sites\' pages, each news source, the Eurex quotes, the instrument database, the GraphQL engine and the dark-site copies, each with a short timeout. Per check: up now (null before its first run), uptime and latency (p50, p95) over 24 hours, the last failure with a short reason. `fresh` is false when no run happened for 15 minutes. Cached 30 s.',
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('Status'), {
            everyMinutes: 5,
            windowHours: 24,
            checkedAt: '2026-12-01T20:15:00.000Z',
            fresh: true,
            checks: [{
              id: 'news-eurex-circulars', name: 'News: Eurex circulars', up: true, uptime24h: 99.7, runs24h: 288, p50Ms: 412, p95Ms: 1210, lastRunAt: '2026-12-01T20:15:00.000Z', lastFailure: { at: '2026-12-01T09:40:00.000Z', reason: 'timeout after 5000 ms' }, recentRuns: [true, true, true, true, true, true],
            }],
            darksite: { dbg: { on: false }, eurex: { on: false } },
            importPlans: {
              connectors: [{ name: 'csv', ready: true }, { name: 'xls', ready: false }, { name: 'zip-csv', ready: true }, { name: 'pdf-as-is', ready: false }],
              targets: ['eurex-products', 'noop'],
              minutes: [{
                at: '2026-12-03T07:15:00.000Z', plans: 3, active: 2, invalid: 0, ran: 1, due: 1, waiting: 0, ms: 2140, subrequests: 9, longestDueMs: 0,
              }],
              announcements: {
                at: '2026-12-03T14:30:00.000Z', ok: true, total: 999, copied: 30, exists: 1, released: 0, failed: 0, left: 968, limit: 5,
              },
            },
            changesLog: {
              'dbg-com': {
                readAt: '2026-12-03T10:30:00.000Z',
                windowFrom: '2026-12-02T10:00:00.000Z',
                entries: 412,
                fullRead: {
                  at: '2026-12-03T10:00:00.000Z', pages: 3, entriesPerPage: [1000, 1000, 380], oldest: '2026-12-02T10:00:04.000Z', newest: '2026-12-03T10:00:00.000Z', cut: false,
                },
              },
            },
            meta: META_EXAMPLE('Probes of the showcase Worker (every 5 minutes)'),
          }),
          429: { $ref: '#/components/responses/TooMany' },
          503: { $ref: '#/components/responses/Unavailable' },
        },
      },
    },
    '/api/graphql': {
      get: {
        operationId: 'getGraphql',
        tags: ['graphql'],
        summary: 'A GraphQL query as a GET address (cacheable)',
        description: 'Schema: GET /api/graphql/schema. Limits, checked before anything runs: 8,000 characters, queries only, depth 6, 5 root fields, cost 500 (each root field 1 plus its `limit`; a page\'s `content`, only on `page(path:)`, 10 more). A page\'s content (`page(path:) { content { … } }`) is what /api/content answers, with each fragment as sanitized HTML and plain text and images as objects. Each request counts with its cost against the rate limit (also a query refused by the limits); the answer\'s `x-rate-limit` header shows it, over the limit 429.',
        parameters: [
          query('query', str, '{ pages(limit: 1) { total } }', 'the GraphQL query', true),
          query('variables', str, '{"n":1}', 'variables as JSON'),
          query('operationName', str, 'P'),
        ],
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('GraphqlResult'), { data: { pages: { total: 368 } } }),
          400: json(ref('GraphqlErrors'), { errors: [{ message: 'Cannot query field "nope" on type "Query".', locations: [{ line: 1, column: 3 }] }] }, 'Invalid query (nothing ran)'),
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
      post: {
        operationId: 'postGraphql',
        tags: ['graphql'],
        summary: 'A GraphQL query',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: object({ query: str, variables: { type: 'object', additionalProperties: true }, operationName: strOrNull }, ['query']),
              example: { query: '{ news(source: DBG_AD_HOC, lang: DE, limit: 3) { items { date title } } }' },
            },
          },
        },
        responses: {
          200: json(ref('GraphqlResult'), { data: { news: { items: [{ date: '2026-11-27', title: 'Deutsche Börse AG: Freigabe der Allfunds-Akquisition' }] } } }),
          400: json(ref('GraphqlErrors'), { errors: [{ message: 'The endpoint is read-only: mutation is not supported, only queries', locations: [{ line: 1, column: 1 }] }] }, 'Invalid query (nothing ran)'),
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/graphql/schema': {
      get: {
        operationId: 'getGraphqlSchema',
        tags: ['graphql'],
        summary: 'The GraphQL schema as SDL',
        responses: {
          200: { description: 'SDL', content: { 'text/plain': { schema: str } } },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/docs': {
      get: {
        operationId: 'getDocs',
        tags: ['docs'],
        summary: 'The API documentation (docs/api/README.md) as an HTML page',
        description: 'Rendered at build time (marked) into the Worker\'s bundle; links to other repository files go to GitHub and need access. Weak ETag and 304 as the JSON answers.',
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'The page (no scripts)', content: { 'text/html': { schema: str } } },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/docs.md': {
      get: {
        operationId: 'getDocsMarkdown',
        tags: ['docs'],
        summary: 'The API documentation as Markdown (docs/api/README.md as it is)',
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'Markdown', content: { 'text/markdown': { schema: str } } },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/types/{file}': {
      get: {
        operationId: 'getTypes',
        tags: ['docs'],
        summary: 'The TypeScript types of this API (examples/types: api.d.ts from this description, graphql.d.ts from the GraphQL schema)',
        parameters: [pathParam('file', { type: 'string', enum: ['api.d.ts', 'graphql.d.ts'] }, 'api.d.ts', 'the type file')],
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'TypeScript declarations', content: { 'text/plain': { schema: str } } },
          404: { $ref: '#/components/responses/NotFound' },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/examples/nextjs': {
      get: {
        operationId: 'getExampleSource',
        tags: ['docs'],
        summary: 'The headless example\'s source: an index of its files (order 125)',
        description: 'The files of examples/nextjs-headless that show how the static Next.js example (https://dbg-nextjs.goeslive.today/) is built from this API: its data layer, pages, build, deploy and tests. Read-only, built into the Worker with each deploy.',
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'The index page (no scripts)', content: { 'text/html': { schema: str } } },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/examples/nextjs/{file}': {
      get: {
        operationId: 'getExampleFile',
        tags: ['docs'],
        summary: 'One file of the headless example\'s source, as text',
        parameters: [pathParam('file', {
          type: 'string',
          // the same list as EXAMPLE_FILES (tools/workers/dbg-edge/scripts/docs-source.mjs; a test compares them)
          enum: ['lib/api.mjs', 'lib/map.mjs', 'lib/headers.mjs', 'app/layout.js', 'app/page.js', 'app/press/[lang]/page.js',
            'app/instrument/[isin]/page.js', 'app/page-json/page.js', 'app/search/page.js', 'app/robots.js', 'components/Nodes.js', 'components/SearchClient.js', 'next.config.mjs',
            'scripts/headers.mjs', 'package.json', 'wrangler.toml', 'test/map.test.mjs', 'test/headers.test.mjs',
            '.github/workflows/headless-example.yaml'],
        }, 'lib/map.mjs', 'the file, its path in examples/nextjs-headless (the workflow: from the repository root)')],
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'The file', content: { 'text/plain': { schema: str } } },
          404: { $ref: '#/components/responses/NotFound' },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/examples/node': {
      get: {
        operationId: 'getNodeExampleSource',
        tags: ['docs'],
        summary: 'The plain Node.js example\'s source: an index of its files (order 136)',
        description: 'examples/node-digest: a Node.js 24 script without dependencies that reads this API (press releases, an IR list, an instrument search) with an ETag cache (a second run gets 304s) and writes a CSV and a static HTML digest. Its script, library, README, tests and CI workflow; read-only, built into the Worker with each deploy.',
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'The index page (no scripts)', content: { 'text/html': { schema: str } } },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/examples/node/{file}': {
      get: {
        operationId: 'getNodeExampleFile',
        tags: ['docs'],
        summary: 'One file of the Node.js example\'s source, as text',
        parameters: [pathParam('file', {
          type: 'string',
          // the same list as NODE_EXAMPLE_FILES (tools/workers/dbg-edge/scripts/docs-source.mjs; a test compares them)
          enum: ['digest.mjs', 'lib/client.mjs', 'lib/digest.mjs', 'package.json', 'README.md',
            'test/client.test.mjs', 'test/digest.test.mjs', 'test/cli.test.mjs', 'test/live.test.mjs',
            '.github/workflows/node-digest.yaml'],
        }, 'lib/client.mjs', 'the file, its path in examples/node-digest (the workflow: from the repository root)')],
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'The file', content: { 'text/plain': { schema: str } } },
          404: { $ref: '#/components/responses/NotFound' },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/sbom': {
      get: {
        operationId: 'getSbomIndex',
        tags: ['docs'],
        summary: 'The software bill of materials: an index page (order 132)',
        description: 'CycloneDX 1.6 SBOMs of the three package folders the showcase ships (the site code, this Worker, the headless example), production dependencies only, made by tools/sbom from the lockfiles and built into the Worker with each deploy. The page lists every component with its version and licence, the licence summary with the copyleft, unknown and other licences (what each is for, how it comes in) and links to the three files. No scripts.',
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'The index page (no scripts)', content: { 'text/html': { schema: str } } },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/sbom/{name}.json': {
      get: {
        operationId: 'getSbom',
        tags: ['docs'],
        summary: 'One SBOM as CycloneDX 1.6 JSON, as committed in tools/sbom/{name}.cdx.json',
        description: 'Reproducible (no timestamp, no serial number); metadata.properties `dbg:source-sha256` names the hash of the production dependencies it was made from. Only the listed names are served.',
        parameters: [pathParam('name', { type: 'string', enum: ['site', 'dbg-edge', 'nextjs-headless'] }, 'nextjs-headless', 'the package folder: site (the site code), dbg-edge (this Worker), nextjs-headless (the headless example)')],
        responses: {
          ...NOT_MODIFIED,
          200: {
            description: 'The SBOM',
            content: {
              'application/vnd.cyclonedx+json': {
                // the parts a reader relies on; the rest is the CycloneDX 1.6 JSON schema (https://cyclonedx.org/schema/bom-1.6.schema.json)
                schema: {
                  type: 'object',
                  required: ['bomFormat', 'specVersion', 'metadata', 'components'],
                  properties: {
                    bomFormat: { type: 'string', enum: ['CycloneDX'] },
                    specVersion: { type: 'string', enum: ['1.6'] },
                    version: int,
                    metadata: { type: 'object' },
                    components: { type: 'array', items: { type: 'object', required: ['name', 'version'] } },
                    dependencies: { type: 'array', items: { type: 'object' } },
                  },
                },
              },
            },
          },
          404: { $ref: '#/components/responses/NotFound' },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
    '/api/darksite': {
      get: {
        operationId: 'getDarksite',
        tags: ['status'],
        summary: 'Dark site state per brand and the stored copies (nothing secret)',
        responses: {
          ...NOT_MODIFIED,
          200: json(ref('Darksite'), {
            brands: {
              dbg: { on: false, source: null, message: '' },
              eurex: {
                on: true, source: 'sheet', message: 'Wartung', since: '2026-12-01T16:30:00.000Z',
              },
            },
            copies: [{
              brand: 'dbg', lang: 'de', title: 'Deutsche Börse Group', source: 'live', fetchedAt: '2026-12-01T16:00:00.000Z', bytes: 5120,
            }],
          }),
          429: { $ref: '#/components/responses/TooMany' },
          503: { $ref: '#/components/responses/Unavailable' },
        },
      },
    },
    '/api/openapi.json': {
      get: {
        operationId: 'getOpenapi',
        tags: ['status'],
        summary: 'This description',
        responses: {
          ...NOT_MODIFIED,
          200: { description: 'OpenAPI 3.1', content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } } },
          429: { $ref: '#/components/responses/TooMany' },
        },
      },
    },
  },
  components: {
    schemas: {
      Meta: object({
        source: str,
        asOf: strOrNull,
        delayMinutes: numOrNull,
        mock: bool,
        tookMs: int,
        stale: bool,
        partial: bool,
        ageSeconds: { type: 'integer', description: '/api/changes (order 142): how many seconds ago the logs were read (the cron\'s ready copy, at most 180 s; 0 for a live read)' },
      }, ['source', 'asOf', 'delayMinutes', 'mock']),
      Error: object({ error: str, message: str }),
      IndexSnapshot: object({
        isin: str, name: str, last: num, change: num, changePercent: num, dayHigh: num, dayLow: num, prevClose: num, currency: str, time: str, meta: ref('Meta'),
      }),
      IndexIntraday: object({
        isin: str, resolution: int, prevClose: num, points: arrayOf(object({ t: str, v: num })), meta: ref('Meta'),
      }),
      IndexConstituents: object({
        isin: str,
        items: arrayOf(object({
          isin: str, wkn: strOrNull, name: str, last: numOrNull, change: numOrNull, changePercent: numOrNull, volume: numOrNull, turnover: numOrNull, time: strOrNull,
        }, ['isin', 'name'])),
        meta: ref('Meta'),
      }),
      Futures: object({
        product: str,
        name: str,
        currency: str,
        underlying: strOrNull,
        url: str,
        expiries: arrayOf(object({
          expiry: str,
          bidSize: numOrNull,
          bid: numOrNull,
          ask: numOrNull,
          askSize: numOrNull,
          last: numOrNull,
          changePercent: numOrNull,
          volume: numOrNull,
          openInterest: numOrNull,
          change: numOrNull,
          settlement: numOrNull,
          // order 209: only when figures.source is report
          trades: numOrNull,
        }, ['expiry'])),
        // order 209: where volume, open interest and trades come from
        figures: object({
          source: { type: 'string', enum: ['report', 'www'] },
          date: str,
          file: str,
          testdata: { type: 'boolean' },
        }, ['source']),
        meta: ref('Meta'),
      }, ['product', 'name', 'currency', 'underlying', 'url', 'expiries', 'meta']),
      NewsItem: object({
        source: str,
        date: strOrNull,
        time: strOrNull,
        title: str,
        url: { type: ['string', 'null'], description: 'the item on www' },
        showcaseUrl: { type: ['string', 'null'], description: 'the showcase\'s own copy of the item on the brand host (an imported press release, a feed import), where the query index lists it or an import plan published it, joined when the answer is served (order 203d); else null' },
        link: { type: ['string', 'null'], description: 'where our lists link the item (order 203): our copy of a Eurex circular where there is one (showcaseUrl), else url' },
        topic: { type: ['string', 'null'], description: 'the IR lists (since order 124): the topic chip of the item on www, e.g. "Regulatory announcement", "Ad-hoc-Meldung"; null when www shows none' },
        teaser: { type: ['string', 'null'], description: 'the IR lists (since order 124): the teaser text under the title on www, plain text, trimmed (up to about 290 characters, as www shortens it)' },
        tags: arrayOf(str),
      }, ['source', 'title', 'tags']),
      NewsList: object({
        items: arrayOf(ref('NewsItem')),
        total: { type: ['integer', 'null'], description: 'how many entries the source has (www\'s count); null when unknown (a tag filter, the feed imports)' },
        more: { type: 'boolean', description: 'entries exist beyond this answer: cut off by the limit, www\'s first page, the 3-year cap of the IR lists, the 12-month cap of the press lists or a source read only in part' },
        meta: ref('Meta'),
      }, ['items', 'meta']),
      Instrument: object({
        isin: str, wkn: strOrNull, symbol: strOrNull, name: str, type: strOrNull, issuer: strOrNull, underlying: strOrNull, currency: strOrNull, venue: strOrNull, maturity: strOrNull, strike: numOrNull, segment: strOrNull, testData: bool,
      }, ['isin', 'name', 'testData']),
      InstrumentSearch: object({
        total: int,
        estimated: bool,
        offset: int,
        limit: int,
        items: arrayOf(ref('Instrument')),
        facets: mapOf(mapOf(int)),
        meta: ref('Meta'),
      }, ['total', 'offset', 'limit', 'items', 'meta']),
      SearchHit: object({
        path: str,
        url: { type: 'string', description: 'the page on its brand host' },
        title: strOrNull,
        description: strOrNull,
        brand: { type: 'string', enum: ['dbg', 'eurex'] },
        lang: strOrNull,
        image: { type: ['string', 'null'], description: 'the page\'s image, absolute, when the index has one' },
        type: { type: 'string', enum: ['page', 'news', 'press release', 'circular', 'announcement'] },
        date: { type: ['string', 'null'], description: 'last modified, ISO 8601' },
        other: { type: 'boolean', description: 'a page in the other language without a twin in the asked one (ranked after)' },
        snippet: {
          oneOf: [object({
            text: { type: 'string', description: 'about 160 characters of the page text around the first hit, … where cut' },
            marks: {
              type: 'array',
              items: {
                type: 'array', items: int, minItems: 2, maxItems: 2,
              },
              description: '[start, end) of each matched word in text',
            },
          }), { type: 'null' }],
          description: 'since order 154: for a result found in the page text (a word in neither title, description nor path), the text around the first hit; null otherwise',
        },
      }),
      SearchResult: object({
        q: str,
        total: int,
        offset: int,
        limit: int,
        items: arrayOf(ref('SearchHit')),
        facets: object({ brand: mapOf(int), type: mapOf(int) }),
        index: object({
          asOf: { type: ['string', 'null'], description: 'when the index was read' },
          pages: int,
          bodyPages: { type: 'integer', description: 'since order 154: pages read into the full-text table, also those without text (equals pages once the backfill is through; 0 before the first cron run or without D1)' },
          missing: arrayOf(str),
        }, ['asOf', 'pages']),
        meta: ref('Meta'),
      }),
      SearchIndex: object({
        items: arrayOf(object({
          path: str, title: strOrNull, description: strOrNull, image: strOrNull, lastModified: numOrNull, lang: strOrNull, type: strOrNull, brand: str, url: str,
        }, ['path', 'brand', 'url'])),
        meta: ref('Meta'),
      }),
      Content: object({
        path: str,
        url: str,
        lang: strOrNull,
        metadata: mapOf(str),
        sections: arrayOf(object({
          metadata: mapOf(str),
          content: arrayOf({
            anyOf: [
              object({
                type: { type: 'string', enum: ['block'] }, name: str, variants: arrayOf(str), rows: arrayOf(arrayOf(str)), structured: ref('Structured'),
              }, ['type', 'name', 'variants', 'rows']),
              object({ type: { type: 'string', enum: ['default'] }, html: str }),
            ],
          }),
        })),
        // order 134: the page and its twin from the language map, as the hreflang links in its head
        alternates: arrayOf(ref('Alternate')),
        meta: ref('Meta'),
      }),
      Alternate: object({
        lang: { type: 'string', enum: ['de', 'en'] },
        path: str,
        url: { type: 'string', description: 'absolute on the group host' },
      }, ['lang', 'path', 'url'], { description: 'An hreflang alternate of a page (order 134): one language of a pair of twins from its brand\'s language map, the group\'s (/dbg-de, /dbg-en) or since order 138 Eurex\'s (/ex-de, /ex-en). A page without a twin has none.' }),
      Image: object({
        src: { type: 'string', description: 'absolute, on the brand host' }, alt: str, width: { type: ['integer', 'null'] }, height: { type: ['integer', 'null'] },
      }),
      Link: object({ href: { type: 'string', description: 'absolute http(s), or mailto: / tel:' }, label: str }),
      BlockEntry: object({
        title: strOrNull,
        text: { type: ['string', 'null'], description: 'plain text without the title and the call to action' },
        image: { anyOf: [ref('Image'), { type: 'null' }] },
        video: { type: ['string', 'null'], description: 'a video slide\'s .mp4' },
        link: { anyOf: [ref('Link'), { type: 'null' }], description: 'the title\'s link, else the call to action' },
        links: arrayOf(ref('Link')),
        options: { ...arrayOf(str), description: 'a stage slide\'s options (blue, white, left, right)' },
        level: { type: ['integer', 'null'], description: 'form links: the list level, 0 at the top' },
        current: { type: ['boolean', 'null'], description: 'form tabs: the current tab' },
        row: { type: ['integer', 'null'] },
        column: { type: ['integer', 'null'] },
      }),
      Structured: object({
        form: {
          type: 'string',
          enum: ['items', 'links', 'accordion', 'tabs', 'table', 'news-feed', 'video'],
          description: 'items: cards, teaser, teaser-grid, stage, lightbox-image (an entry per row), further-information (one), columns (one per cell; quote: one per row); links: breadcrumb, sub-navigation; accordion: one item; tabs; table; news-feed; video',
        },
        entries: arrayOf(ref('BlockEntry')),
        adopts: { type: 'integer', description: 'form accordion: how many of the following items of the section belong to the panel (default content and tables, up to the next accordion or any other block)' },
        panels: { type: 'boolean', description: 'form tabs: the next sections are the panels, one per tab; else each tab is a link to its page' },
        table: object({
          header: { type: ['array', 'null'], items: str, description: 'the first row when it is bold, else null; an empty first row is spacing and left out' },
          rows: arrayOf(arrayOf(str)),
        }),
        feed: object({
          source: strOrNull, limit: { type: ['integer', 'null'] }, tag: strOrNull, options: arrayOf(object({ name: str, value: str })),
        }),
        video: object({ src: strOrNull, poster: { anyOf: [ref('Image'), { type: 'null' }] }, title: strOrNull }),
      }, ['form']),
      ArchiveVersion: object({
        id: int, title: strOrNull, validFrom: str, capturedAt: str, sha: str, url: str,
      }),
      ArchiveVersions: object({ path: str, items: arrayOf(ref('ArchiveVersion')), meta: ref('Meta') }),
      ArchiveAt: object({
        path: str, at: str, version: ref('ArchiveVersion'), meta: ref('Meta'),
      }),
      Darksite: object({
        brands: mapOf(object({
          on: bool, source: strOrNull, message: strOrNull, since: str,
        }, ['on', 'source'])),
        copies: arrayOf(object({
          brand: str, lang: str, title: strOrNull, source: str, fetchedAt: str, bytes: int,
        })),
      }),
      Change: object({
        brand: { type: 'string', enum: ['dbg', 'eurex'] },
        action: { type: 'string', enum: ['publish', 'unpublish'] },
        path: str,
        url: str,
        lang: strOrNull,
        at: { type: 'string', format: 'date-time' },
        type: { type: 'string', enum: ['page', 'announcement', 'circular'], description: 'since order 167b: announcement for an IR notice the import plan 9600 copies from www (a detail under the ad-hoc, voting rights or other regulatory list, DE and EN); since order 203 circular for a Eurex circular the circulars plan copies (under the circulars lists, EN and DE); else page' },
      }),
      Changes: object({
        since: str,
        truncated: bool,
        truncatedBy: {
          type: 'array',
          items: { type: 'string', enum: ['since', 'limit', 'log'] },
          description: 'since order 175: why the answer is truncated ([] when complete): since (an older since was clamped to 7 days back), limit (more than 200 matched; ask with a later since or a filter), log (the admin log read stopped at its 10-page cap, so entries of the window may be missing)',
        },
        items: arrayOf(ref('Change')),
        meta: ref('Meta'),
      }),
      StatusCheck: object({
        id: str,
        name: str,
        up: { type: ['boolean', 'null'] },
        uptime24h: numOrNull,
        runs24h: int,
        p50Ms: { type: ['integer', 'null'] },
        p95Ms: { type: ['integer', 'null'] },
        lastRunAt: strOrNull,
        lastFailure: { anyOf: [object({ at: str, reason: str }), { type: 'null' }] },
        recentRuns: { type: 'array', items: { type: 'boolean' }, description: 'the last 6 runs, newest first (true = passed), since order 141; the status watch fails when two of them in a row failed' },
      }),
      Version: object({
        commit: strOrNull,
        shortCommit: strOrNull,
        commitUrl: strOrNull,
        runId: strOrNull,
        runUrl: strOrNull,
        deployedAt: strOrNull,
      }),
      VendorProduct: object({
        id: int, name: str, sort: { type: ['integer', 'null'] }, family: str, access: strOrNull, vendors: int,
      }),
      VendorMatch: { type: 'string', enum: ['exact', 'ambiguous', 'shared', 'none', 'unknown-product', 'empty'] },
      // order 198: where a vendor's name comes from
      VendorNameSource: { type: 'string', enum: ['master', 'public', 'none'] },
      VendorSources: object({
        names: object({ source: str, read: str }),
        files: arrayOf(object({
          plan: { type: ['integer', 'null'] }, table: str, file: strOrNull, at: str, rows: int,
        })),
      }),
      VendorSummary: object({
        id: int, name: strOrNull, nameSource: ref('VendorNameSource'), slug: str, match: ref('VendorMatch'), reason: strOrNull, street: strOrNull, city: strOrNull, country: strOrNull, url: strOrNull, phone: strOrNull, fax: strOrNull, source: strOrNull, contracts: arrayOf(int), products: arrayOf(int),
      }),
      Vendors: object({
        counts: object({
          vendors: int, named: int, fromMaster: int, fromPublic: int, products: int, pairs: int, contracts: int,
        }),
        products: arrayOf(ref('VendorProduct')),
        vendors: arrayOf(ref('VendorSummary')),
        sources: ref('VendorSources'),
        meta: ref('Meta'),
      }),
      Vendor: object({
        id: int,
        name: strOrNull,
        nameSource: ref('VendorNameSource'),
        slug: str,
        match: ref('VendorMatch'),
        reason: strOrNull,
        street: strOrNull,
        city: strOrNull,
        country: strOrNull,
        url: strOrNull,
        phone: strOrNull,
        fax: strOrNull,
        source: strOrNull,
        contracts: arrayOf(int),
        products: arrayOf(object({
          id: int, name: strOrNull, family: strOrNull, access: strOrNull,
        })),
        sources: ref('VendorSources'),
        meta: ref('Meta'),
      }),
      SuspensionRow: object({
        nr: { type: ['integer', 'null'] }, isin: str, name: str, segment: str, type: str, request: str,
      }),
      Suspensions: object({
        date: strOrNull,
        rows: arrayOf(ref('SuspensionRow')),
        notices: arrayOf(object({
          date: str, seq: int, file: str, path: strOrNull, url: strOrNull, rows: int,
        })),
        pdf: {
          oneOf: [{ type: 'null' }, object({
            url: str,
            date: strOrNull,
            read: str,
            // order 210: when the plan last looked at www for it, also without a change
            checked: str,
            size: int,
            source: strOrNull,
          }, ['url', 'date', 'read', 'size', 'source'])],
        },
        meta: ref('Meta'),
      }),
      ServiceStatus: object({
        lang: { type: 'string', enum: ['de', 'en'] },
        legend: arrayOf(object({ status: ref('ServiceState'), label: str })),
        tabs: arrayOf(ref('ServiceStatusTab')),
        meta: ref('Meta'),
      }),
      ServiceState: { type: 'string', enum: ['available', 'pending', 'stand-by'] },
      ServiceStatusTab: object({
        id: { type: 'string', enum: ['reports', 'systems', 'interfaces'] },
        name: str,
        rss: { type: 'string', description: 'www\'s own RSS feed of the tab (order 147)' },
        notes: arrayOf(str),
        sections: arrayOf(object({
          heading: strOrNull,
          groups: arrayOf(object({
            title: strOrNull,
            status: { anyOf: [ref('ServiceState'), { type: 'null' }] },
            message: strOrNull,
            columns: arrayOf(str),
            rows: arrayOf(object({ status: { anyOf: [ref('ServiceState'), { type: 'null' }] }, cells: arrayOf(str) })),
          })),
        })),
        error: { type: 'string', description: 'the tab\'s fragment did not answer' },
      }, ['id', 'name', 'rss', 'notes', 'sections']),
      Status: object({
        everyMinutes: int,
        windowHours: int,
        checkedAt: strOrNull,
        fresh: bool,
        checks: arrayOf(ref('StatusCheck')),
        darksite: mapOf(object({ on: { type: ['boolean', 'null'] }, since: str }, ['on'])),
        importPlans: {
          oneOf: [object({
            connectors: arrayOf(object({ name: str, ready: bool })),
            targets: arrayOf(str),
            minutes: arrayOf(object({
              at: str,
              plans: int,
              active: int,
              invalid: int,
              ran: int,
              due: int,
              waiting: int,
              ms: int,
              subrequests: int,
              longestDueMs: int,
            })),
            announcements: object({
              at: str,
              ok: bool,
              total: { type: ['integer', 'null'] },
              copied: int,
              exists: int,
              released: int,
              failed: int,
              left: { type: ['integer', 'null'] },
              limit: { type: ['integer', 'null'] },
              stopped: str,
              error: str,
              partial: arrayOf(object({
                list: str, read: int, www: { type: ['integer', 'null'] }, lastFull: { type: ['integer', 'null'] }, failed: int,
              })),
              sitemap: object({
                total: int, copied: int, exists: int, released: int, gone: int, failed: int, left: int, cap: { type: ['integer', 'null'] }, read: int,
              }),
              refresh: object({
                total: int,
                refreshed: int,
                failed: int,
                left: int,
                cap: { type: ['integer', 'null'] },
                waiting: object({ logPages: int, maxPages: int }),
              }),
            }, ['at', 'ok', 'copied', 'exists', 'failed']),
            circulars: object({
              at: str,
              ok: { type: 'boolean' },
              total: { type: ['integer', 'null'] },
              copied: int,
              exists: int,
              failed: int,
              left: { type: ['integer', 'null'] },
              limit: { type: ['integer', 'null'] },
              stopped: str,
              error: str,
              partial: arrayOf(object({ list: str, read: int, failed: int })),
              pdfs: object({
                total: int, copied: int, failed: int, left: int, large: int, bytes: int,
              }),
              // order 207: the in-text pictures the plan keeps
              pictures: object({
                total: int, copied: int, failed: int, left: int, large: int, bytes: int,
              }),
            }, ['at', 'ok', 'copied', 'exists', 'failed']),
            publishKeys: object({ 'dbg-com': { type: 'boolean' }, 'dbg-eurex': { type: 'boolean' } }),
          }), { type: 'null' }],
          description: 'since order 161: the Import Center\'s connectors (ready: built; xls and pdf-as-is until order 162 not), the plan targets, and the plan runner\'s last 10 minutes in counts only: rows of /import-plans read, active and invalid, plans run, due and waiting, time, subrequests and how long the longest due plan waited (ms); since order 167 announcements: the IR announcement plan\'s last run (list items in all, details copied, already a page of the site, handed back to editors (order 167b), failed, left, the pilot\'s limit per list, and stopped with www\'s answer when www refused, or error when a list page did not answer; neither names a URL or host), absent before its first run; since order 203 circulars: the Eurex circulars plan\'s last run (circulars of the two lists in the last 12 months and the ones a list no longer shows, copied, already a page of the site, failed, left, the pilot\'s limit; stopped or error without a URL), absent before its first run',
        },
        changesLog: {
          ...mapOf(object({
            readAt: str,
            windowFrom: str,
            entries: int,
            fullRead: {
              oneOf: [object({
                at: str, pages: int, entriesPerPage: arrayOf(int), oldest: strOrNull, newest: strOrNull, cut: bool,
              }), { type: 'null' }],
            },
          }, ['readAt', 'windowFrom', 'entries', 'fullRead'])),
          description: 'since order 175: per site (dbg-com, dbg-eurex) the cron\'s copy of the publish feed in counts and times only: when it was read, where its 24-hour window starts, how many feed entries it holds, and its last full admin log read (pages read, log entries per page, the oldest and newest log entry reached, cut: the 10-page cap stopped it, so the window may lack entries); empty before the copy exists',
        },
        meta: ref('Meta'),
      }),
      GraphqlError: object({
        message: str,
        locations: arrayOf(object({ line: int, column: int })),
        path: arrayOf({ type: ['string', 'integer'] }),
        extensions: { type: 'object', additionalProperties: true },
      }, ['message']),
      GraphqlResult: object({
        data: { type: ['object', 'null'], additionalProperties: true },
        errors: arrayOf(ref('GraphqlError')),
      }, ['data']),
      GraphqlErrors: object({ errors: arrayOf(ref('GraphqlError')) }),
    },
    responses: {
      NotModified: {
        description: 'Not modified: the If-None-Match header names the current ETag (no body)',
        headers: {
          ETag: { schema: str, description: 'weak ETag of the answer, e.g. W/"4m0mFQhJ3y8Ue1n5Xh2k1w"' },
          'Cache-Control': { schema: str, description: 'as for the 200 answer' },
        },
      },
      BadRequest: json(ref('Error'), { error: 'unknown-source', message: 'source must be one of eurex-circulars, …' }, 'Bad request'),
      NotFound: json(ref('Error'), { error: 'not-found', message: 'nothing at /dbg-de/x' }, 'Not found'),
      Upstream: json(ref('Error'), { error: 'upstream', message: 'upstream did not answer within 4000 ms: www.eurex.com' }, 'The upstream failed (the last good answer is served when there is one)'),
      Unavailable: json(ref('Error'), { error: 'unavailable', message: 'the dark site is not set up' }, 'Not set up'),
      TooMany: {
        description: 'Over the rate limit of this address and route group',
        headers: {
          'Retry-After': { schema: { type: 'integer' }, description: 'seconds (60)' },
          'x-rate-limit': { schema: str, description: 'group; cost=<units>; over' },
        },
        content: {
          'application/json': {
            schema: ref('Error'),
            example: { error: 'rate-limited', message: 'Too many graphql requests from your address: try again in 60 s' },
          },
        },
      },
    },
  },
};

export default OPENAPI;

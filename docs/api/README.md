# Data APIs of the showcase (`/api/*`)

The front door Worker (`tools/workers/dbg-edge`) answers `/api/*` on every brand host
(`deutsche-boerse.goeslive.today`, `eurex.goeslive.today`). Blocks never build the URL themselves:
they call `fetchApi('/api/...')` from `scripts/api.js`. On a brand host that is a same-origin request;
on `*.aem.page`, `*.aem.live` and `localhost` it goes to the brand host of the site
(`dbg-eurex` -> eurex.goeslive.today, everything else -> deutsche-boerse.goeslive.today), which
answers `/api/*` with `Access-Control-Allow-Origin: *`. So previews and local development show
the same data. The files in `test/fixtures/api/` are real answers, saved for unit tests and for
reading the shapes; blocks do not load them.

Every answer is JSON with a `meta` object:

```json
{ "meta": { "source": "Eurex (www.eurex.com)", "asOf": "2026-11-30T17:03:00Z", "delayMinutes": 15, "mock": false, "tookMs": 42 } }
```

- `source`: what to show in the block's source line ("Source: …").
- `asOf`: time of the data (ISO 8601, UTC). Show it in the visitor's local time; the source line
  (`sourceLine` in `scripts/api.js`) writes it as "Stand 30.11.26, 16:30" on German pages and in
  UK style, "as of 30 Nov 2026, 16:30", on English pages.
- `delayMinutes`: 0 for real time, 15 for delayed quotes, `null` when not a quote.
- `mock`: `true` when the values are simulated. The block must then say so on screen
  ("Simulated data for the demo"). Never hide this.
- `tookMs`: server time for the answer; search blocks show it ("1,234 results in 87 ms").

Errors: HTTP 4xx/5xx with `{ "error": "<code>", "message": "<text>" }`. Blocks show a short
inline message and keep the rest of the page working. `503 busy` with a `retry-after` header (seconds)
means the instrument database is briefly overloaded: retry once after that time.

Caching: the Worker caches upstream data (quotes and pages 60 s, settlement statistics and news lists
10 min); the browser cache time is set per answer (`cache-control`). Two answers are also kept
whole per Cloudflare location: instrument searches (60 s, see Search) and the news lists (served
while refreshed, see News).
Blocks that refresh poll at the interval given per endpoint, and only while the tab is visible.

## Language (`lang`) per route

Since order 151 in one place. Where a route has `lang`, it takes `de` or `en` only; any other
value (`DE`, `de-DE`, `fr`) is `400 bad-request` "lang must be de or en". GraphQL takes the enum
`Lang` (`DE`, `EN`) for the same fields.

| Route | `lang` | Without it |
|---|---|---|
| `GET /api/news` | the German or English list of each source: press releases, the three IR lists. `eurex-circulars` with `de`: www's German circulars list, with German titles and links to the German pages (since order 147). `eurex-news`: English with both values (www's German news list has English titles) | `en` |
| `GET /api/news.rss` | as `/api/news` for the items, and the channel's language, source names and link | `en` |
| `GET /api/search` | the language view of the site search: pages in that language first, a page whose twin is in it left out. Eurex (order 138): a German `/ex-de` page never appears with `en`; an English Eurex page appears with `de` unless its German twin is indexed | no language view, pages of both languages |
| `GET /api/service-status` | www's German or English Service Status (tab names, legend, messages) | `en` |
| `GET /api/changes`, `GET /api/changes.atom` | only pages of that language folder | both languages |
| `GET /api/content/{path}` | no `lang` parameter: the path's folder decides, and the answer has `lang` (`/dbg-de` and `/ex-de` de, `/dbg-en` and `/ex-en` en) and `alternates` (the twin in the other language) | – |
| `GET /api/search-index.json` | no `lang` parameter; every row has `lang` from its folder | – |
| GraphQL | `news(lang:)` (`EN` without it), `pages(lang:)`, `search(lang:)`; `page(path:)` has `lang` and `alternates` as `/api/content` | as the routes |

The other routes (market data, instruments, status, version, SBOM, docs, archive, dark site) have
no language: their answers are the same on German and English pages.

## Conditional requests (ETag, 304)

Since order 122 every 200 JSON, Atom and RSS answer of a GET or HEAD has a weak `ETag`, and a
request whose `If-None-Match` names it gets `304 Not Modified` without a body, with the same
`ETag`, `Cache-Control` and CORS headers. The ETag is a SHA-256 of the body without the time it
was read (`meta.asOf`, `meta.tookMs`, the changes feed's `since`, which is "24 hours ago" without the
parameter, an RSS `<lastBuildDate>`, an Atom feed's own `<updated>`), so
the same data read a minute later keeps its ETag, while a different `limit`, a stale or a partial
answer gets its own. It is computed last, on the answer as it goes out, so it works the same for
computed answers and those from the news cache, the search cache and the last good answer. Not for
errors, POST (GraphQL POST answers are `no-store`) or text (`/api/graphql/schema`). CORS exposes
`ETag`, `x-rate-limit`, `x-news-cache` and `Retry-After` (`Access-Control-Expose-Headers`) and the
preflight allows `If-None-Match`. A browser revalidates by itself once `max-age` is over; a script
can send the header:

```sh
curl -sI https://deutsche-boerse.goeslive.today/api/changes            # ETag: W/"…"
curl -sI -H 'If-None-Match: W/"…"' https://deutsche-boerse.goeslive.today/api/changes   # 304
```

A 304 still counts against the rate limit (it is a request). On the way, an answer from the news
cache had told browsers `max-age=2100` (the time the cache keeps the entry, not the route's); it
keeps the route's own `Cache-Control` (300 for the public lists) since then. Code:
`tools/workers/dbg-edge/src/api/conditional.js`, tests `test/dbg-edge-etag.test.mjs`.

## Nightly API smoke test

Since order 125 the workflow "Nightly content health" (`.github/workflows/nightly-health.yaml`,
02:30 CET, and by hand) has a second job, `api-smoke` (`tools/health/api-smoke.mjs`): it reads the
live `/api/openapi.json`, calls every GET example address it documents (the same the API page
`/dbg-en/demo/api` links: the operation's `x-example`, else its required parameters) and then the
GraphQL examples of that page, one request at a time and 1.5 s apart, and fails the run when one
answers other than 200 or its body is not as documented: JSON against the operation's response
schema (the description's JSON Schema subset), RSS 2.0 with a channel, Atom with an id, an HTML
page with a heading, a text that is not empty; GraphQL with data, no errors and no root field
`null`. The table goes to the job summary, the report is the artifact `api-smoke-report`. It adds no
request that forces a fresh www read: the news examples are the documented addresses as they
are, answered from the Worker's news cache and the 10-minute upstream cache. About 25 requests a
night.

## Public copies of this documentation and the types

Since order 124 the Worker serves read-only copies, so nobody needs repository access to read them:

| Address | What |
|---|---|
| [/api/docs](https://deutsche-boerse.goeslive.today/api/docs) | this file as an HTML page (rendered at build time with marked 18.4.0; no scripts) |
| [/api/docs.md](https://deutsche-boerse.goeslive.today/api/docs.md) | this file as Markdown (`text/markdown`) |
| [/api/types/api.d.ts](https://deutsche-boerse.goeslive.today/api/types/api.d.ts), [/api/types/graphql.d.ts](https://deutsche-boerse.goeslive.today/api/types/graphql.d.ts) | the TypeScript types (`text/plain`) |
| [/api/examples/nextjs](https://deutsche-boerse.goeslive.today/api/examples/nextjs) | since order 125: the headless example's source, an index page and 17 files as text (data layer, pages, build, `wrangler.toml`, the deploy workflow, its tests) |
| [/api/examples/node](https://deutsche-boerse.goeslive.today/api/examples/node) | since order 136: the plain Node.js example's source (examples/node-digest: a Node.js 24 script without dependencies that reads press releases, an IR list and an instrument search with an ETag cache and writes a CSV and a static HTML digest), an index page and 10 files as text |
| [/api/sbom](https://deutsche-boerse.goeslive.today/api/sbom), `/api/sbom/{site,dbg-edge,nextjs-headless}.json` | since order 132: the SBOMs (CycloneDX 1.6 JSON, `application/vnd.cyclonedx+json`) and an index page; see [SBOM and dependency audit](#sbom-and-dependency-audit) |

They come from `tools/workers/dbg-edge/src/api/docs-bundle.js`, which `npm run docs` builds from this
file, `examples/types/` and the example's files (the list: `EXAMPLE_FILES` in
`tools/workers/dbg-edge/scripts/docs-source.mjs`) (`npm run types` runs it too); its header names the sources' SHA-256,
and `npm test` fails when the bundle is older than them, so every deploy serves the current text.
Same headers as the other answers (`Cache-Control: public, max-age=300`, CORS, noindex), a weak ETag
and 304. Links to other files of the repository go to GitHub (access needed). The bundle (260 KB of
strings) is loaded only when one of these addresses is asked for.

## TypeScript types

Since order 121, `examples/types/` has TypeScript types for frontend teams: `api.d.ts` from the
OpenAPI description, `graphql.d.ts` from the GraphQL schema, generated with pinned generators
(`npm run types`) and checked for drift by `npm test` and the workflow "API types (drift
check)". See [examples/types/README.md](../../examples/types/README.md).

## SBOM and dependency audit

Since order 132 there is supply-chain evidence for everything the showcase ships, public in the
same read-only way as the documentation and the types. It covers three package folders:

| Name | Folder | What it is | Production components (2 Dec 2026) |
|---|---|---|---|
| `site` | `.` | the site code Edge Delivery serves (blocks, scripts, styles) | 0: no production dependencies; `package.json` has only lint and test tooling |
| `dbg-edge` | `tools/workers/dbg-edge` | this Worker | 1: graphql 17.1.0 (MIT) |
| `nextjs-headless` | `examples/nextjs-headless` | the headless example (only its static export is deployed) | 54: next, react, react-dom and what they bring in |

- **SBOM.** CycloneDX 1.6 JSON, production dependencies only (`--omit dev`), made from each
  folder's `package-lock.json` by the pinned `@cyclonedx/cyclonedx-npm` 7.0.1 (`tools/sbom`).
  `npm run sbom` writes `tools/sbom/{name}.cdx.json` and the Worker's bundle; the files are
  reproducible (no timestamp, no serial number). Each records in `metadata.properties`
  (`dbg:source-sha256`) the hash of what it was made from: package.json's production fields and the
  lockfile's non-dev entries. `npm test` fails when a lockfile's production part changes without
  `npm run sbom` (a dev-only update does not need it). The workflow "SBOM (drift check)"
  (`.github/workflows/sbom.yaml`) regenerates them and fails when they differ.
- **Served** at [/api/sbom](https://deutsche-boerse.goeslive.today/api/sbom): an index page without
  scripts that lists every component with its version, licence and scope, the licence summary and
  the three files. The files are at `/api/sbom/site.json`, `/api/sbom/dbg-edge.json` and
  `/api/sbom/nextjs-headless.json`, byte for byte as committed. Only these names are served (404
  otherwise). Headers are as for the other copies: `Cache-Control: public, max-age=300`, CORS and
  noindex, with a weak ETag and 304.
- **Licences** (2 Dec 2026, 55 components): MIT 20, Apache-2.0 16, LGPL-3.0-or-later 10,
  Apache-2.0 AND LGPL-3.0-or-later 3, ISC 2, 0BSD 1, BSD-3-Clause 1,
  Apache-2.0 AND LGPL-3.0-or-later AND MIT 1, CC-BY-4.0 1. Nothing has a strong copyleft licence
  (GPL, AGPL), and no component lacks a licence. The page flags two cases:
  - The 14 `@img/sharp-*` packages (LGPL-3.0-or-later, weak copyleft): the prebuilt libvips
    binaries of sharp, which Next.js would load to optimise images on a Next server. They are
    optional platform packages that come in via next, and npm installs only the one for the build
    machine. None of them is in the static export (`output: 'export'`, `images: { unoptimized: true }`),
    so dbg-nextjs serves none of their code.
  - caniuse-lite (CC-BY-4.0, a data licence: attribution, not copyleft): the browser support data
    Next.js reads at build time.

  A new copyleft, unknown or other licence fails `npm test` until `NOTES` in
  `tools/sbom/sbom-core.mjs` says what the package is for.
- **Audit.** The Build workflow runs `npm audit --omit=dev --audit-level=high` for the three
  folders and fails on a high or critical advisory. On 2 Dec 2026 all three had 0
  vulnerabilities at every severity, so nothing needed an update.

## OpenAPI description

Since order 99 the public read API is described in OpenAPI 3.1:
https://deutsche-boerse.goeslive.today/api/openapi.json (the same on eurex.goeslive.today;
source `tools/workers/dbg-edge/src/api/openapi.js`). It has every route below with its parameters,
the answer schemas, an example per answer, the error shape and the 429 of the rate limits; the
import, approval and dark-site switch routes are left out (they need the import token or a sign-in).
To read it in a viewer: open https://editor.swagger.io, choose File → Import URL and paste the
address (or paste the JSON). "Try it out" works against both hosts (CORS is open); the page path of
`/api/content/{path}` may be sent with its slashes encoded as `%2F`. Cached 300 s, counted in the
`other` rate-limit group. `test/dbg-edge-openapi.test.mjs` keeps it in step with the Worker: every
public route of the router is described and nothing else, every described route reaches a
handler, and every example and the real answers (the saved live answers in `test/fixtures/api/`,
the Worker's own answers with mocked upstreams) match its schemas, which allow no other fields.
The instrument detail is the search with an ISIN or WKN as `q`; there is no separate route.

## Market data

### `GET /api/market/index/{isin}`
Index snapshot. `DE0008469008` = DAX. Poll every 30 s.
Example: `test/fixtures/api/index-DE0008469008.json`

```json
{ "isin": "DE0008469008", "name": "DAX", "last": 25373.68, "change": -67.56, "changePercent": -0.27,
  "dayHigh": 25619.03, "dayLow": 25359.51, "prevClose": 25441.24, "currency": "PTS", "time": "2026-11-30T16:50:00Z",
  "meta": { ... } }
```

### `GET /api/market/index/{isin}/constituents?sort=turnover|change|name&order=desc|asc`
Index table. Poll every 60 s. Example: `test/fixtures/api/index-DE0008469008-constituents.json`

```json
{ "isin": "DE0008469008", "items": [
  { "isin": "DE0007164600", "wkn": "716460", "name": "SAP SE", "last": 191.98, "change": -3.66, "changePercent": -1.87,
    "volume": 7734004, "turnover": 1488418641.08, "time": "2026-11-30T16:52:00Z" } ], "meta": { ... } }
```

### `GET /api/market/index/{isin}/intraday?resolution=5`
Intraday series for a chart (minutes per point: 1, 5 or 15). Poll every 60 s.
Example: `test/fixtures/api/index-DE0008469008-intraday.json`

```json
{ "isin": "DE0008469008", "resolution": 5, "points": [ { "t": "2026-11-30T08:00:00Z", "v": 25607.65 } ],
  "prevClose": 25441.24, "meta": { ... } }
```

### `GET /api/market/eurex/futures/{product}`
Eurex futures quotes per expiry, 15 minutes delayed. `{product}`: a product code of the products
sheet (case does not matter), e.g. `FDAX`, `FESX`, `FGBL` (Euro-Bund, prices with two decimals). Poll every 60 s.

The products are a DA sheet on dbg-eurex, `/data/eurex-products` (published as
`/data/eurex-products.json`; Worker env `EUREX_PRODUCTS_SHEET`), one row per product:

| column | content |
|---|---|
| `code` | the Eurex product code, 3 to 6 letters and digits (`FBEU`) |
| `id` | the www product id, digits (the `data-product` of the product page) |
| `name`, `underlying` | plain text, up to 120 characters (`underlying` defaults to `name`) |
| `currency` | three letters, default `EUR` |
| `decimals` | 0 to 4, default 1: how prices and `change` are rounded |
| `fragment` | the www path of the order book fragment, under `/ex-en/` (the product page's `…/{id}!fullOrderBook` without `!fullOrderBook`) |
| `page` | the www path of the product page, under `/ex-en/` (the answer's `url`) |

Adding a product is a row (publish the sheet; the Worker reads it at most every 5 minutes), no
code. The sheet is checked like any outside input: a row with a bad value is left out, the first
row of a code wins, at most 200 rows count, and `fragment` and `page` must be plain paths under
`/ex-en/` (no `..`, encoding, query or other host); every request still goes through the Worker's
outbound allowlist to `www.eurex.com`. While the sheet cannot be read, the last list read stays;
when it was never read (or holds no valid row), the three products in `src/api/eurex.js` (FDAX,
FESX, FGBL) answer. A code the list does not hold answers 404 `unknown-product`, naming the known
codes, without a request to www. Each answer of a product costs its own two www requests (order
book, cached 60 s; statistics, cached 10 minutes), never one for another product.
Example: `test/fixtures/api/eurex-futures-FDAX.json`

```json
{ "product": "FDAX", "name": "DAX Futures", "currency": "EUR", "underlying": "DAX", "url": "https://www.eurex.com/...",
  "expiries": [ { "expiry": "2026-12", "bid": 25390, "bidSize": 3, "ask": 25392, "askSize": 5, "last": 25391,
    "change": -61, "changePercent": -0.24, "volume": 41234, "openInterest": 98765, "settlement": 25452 } ],
  "meta": { ... } }
```
The quote time of all expiries is `meta.asOf` (Eurex publishes one time per order book page).
An order book without a price row counts as a failed answer: one retry past the cache, then the
last good quotes (`meta.stale`), else 502.

## Search

### `GET /api/instruments/search`
Structured instrument search (shares, ETFs, ETPs, Eurex products, certificates and warrants).

Query: `q` (ISIN, WKN or words of the name), `type`, `issuer`, `underlying`, `currency`, `venue`
(each may repeat for OR inside one facet), `maturityFrom`, `maturityTo` (YYYY-MM-DD),
`sort` (`relevance`, `name`, `maturity`), `limit` (default 20, max 100), `offset`,
`scope` (`eurex`: Eurex products only; `all`, the default: everything).

```json
{ "total": 1834211, "estimated": false, "offset": 0, "limit": 20,
  "items": [ { "isin": "DE000HC0AB12", "wkn": "HC0AB1", "name": "Turbo Long DAX 24000", "type": "Knock-out", "issuer": "HSBC",
    "underlying": "DAX", "maturity": "2027-06-18", "strike": 24000, "currency": "EUR", "venue": "Frankfurt", "testData": true } ],
  "facets": { "type": { "Knock-out": 812345 }, "issuer": { "HSBC": 120345 }, "underlying": { "DAX": 171211 },
    "currency": { "EUR": 1700000 }, "venue": { "Xetra": 5565 }, "maturityYear": { "2027": 400000 } },
  "meta": { ... } }
```

Word searches match name, ISIN, WKN and symbol by prefix (single letters exactly). The hit count
of the words is exact. When a word search has more test-data hits than its sample (a quarter of
the hits, between 2,000 and 10,000), the facet counts, and `total` when filters are set too, are
estimated from the first test-data hits in id order (the rows were generated in random order);
real instruments among the hits always count exactly. Such answers carry `"estimated": true`
(show "ca."); the items stay exact. Sorting by `name` or `maturity` needs at most 250,000 hits,
otherwise the answer is 400 `too-broad`. A sort reads and sorts every hit, because there is no index
on name or maturity (EXPLAIN QUERY PLAN: `USE TEMP B-TREE FOR ORDER BY`). Since order 139 a sorted
search with words sends the counts and the page in one D1 batch, as an unsorted one does: the
250,000-hit guard is a constant condition of the page query (the full-text count), which SQLite
checks once before reading anything. A sort by filters only still counts first. The one-minute
cron also runs the name-sorted first page of each warm word with at most 50,000 hits (`siemens`,
`allianz`, `sap`, `bitcoin` and the like; broader words read nothing), so the rows a sort reads stay
in D1's memory. Without that, the first sorted `siemens` of the day took 2.5 s of D1 time; in memory
it takes about 106 ms.

Word and filter searches are cached for 60 s per Cloudflare location (`x-search-cache: hit`,
`miss`, `shared` or `bypass`; `Server-Timing: cache;desc=…`): the key is the normalized search
(the full-text terms of the words, the filters in a fixed order, sort, limit, offset, scope) plus
a data version; identical searches arriving together share one D1 batch. ISIN and WKN searches
and answers other than 200 are never cached. An instrument import or the plan run gives the data
a new version, so word searches skip what was cached before it (at once in the location that ran
the import; elsewhere a cached answer is at most 60 s old). Load test:
`node tools/instruments/load-search.mjs --client after`.

Each search answer has a `Server-Timing` header: `batch` (the one D1 round trip as the Worker
sees it), `items-db` and `stats-db` (D1's own time for the item list and for the counts; the
rest of `batch` is connection and queueing) and `total` (the whole answer). Benchmark with fresh
words, spaced: `node tools/instruments/bench-search.mjs word "two words" …`.

Rows with `"testData": true` are test data: about 1.99 million certificates and warrants invented
for the demo (made-up issuers, ISINs starting `QZ`) so the search runs at a realistic volume. The
block marks them "Testdaten" on German pages and "test data" on English pages, with a note under
the results; `meta.mock` is true when an answer has such rows. All other rows (`"testData": false`)
are real public reference data (Xetra tradable instruments, Eurex products). (The D1 column that
marks the test rows is still called `synthetic`; the answer never uses that word, because for
financial instruments "synthetic" names a product type.) The URL of a search page carries the
filters (`?q=…&type=…`) so a filtered view can be shared. Example: `test/fixtures/api/instruments-search.json`

### `GET /api/search?q=…[&brand=dbg|eurex|both&lang=de|en&limit=10&offset=0&type=…&date=…&sort=…]`
Since order 128: full-text search over the published pages of both brands, ranked by the site
search block's own code (`blocks/site-search/search.js`, imported by the Worker, so the site and
the API cannot rank differently): every word must match, as a whole word, a word prefix or (from
three letters) inside a word; title before description before path; accents fold, `ae`/`oe`/`ue`
match ä/ö/ü. With `lang` the block's language view applies: pages in that language first, a page
whose twin (the brand's `/language-map.json`) is in it left out; for Eurex, since order 138, a
German page never in an English search and an English page in a German one unless its German twin
is indexed (see "Language alternates").

**German forms (since order 153, `lang=de` only; English unchanged).** What order 153 searched: each
page's title, description and path from the query indexes (the page text since order 154, below),
and every match is counted (no cap). A German query word also matches as its stem with an inflection: one ending of
`-en`, `-er`, `-es`, `-e` or `-s` off, at least 4 letters left, then any of `-e`, `-en`, `-n`,
`-er`, `-ern`, `-es`, `-s`, `-ens`, `-em`. So "Hauptversammlungen" finds "Hauptversammlung" and
"Anleihe" finds "Anleihen", scored a little below the word itself (an exact title word first). A
word that no page has, and that is 8 letters or longer, is split into words the pages have, the
longest first part first (a linking `s` allowed). The last part must match, because it names the
thing: a Terminkontrakt is a Kontrakt. A first part only adds to the score, and a last part under
4 letters is not searched alone, so "Kapitalmarkttag" finds the Kapitalmarkt pages. The other
direction needs nothing new: "Kapitalmarkt" finds "Kapitalmarkttag" as a word prefix, and "Börse"
finds "Wertpapierbörse" inside the word. The site search block passes its page language, so the
block and the API still rank alike. Tests: `test/site-search-german.test.mjs`.

**Page text (since order 154).** Without any admin call: the Worker keeps the visible text of every
page in both query indexes in D1 `IMPORTS` and searches it with FTS5, as the instrument search does.

- **What is kept:** headings, paragraphs, list items and block cells from the page's published
  `.plain.html` on aem.live (never www), one line each, at most 20,000 characters. Left out:
  - the navigation blocks (breadcrumb, sub-navigation);
  - the blocks whose rows are settings (product codes, ISINs, sources: every block that reads its
    rows with `readRows` or `readBlockConfig`; the test checks the list against `blocks/`);
  - fragments, metadata and images.
- **Tables:** `page_text` (path, brand, lang, title, body as read, the index's `lastModified` and
  the read time) and `page_text_fts` (FTS5: path, the body folded as the search folds a query;
  `unicode61` without diacritics).
- **Kept current by the cron, every minute:** it compares the merged query index with the rows and
  with the change feed's D1 copy (order 142). Pages published again after they were read come
  first, then pages whose `lastModified` is newer, then pages not read yet. That last group is the
  backfill: resumable, since a run that stops leaves the rest for the next. A page that left the
  index, or was unpublished after it was read, is dropped. A brand whose index did not answer keeps
  its rows.
- **Limits per run:** at most 20 pages, one at a time, at least 500 ms apart (2 a second). That is
  at most 26 subrequests (2 indexes, the rows, the change copy, 20 pages, one write batch) and
  about 1 ms of CPU per page (measured on 12 pages: mean 1.0 ms, at most 2.9 ms). The about 694
  pages take about 35 runs, so about 35 minutes for the first fill. A page that answers 404 is kept
  as an empty row until the index says it changed.
- **In the search:** each Worker isolate keeps all texts in memory, about 1.5 MB. It reads them from
  the Cloudflare location's cached copy, or else from `page_text` in the background, and reads
  them again after 5 minutes while the old copy answers. So a search makes no D1 round trip. A
  first version without that copy made one per search: 233-407 ms in the Worker. Until an
  isolate has its copy, the FTS5 table answers instead, with one query per word in one D1 batch.
  Both find the same pages (`corpusHits` against FTS5 in the tests): each spelling and German stem
  as a word prefix (`"dividend"*`), a compound by its last part. A text change reaches the search
  within the 5 minutes of the copy plus the cron's minute. A word
  found only in the page text scores 1 (`BODY_SCORE`), below every title and description match
  (1.5 or more). Every word must still match in some field. The text is matched as words and word
  prefixes only, not inside a word, so "Börse" in the text does not find "Wertpapierbörse".
- **Snippets:** a result found that way carries `snippet: { text, marks }`: about 160 characters
  of the text around the first hit, … where cut, and `[start, end)` of each matched word. Other
  results have `snippet: null`. The site search block shows the text under the description with
  the words marked.
- **Without D1, or before the first run:** the search is the order-153 one (`index.bodyPages` 0).

Code: `src/page-text.js`; tests: `test/page-text.test.mjs`.

| Parameter | |
|---|---|
| `q` (required) | the words: 2 to 100 characters with at least 2 letters or digits, at most 8 words, no control or invisible characters |
| `brand` | `dbg`, `eurex` or `both` (the default) |
| `lang` | `de` or `en` (the page language of the site search); without it no language view; another value 400 |
| `limit`, `offset` | 1 to 50 (10) and 0 to 500 |
| `type`, `date`, `sort` | the block's filters: `page`, `news`, `press release`, `circular`, `announcement` (repeatable; since order 167 an IR notice: ad-hoc, voting rights, other regulatory, derived from the path, by relevance after every editorial page); `7d`, `30d`, `1y`; `relevance` or `date` |

Answer: `{ q, total, offset, limit, items, facets, index, meta }`; each item `path`, `url` (on the
brand host), `title`, `description`, `brand`, `lang`, `image` (absolute), `type`, `date` (ISO),
`other` (a page in the other language without a twin, ranked after), `snippet` (since order 154:
`{ text, marks }` for a result found in the page text, else null); `facets` the brand and type
counts as the block shows them; `index` the time the query indexes were read, their page count and
`bodyPages`, the pages read into the full-text table (also those without text; equal to the page
count once the backfill is through).
Anything else answers 400 `{ "error": "bad-request", "message": "…" }`. It reads the same query
indexes as `/api/search-index.json` through the Worker's fetch cache (30 s) and the language map (5
min); no request to www. Rate-limit group `search` (600 a minute); ETag and 304 (the index time is
left out of the hash). GraphQL: `search(q, brand, lang, limit, offset)` with the same items, cost 1
plus the limit. Tests: `test/api-search.test.mjs` (the same results as the block for 20 queries of
both brands, German and English; the set in `test/fixtures/search-queries.mjs`).

The site search block uses it since order 128 for every query of 2 letters or more. Since
order 158 it asks for one shown page at a time, 20 results (`limit=20`), and asks for the next 20
when the visitor clicks "More results". At offset 500, the API's last, it asks for 50, so a
visitor still reaches result 550 as with 50 at once. The order and the total are the same
(tests: `test/site-search-paging.test.mjs`). Measured on
a phone profile (Slow 4G: 150 ms, 1.6 Mbit/s; CPU 4x slower; cache off; median of 3), landing on the
search page with a query: German 1,642 ms to the first result instead of 2,184 ms, English 1,721
instead of 2,182; 1.2 / 0.8 KB instead of 42 KB (the 38 KB index and the 3.9 KB language map). While
typing, each pause asks the API (about 170 ms on that profile, 1-2 KB) where the index answered in
3-6 ms; typing "hauptversammlung" letter by letter is 15 requests and 20 KB, still half of the
index. The index still answers browsing without a query, a single letter, and an API failure.

### `GET /api/search-index.json?brand=dbg|eurex`
All published pages of both brands for full-text search, merged from each site's `query-index.json`:

```json
{ "items": [ { "brand": "dbg", "path": "/dbg-de/investor-relations", "url": "https://deutsche-boerse.goeslive.today/dbg-de/investor-relations",
  "title": "…", "description": "…", "image": "…", "lastModified": 1796050000, "lang": "de", "type": "page" } ], "meta": { ... } }
```
Example: `test/fixtures/api/search-index-dbg-live.json`

## News

### `GET /api/news?source=eurex-circulars|eurex-news|dbg-press|dbg-ad-hoc|dbg-voting-rights|dbg-regulatory|feeds|all&limit=10&lang=de|en[&tag=]`
Latest items from public lists (Eurex circulars, Eurex news from
www.eurex.com/ex-en/find/news-center/news, Deutsche Börse press releases; `lang` picks the German
or English press list).

**German Eurex circulars (since order 147).** Since order 147 `lang=de` also picks the German Eurex
circulars, www.eurex.com/ex-de/ressourcen/rundschreiben. They have German titles, the same numbers
as the English ones (083/2026 …), German dates ("01. Dez. 2026") and German detail pages. That is
what German Eurex pages show, and `source=all&lang=de` includes them too. The caching and limits
are the same as for English. Without `lang` the lists are English; since order 151 a `lang` other
than `de` or `en` is 400 (until then it was answered in English).

The Eurex news stay the English list in both languages. www's German news list
(`/ex-de/ressourcen/news`) shows English titles as well, and a different selection. Since order 59 also the EQS-fed IR lists of www.deutsche-boerse.com, in
the press releases' markup, `lang` again picking the German or English page:

| source | German page (`/dbg-de/investor-relations/mitteilungen-und-services/…`) | English page (`/dbg-en/investor-relations/announcements-and-services/…`) |
|---|---|---|
| `dbg-ad-hoc` | `ad-hoc-meldungen` | `ad-hoc-announcements` |
| `dbg-voting-rights` | `stimmrechtsmitteilungen` | `notifications-of-major-holdings` |
| `dbg-regulatory` | `sonstige-regulatorische-meldungen` | `other-regulatory-announcements` |

Since order 108 a news answer says whether it has everything: `total` is how many entries the
sources have (the count www states on each list page, "3,527 results"; the sum for `all`; `null`
when a source states none, as the feed imports, or a `tag` filters), `more` is `true` when entries
exist beyond this answer: cut off by the `limit`, by www's first page (10 for the press, circulars
and Eurex news lists), or by the IR lists' 3-year cap. So `limit=20` with 10 items and
`"more": true` is "cut off", with `"more": false` it is "that is all". `meta.partial` (below) says a
list was read only in part. The fields are new; nothing was removed or renamed.

Since order 124 the items of the three IR lists also carry `topic` and `teaser`, as www's cards show
them: `topic` is the topic chip ("Regulatory announcement" on the voting rights and other regulatory
announcements, "Ad-hoc announcement" / "Ad-hoc-Meldung"), read from the card's categories line or
else its first tag chip; `teaser` is the text under the title (the issuer, the kind of release), as
plain text with the white space collapsed, up to about 290 characters (www shortens it; the English
voting-rights list shows the German teaser of the EQS release, as www does). Both are `null` when
www shows none; the other sources have neither field. Same caching, paging and limits.

Since order 111 each item also has `showcaseUrl`: the showcase's own copy of the item on the brand
host, where it has one (a press release imported into dbg-com, a Eurex circular imported into
dbg-eurex), else `null`; `url` stays the www link. The item's www path is turned into the path
the import gives it (`tools/importer/lib/paths.js`: each segment lower case, other characters as
`-`, no `.html`: `…/press-releases/Deutsche-B-rse-Group-…-5742594` becomes
`…/press-releases/deutsche-b-rse-group-…-5742594`) and looked up in the query index of that
brand. Since order 203d the links are joined each time an answer is served, also from the news
cache or its D1 copy, so a copy published after www's list was read links at once; the answer
keeps its `meta.asOf` (when www was read). The lookup is the two query indexes (cached 30 s at
Cloudflare) plus the import plans' record of the pages they copied and published (one D1 query,
so a copy links before the index lists it), made at most once a minute per Worker instance; no www
read. If a brand's query index does not answer, its items keep the links they had (a plan's copy
still links); if nothing answers, the news still answers with the links as stored. A feed import (`source: feeds`) is a showcase page itself: its `showcaseUrl` is
its `url`. The RSS feed keeps the www links (since order 203 a circular with our copy links it,
see `link` below). Since order 167 the IR lists' items get
`showcaseUrl` as plan 9600 copies their details (docs/feeds.md): an item whose page is live and
indexed links to the showcase, one not copied yet keeps `null` (the block links it to www).
Since order 203 each item also has `link`, where our lists link it: for a Eurex circular our copy
where there is one (`showcaseUrl`, as the circulars plan publishes them on dbg-eurex), else `url`;
for every other source `url`. The list block and the RSS `<link>` use it; the RSS `guid` stays
`url`.

Each www list page shows its 10 newest entries. Since order 105 the Worker reads further pages of
these three lists: after the first page (which names the list's search action) pages of 50 from
www's list search (`…!search?query=&hitsPerPage=50&pageNum=N`; 100 falls back to 10), one at a
time with the usual timeouts and the 10-minute upstream cache, until a page is short, an item is
older than 3 years, 300 items are read, 6 pages are read or 6 s are used up; never fewer than the
first page's 10 newest, whatever their age. So `limit` goes up to 300 for these three sources (50
for all others) and the answer keeps its shape.

**Whole lists (since order 158).** A list whose total www names and that fits those bounds (300
items, 6 pages of 50) is read whole, as www shows it, whatever the age of its entries. The
3-year cut applies only to a longer list, or one whose total www does not name. The press lists
keep their 12 months (order 114). Before this the 3-year cut held the ad-hoc lists at the first
page's 10, as their tenth entry is from April 2023. Counted on 2 Dec 2026 (www, read one page at a
time 2.6 s apart; `/api/news` and our live page before → after):

| List | www | before | after |
|---|---|---|---|
| Ad-hoc DE / EN | 43 / 40 (since 2003) | 10 / 10 | 43 / 40 |
| Voting rights DE / EN | 285 / 285 (since 2014) | 109 / 109 | 285 / 285 |
| Other regulatory DE / EN | 156 / 190 (since 2011 / 2007) | 92 / 93 | 156 / 190 |
| Media releases DE / EN | 3,572 / 3,528 | 91 / 90 | 91 / 90 (12 months) |

Requests to www per refresh of one list and language, with 50 a page after the list page: ad-hoc
2, voting rights 7, other regulatory 5, at most once every 5 minutes per Cloudflare location (the
news cache). A refresh while a visitor waits has 6 s and may end `partial` (live: German voting
rights 150 or 250 of 285 after 7.5-7.9 s). A partial answer on a miss starts the background read
with its 20 s at once, so the next visitor gets the whole list. When the paging
ends early (a failed page, the time budget) the answer has what was read and `meta.partial: true`;
the news cache keeps such an answer fresh for 1 minute instead of 5, so the next refresh completes
it. Since order 121 a refresh in the background (after a stale answer was sent) reads the
pages with a 20 s budget instead of 6 s, and a partial refresh with fewer items does not replace a
fuller entry of the same list (the entry stays until its 35 minutes are over; that location then
waits a minute before the next try). Before, a Cloudflare location that reached www slowly
answered the English voting-rights list with 10 of 285 (`meta.partial: true`, `more: true`)
for up to 35 minutes, while another location answered 100. Cost: one refresh of a list is 1 + up to 6 upstream requests (measured on 1 Dec 2026: the
ad-hoc lists 2 requests for 10 items, the voting rights 4 for 109, the other regulatory
announcements 3 for 92 (de) and 93 (en)), at most once per 5 minutes per list and
language and Cloudflare location (the news cache), and the paged URLs are themselves cached 10 min.
The status probe of each IR source still reads the first page only.

Since order 114 the **press lists** page the same way: `dbg-press` (de: `…/media-releases/2582!search`,
en: `…/press-releases/2584!search`), `eurex-circulars` (`/ex-en/find/circulars/1720!search`) and
`eurex-news` (`/ex-en/find/news-center/news/2378!search`), each the search action its first page
names under the list's own path (the Eurex pages also carry the site search, `/ex-en/search/…`,
which is not used), pages of 50 on the list's host, one at a time, the same timeouts, 10-minute
upstream cache and 6 s budget, bounded to **the last 12 months or 300 items**, whichever comes first,
6 pages at most, never fewer than the first page's 10. Only when more than the first page is asked
(`limit` 11 to 300) and the source is asked alone: a widget with `limit` 10 or fewer still reads
the first page alone (one www request per refresh), with its cache entry as before, and a list
beyond the first page has an entry of its own (key `…&pages=all`, holding up to 300 items, each
answer cut to its limit); `all` and `feeds` never page. `total` stays www's count (3,527 / 3,571
press releases, 3,936 circulars, 1,205 Eurex news on 1 Dec 2026) and `more` is `true` when www has
more than the 12 months; `showcaseUrl` as before; a page that fails or the time budget gives
`meta.partial` (fresh 1 min, as for the IR lists); the last good answer steps in when the first
page fails. Upstream cost per refresh (at most once per 5 min per list, language and Cloudflare
location): the first page and one page of 50 per 50 releases of the last 12 months. `/api/news.rss` pages too when it is asked for more than 10; its
pages come from the same 10-minute upstream cache.

Measured live on 1 Dec 2026, 23:09 UTC, `limit=300`, the first request of each list (a cache miss,
so its `tookMs` is a refresh; the location varied between ATL and LHR):

| source | items (last 12 months) | total (www) | www requests per refresh | refresh |
|---|---|---|---|---|
| `dbg-press` en | 90 (from 1 Dec 2025) | 3,527 | 3 (the first page, 2 of 50) | 4.4 s |
| `dbg-press` de | 91 | 3,571 | 3 | 1.5 s |
| `eurex-circulars` | 132 | 3,936 | 4 (the first page, 3 of 50) | 3.0 s |
| `eurex-news` | 62 (from 4 Dec 2025) | 1,205 | 3 | 0.4 s (pages already in the upstream cache; www answers one page of 50 in 2-2.5 s) |

The widgets' entries (`limit` 10 or fewer) still cost one www request per refresh. The news-feed block's search
option asks for up to 300 items of these lists (50 of the others). The IR media releases (`…/media-releases`, `…/press-releases` under the IR path)
are the same list as `dbg-press`; managers' transactions are an edited page of tables, not a
list, and have no source. `all` is circulars, press releases and the feed imports (not the Eurex
news and not the IR lists; first pages only). `tag` (optional, case-insensitive): only items with that tag, applied before the limit;
`source=eurex-news&tag=Focus` is the News tab of the Eurex home page. Refresh every 10 min. `feeds`: the pages the feed import published
(below), with a `time`, cached 15 s, so a fresh import shows within seconds; answers with them say
`"mock": true`. There is no saved answer; the parser's tests read the upstream lists in
`test/fixtures/` (`eurex-circulars.html`, `eurex-news.html`, `dbg-press-de.html`, `dbg-press-en.html`,
and the IR lists `dbg-ad-hoc-de.html` … `dbg-regulatory-en.html`).

The answers are kept per Cloudflare location (`x-news-cache: fresh`, `stale` or `miss`): the public
lists (`eurex-circulars`, `eurex-news`, `dbg-press` and the IR lists) are fresh for 5 min, then served stale for at most 30 min more
while one fresh answer is fetched in the background, so a page never waits for a slow upstream and
the news is never more than 35 min old; answers with the feed imports (`feeds`, `all`) are kept
15 s and never served stale. Only 200 answers are kept; `meta.asOf` stays the time the data was
read. The key is source and language, and the tag when one is set; since order 91 not the limit:
an entry holds the list with 50 items and each answer is cut to its own `limit`, so a list asked
with a limit no page uses (the GraphQL demo's 3) is served from the entry the pages made instead
of waiting for the upstream (before: 0.65-1.55 s for each new limit, measured 1 Dec 2026). Code: `tools/workers/dbg-edge/src/api/news-cache.js`.

Since order 180 each public list's last good answer is also kept in D1 (`IMPORTS`, EU jurisdiction,
table `news_copy`, one row per host, source, language and tag). The Cache API is per Cloudflare
location, and one visitor's requests can land in several (GRU, EWR and LAX within 36 s on 3 Dec
2026), so a list cached in one location was a miss in the next and the visitor waited for www's
pages (3.3-6.4 s from Europe, 7-19 s from far locations). A location without the entry now answers
from the copy at once when it is at most 6 hours old (`x-news-cache: copy`, or `copy-stale` when it
is older than 5 min: then one fresh answer is fetched in the background), and keeps it. The answer
is the stored one: `meta.asOf`, `total` and `partial` are those of the time it was read, so the
source line shows its real age. A partial answer never replaces a fuller copy; an older copy, or
none, waits for www as before; the lists with the feed imports never use it.

```json
{ "items": [ { "source": "eurex-circulars", "date": "2026-11-30", "title": "082/2026: Money Market Derivatives: …",
  "url": "https://www.eurex.com/ex-en/find/circulars/circular-5789404", "showcaseUrl": null,
  "tags": ["Market-Making & Liquidity Provisioning"] } ],
  "meta": { ... } }
```

### `GET /api/news.rss[?source=…&lang=de|en&limit=…&tag=…]`
The same items and parameters as `/api/news`, as RSS 2.0 for feed readers (`application/rss+xml`,
the same upstream and browser cache times; not the news cache above). Items without a time get
midnight Frankfurt time as `pubDate`. The channel follows `lang`: with `lang=de` German source names
as title ("Eurex-Rundschreiben, Pressemitteilungen der Deutsche Börse, …"), a German description,
`<language>de-DE</language>` and the link `/dbg-de/media`; otherwise the English names, `en` and
`/dbg-en/media`. A feed of one IR source links its list page on the showcase instead (since
order 64), e.g. `source=dbg-ad-hoc&lang=de` ->
`/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen`, `lang=en` ->
`/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements`. The news-feed block
links the feed of its page language (a visible link and a `<link rel="alternate">` in the head).

## Content as JSON (headless)

### `GET /api/content/{path}`
The published page at `{path}` as JSON: metadata, then sections with default content and blocks
(block name, variants, rows and cells as HTML). Lets a separate frontend read the same content the
site renders. `lang` is the page's own (`<html lang>`, which the showcase's pages do not set) or,
since order 108, its language folder: `/dbg-de/…` and `/ex-de/…` de (Eurex since order 138),
`/dbg-en/…` and `/ex-en/…` en; `null` only for paths without one (`/`, `/library/…`). There is no
`lang` parameter: the path decides. Example:
`test/fixtures/api/content-dbg-de-investor-relations-live.json`

**Index pages (since order 135).** A trailing slash names the folder's index page: a DA document
named `index`, which Edge Delivery serves at `/x/`, next to a page `/x`. For example,
`/api/content/dbg-de/maerkte-services/ims/` is the page titled "Index" and
`/api/content/dbg-de/maerkte-services/ims` is "Investment Management Solutions". Each answer has its
own `path`, `url` and `alternates`. A trailing slash where the folder has no index page
(`/api/content/dbg-de/ueber-uns/`) is 404; before order 135 it answered the page without the
slash. GraphQL `page(path:)` takes paths the same way. On 2 Dec 2026 the only index pages are
the two IMS folders (DE and EN).

The same content is in GraphQL since order 111 (`page(path:) { content { … } }`, below), with each
fragment as sanitized HTML and as plain text and images as objects. This route stays as it is.

#### Structured blocks (since order 116)

Blocks arrive as HTML in table cells, so a frontend has to know each block's cell layout. The most
used blocks therefore also carry `structured`, next to their unchanged `rows`; a block without a
mapping has none. Counted on the 538 published pages of both query indexes (1 Dec 2026, top-level
blocks): teaser 495 pages, breadcrumb 476, sub-navigation 417, further-information 187, tabs 154,
teaser-grid 145, table 125 (531 blocks), cards 97, accordion 92 (713 blocks), stage 88,
lightbox-image 43, columns 24, video 15, news-feed 15. There is no quote block: the quotes are
`columns (quote)` (portrait and words), mapped as items. The forms are read from the cells the way
the blocks read them (`blocks/<name>/<name>.js`), by content where the block does so:

| `form` | Blocks | Shape |
|---|---|---|
| `items` | cards, teaser-grid, stage, lightbox-image (an entry per row); teaser, further-information (one entry); columns (one per cell, `quote`: one per row) | `entries[]`: `title` (the first heading, else a paragraph that is only a link), `text` (plain, without the title and the call to action), `image` `{ src alt width height }`, `video` (a slide's .mp4), `link` `{ href label }` (the title's link, else the first bold link), `links[]` (all), `options` (a stage slide's `blue`/`white`/`left`/`right`), `row`, `column` |
| `links` | breadcrumb, sub-navigation | `entries[]`: `title`, `link`, `level` (0 = the outer list) |
| `accordion` | accordion (authored one block per item) | `entries[0]`: `title`, `text` (further cells); `adopts`: how many of the following items of the section belong to its panel (default content and tables, up to the next accordion or any other block) |
| `tabs` | tabs | `entries[]`: `title`, `link` (the tab's own page) or null, `current`; `panels`: true when the tabs are in-page and the next sections are their panels, one per tab |
| `table` | table | `table`: `header` (the first row when it is bold, else null; an empty first row is spacing and left out), `rows` (plain text) |
| `news-feed` | news-feed | `feed`: `source`, `limit`, `tag`, `options` (every authored row as `{ name value }`) |
| `video` | video | `video`: `src` (the .mp4), `poster` (image), `title` |

Every entry has all fields, `null` or empty where they do not apply. Links are absolute http(s),
`mailto:` or `tel:`; images are absolute on the brand host. On the 538 pages: every accordion,
teaser, breadcrumb, sub-navigation, tabs and stage entry has a title; 26 of 531 tables have no text
rows (empty or image-only tables: the image stays in `rows`). The page JSON grows by 64% on
average (7.0 MB to 11.5 MB for all 538 pages); the mapping takes about 1.3 ms a page. Code:
`tools/workers/dbg-edge/src/api/block-data.js` (pure functions; test
`test/dbg-edge-block-data.test.mjs` with nine published pages as fixtures in
`test/fixtures/blocks/`). Schema `Structured` in the OpenAPI description.

## Language alternates (hreflang)

Since order 134 the group pages name their twin in the other language for crawlers and headless
clients. Before this they had no `<link rel="alternate" hreflang>`, although the language switch
already found each page's twin in the language map (the DA sheet `/language-map` of dbg-com, columns
`de` and `en`; 171 pairs on 2 Dec 2026, every one of them with both pages published). The twins
come from the same map and the same lookup as the switch (`languagePair` in
`blocks/header/lang-switch.js`), so the switch and the alternates always agree. They show up in
three places:

- **In the head.** The Worker writes the alternates into the server-rendered head of a group page
  with a twin on the brand host, before `</head>`, so they are there without running scripts:
  ```html
  <link rel="alternate" hreflang="de" href="https://deutsche-boerse.goeslive.today/dbg-de/ueber-uns">
  <link rel="alternate" hreflang="en" href="https://deutsche-boerse.goeslive.today/dbg-en/about-us">
  <link rel="alternate" hreflang="x-default" href="https://deutsche-boerse.goeslive.today/dbg-de/ueber-uns">
  ```
  - The URLs are absolute on the brand host, and x-default is the German page, because `/` leads
    there. The canonical is left as it is.
  - Index pages (`/x/`) take the rows written as such. Since order 135 `/api/content` and GraphQL
    `page(path:)` keep the trailing slash too, so they answer the page the path names, with its own
    alternates; see [Content as JSON](#content-as-json-headless).
  - Nothing is added to a page without a twin, a page with hreflang links of its own, a 404, a HEAD
    request, JSON or code. Eurex: see below.
- **In the sitemap.** Since order 149, `/sitemap.xml` on both brand hosts lists pages only. The
  Worker drops the paths the query index leaves out (helix-query.yaml): the Eurex sitemap had
  `/nav`, `/footer`, `/ex-de/nav` and `/ex-de/footer`, while the group's has none. On the brand host,
  `/sitemap.xml` gets `xhtml:link` for de, en and x-default
  on both twins of a pair. A pair is only included when both of its pages are in that sitemap, so
  an alternate never points to a page that isn't published and indexed. Edge Delivery's own
  sitemap settings can only add alternates by a path rule (`/dbg-en/{path}`), and the German and
  English paths differ (`/dbg-de/ueber-uns`, `/dbg-en/about-us`). That is why the Worker adds them
  from the map.
- **In the API.** `GET /api/content/{path}` has `alternates: [{ lang, path, url }]` (de, then en;
  empty without a twin). GraphQL `Page` has `alternates { lang path url }` (lang as
  `DE`/`EN`), on `page(path:)` and in lists. It costs nothing extra, because the map is not a
  route call.

**Eurex (since order 138).** Eurex gets German pages under `/ex-de` (as www.eurex.com/ex-de), next
to `/ex-en`. The Worker and the API were ready for them before the first one landed:
- **lang:** `/ex-de` pages are `lang` de in `/api/content`, GraphQL and the search index, from the
  language folder as for `/dbg-de`.
- **Pairs:** pairs come from the Eurex language map (the DA sheet `/language-map` of dbg-eurex),
  with the same lookup as the group's (`folderPair`).
- **Where they appear:** in the head on eurex.goeslive.today, in the Eurex `/sitemap.xml` (a pair
  only when both pages are in it), in `/api/content` and in GraphQL `Page.alternates`, on the
  Eurex host. x-default is the English page, because Eurex's home is `/ex-en`.
- **Search:** `/api/search?lang=de` shows German Eurex pages and English ones whose German twin is
  not in the index. `lang=en` never shows German Eurex pages, and an English page drops out of a
  German search when its German twin is in the index.
- **On 2 Dec 2026:** the Eurex map answers 200 with no rows, so nothing changes until the first
  pair is in it.

**Reading the map.** Each brand's map is read from its own origin through the Cloudflare cache for
5 minutes, the same way the search reads both, and the isolate keeps each for 5 minutes. When a copy
expires, it answers at once while a new one is read. A failed read leaves every answer as it would
be without alternates and is tried again after 30 s.

**Time budget.** A page waits for the map at most `LANGUAGE_MAP_BUDGET_MS` (300 ms), counted from
the start of the request: the map is read while the origin answers. A read that takes longer goes
on in the background for the next page. The sitemap and the API wait up to 2 s.

Code: `tools/workers/dbg-edge/src/alternates.js`. Tests: `test/dbg-edge-alternates.test.mjs`,
`test/dbg-edge-eurex-de.test.mjs`.

## Which commit is serving

### `GET /api/version`
Since order 145 this names the commit the Worker is running, the run of the "Deploy dbg-edge"
workflow that deployed it, and the deploy time:
`{ commit, shortCommit, commitUrl, runId, runUrl, deployedAt }`. The workflow passes them at deploy as
wrangler vars (`wrangler deploy --var GIT_SHA:… --var DEPLOY_RUN_ID:… --var DEPLOYED_AT:<Unix
seconds>`), with no secrets. Nulls mean the Worker was deployed without them, for example by hand.
- **Caching:** never cached (`Cache-Control: no-store`).
- **The header:** every API answer, errors too, carries the same in short as
  `x-showcase-version: de07b30 run 46830000001 2026-12-02T10:22:00.000Z` (or `unknown`). The header
  is exposed to browsers.
- **The status board** (`/dbg-en/demo/status`) shows it below the table, with a link to the
  commit.
- **The readiness check** after a deploy checks it.

Code: `tools/workers/dbg-edge/src/version.js` (`test/dbg-edge-version.test.mjs`).

## Service Status (www's IT status)

### `GET /api/service-status?lang=de|en`
Since order 144: the Service Status of the group site's Information Technology pages, as
www.deutsche-boerse.com shows it in its live widget
(`/dbg-en/markets-services/ps-technology/service-status`,
`/dbg-de/maerkte-services/ps-technologie/service-status`).

- **The source.** The widget loads three public HTML fragments per language, no key needed:
  `<page>/<id>!market-status-news` with the ids 3788, 3802 and 3345338 (English) or 3820, 3814
  and 3345340 (German). www keeps them 60 s, and so does the Worker, through the Cloudflare cache.
  It reads them with its Mozilla user agent, so www sees at most three requests a minute per location.
- **The three tabs:**
  - *Reports* has the pending reports (or "Currently no delayed reports."), then the selected
    reports in eight tables, one per system group, each report with its status, information and ETA.
  - *Systems* has the end-of-day and availability times of each system, then each system with its
    state and last message.
  - *Interfaces* has the test gateways and market data heartbeats.
- **The answer:** `lang`, a `legend`, and `tabs`.
  - The `legend` lists the three states: `available` (green), `pending` (red) and `stand-by` (grey),
    with www's words.
  - Each tab has its `notes` and `sections` (a `heading`, then `groups`). A group has a `title`,
    a `status`, a `message`, `columns`, and `rows` of `status` and `cells`.
  - A fragment that does not answer leaves its tab with `error` and sets `meta.partial`. None
    answering is 502.
- **Caching:** `Cache-Control: max-age=60`, with ETag and 304. Schema `ServiceStatus`.
- **The block:** `service-status` renders the answer as www does. It shows the legend, a tab per
  part, the notes, and the accordions with their tables, and each status square names its state
  for screen readers. It refreshes every 5 minutes while the tab is visible. Code:
  `tools/workers/dbg-edge/src/api/service-status.js` and `blocks/service-status/`
  (`test/api-service-status.test.mjs`, with www's real fragments of 2 Dec 2026).

## Status

### `GET /api/status`
Since order 104: how the showcase works right now. Every 5 minutes the Worker's existing cron
(every fifth minute of it) probes its own upstreams, each with a 5 s timeout: both sites' aem.live
origins (HEAD on `/dbg-de`, `/ex-en` and, since order 151, the German Eurex home `/ex-de`), the
six news sources' list pages and www's German Eurex circulars list (since order 151; they must
still parse), the Eurex quotes of
FDAX (the same code as `/api/market/eurex/futures`), a tiny query on the instrument database, the
GraphQL engine (`{ __typename }` in-process) and the dark-site copies (the oldest at most 60 min
old). Per check the answer has `up` (now; `null` before the first run), `uptime24h` (%),
`runs24h`, `p50Ms`, `p95Ms`, `lastRunAt` and `lastFailure` (`at`, a short `reason` without URLs);
`checkedAt` is the newest run, `fresh` false when none happened for 15 minutes; since order 141
`recentRuns` lists the last 6 runs, newest first (`true` = passed). `darksite` has each brand's
state (on/off, since). Since order 161 `importPlans` has the Import Center's connectors (`name`,
`ready`), the plan targets and the plan runner's last 10 minutes in counts only (see "Import
plans"). Since order 203 `importPlans.circulars` is the Eurex circulars plan's last run (`at`,
`ok`, `total`, `copied`, `exists`, `failed`, `left`, the pilot's `limit`, `stopped` or `error`
without a URL, `partial` for a list read short; since order 203b `pdfs`: the attachment PDFs,
total, copied, failed, left, large, bytes; since order 207 `pictures`: the in-text pictures, the
same figures), absent before its first run. Since order 203b
`importPlans.publishKeys` says for each site whether the Worker has its publish key (true or
false, never the key). Since order 167 `importPlans.announcements` is the IR announcement plan's last run
(`at`, `ok`, `total` list items, `copied`, `exists`, `released` (handed back to editors, order
167b), `failed`, `left`, the pilot's `limit` per list,
`stopped` with www's answer when www refused, `error` when a list page did not answer; neither
names a URL or host; since order 184 `partial` names each list the last run read only partly,
with the items read, what www states and the last full read, while the counts hold that last full
read; since order 190 `sitemap` counts the items only www's group sitemaps list (total, copied,
exists, released, gone, failed, left, the pilot's `cap`, `read` addresses kept), apart from the
list items; and `refresh` the copies of the older page version that get the IR sign-up teaser
from their stored copy (total, refreshed, failed this run, left, the pilot's `cap`; `waiting` while
the change log has no room for them); see docs/feeds.md). A refresh is no change: `/api/changes`
and `.atom` leave out a publish within 10 minutes of the plan's refresh of that path. In
`/api/search-index.json` and `/api/search` an IR announcement copy carries its own date
(`lastModified` and `date`: www's date line, noon UTC), not the time it was copied. Nothing internal: no URLs,
hostnames, tokens or people.
Cached 30 s, `other` rate-limit group; demo page `/dbg-en/demo/status` (block `status-board`).

**Status watch (since order 141).** The workflow "Status watch" (`.github/workflows/status-watch.yaml`)
runs every 30 minutes, at :07 and :37. It reads this answer once and fails when a check's
`recentRuns` has two failed runs in a row. Because it reads the last 6 runs, an outage between two
watches is not missed. It also fails when the probes have stopped: no answer, `fresh` false, or no
checks. A failed scheduled run opens or comments on the issue "Scheduled check failed: Status watch"
through the same report job as the other scheduled checks, and the next scheduled run that passes
closes it. A short outage is reported once more after it ends, while it is still in the last half
hour. No secrets, and no Cloudflare or admin calls: one public GET a run. Code:
`tools/alerts/status-watch.mjs` and `status-watch-core.mjs` (tests `test/status-watch.test.mjs`).

Cost: 15 subrequests per run, 13 before order 151 (3 origins, 7 news pages, 2 for the quotes, 1
database query, 1 dark-site query, 1 D1 batch that creates the table if missing, writes the 14
rows and prunes rows older than 24 hours; 12 of them are fetches, 3 are D1 calls), 288 runs a day,
so 4,320 subrequests a day. D1 `IMPORTS`, table `status_checks` (`check_id`, `at`, `ok`, `ms`,
`reason`, index on `check_id, at`): 4,032 rows kept, 4,032 written and 4,032 pruned a day, one
write batch per run. Code:
`tools/workers/dbg-edge/src/status.js`; tests `test/dbg-edge-status.test.mjs`.

## Publish event feed

### `GET /api/changes[?since=<ISO time>&brand=dbg|eurex&lang=de|en&type=page|announcement|all]` and `GET /api/changes.atom[?…]`
Since order 100: when a page of either brand was published or unpublished, for downstream
systems (search, intranet, archives). Built from the admin log of each site (`dbg-com`,
`dbg-eurex`), read with the log keys the change log and the four-eyes check already use (GET,
`from`/`to`; no other admin calls). One entry per publish or unpublish of a page:

```json
{ "since": "2026-12-01T10:00:00.000Z", "truncated": false, "truncatedBy": [],
  "items": [ { "brand": "dbg", "action": "publish", "path": "/dbg-de/demo/geplante-veroeffentlichung",
    "url": "https://deutsche-boerse.goeslive.today/dbg-de/demo/geplante-veroeffentlichung", "lang": "de",
    "at": "2026-12-01T16:31:02.000Z", "type": "page" } ],
  "meta": { "source": "Admin logs of the brand sites (publish and unpublish)", … } }
```

- **`type`** (since order 167b): `announcement` for an IR notice that import plan 9600 copies from
  www (a detail under the ad-hoc, voting rights or other regulatory list, German and English;
  docs/feeds.md), `page` for everything else, from the path. The plan publishes about 1,000 of them
  over its backfill (25 every 15 minutes; 104 of the 200 entries of the default view on 3 Dec 2026,
  05:46), then one per new notice. **The default view is `type=page`**, so editorial publishes are
  not pushed out; `type=announcement` gives only the notices, `type=all` both. Since order 203
  `circular` is a Eurex circular the circulars plan copies (under `/ex-en/find/circulars/` or
  `/ex-de/ressourcen/rundschreiben/`), `type=circular` gives only those. The 200 newest are
  cut after this filter. The Atom form has the type as `<category term="…" label="type"/>`. Another
  value is 400.

- Only these fields: never a user name, e-mail address or anything else personal from the log
  (they are dropped before anything is cached). Only successful publishes (`POST live`) and
  unpublishes (`DELETE live`), also each page of a bulk job; previews, sheets (`.json`), media and
  the paths `helix-query.yaml` excludes (library, fragments, drafts, migration-status, nav, footer,
  `*-variante-*`, darksite) stay out. `url` is on the brand host; `lang` from the language folder
  (`null` for the Eurex home `/`).
- `since`: only changes after this time; default the last 24 hours, at most 7 days back (an older
  `since` starts 7 days back and sets `truncated: true`, as more than 200 entries do). Newest first,
  at most 200 entries. Invalid `since`, `brand` or `lang`: 400. Without the log keys: 503.
- **`truncatedBy`** (since order 175) says why an answer is truncated, `[]` when it is complete:
  `limit` (more than 200 matched: ask again with a later `since` or a filter; nothing is missing
  from what is shown), `log` (the admin log read stopped at its 10-page cap, so entries of the
  window may be missing), `since` (an older `since` was clamped to 7 days back). `/api/status`
  `changesLog` shows per site how deep the cron's last full log read reached: pages read, log
  entries per page, the oldest and newest log entry reached and `cut` (counts and times only).
- Cached 60 s; the log reads too: one read per site is kept 60 s from when it was read, keyed by
  the site and the hour the window starts in (the read starts at that hour and is cut to each
  answer's `since`), so many pollers cost one read per site, location and minute. Counted in the
  `other` rate-limit group. The log reads are kept in the Cache API of the
  Cloudflare location that answered, so pollers in another location read the logs once more. Until
  order 113 only the Atom form kept them: the JSON route ran without the request's `ctx`, so its
  cache write was not handed to `waitUntil` and the runtime dropped it after the answer (each JSON
  request read both logs, 0.4-2.1 s), and the key was the minute-rounded window, so a read lived
  only to the end of its minute. Since then every route handler gets `ctx` and the key is the
  hour (`test/dbg-edge-changes-cache.test.mjs`). The Atom form has one `<entry>` per change (`<link>` the
  page, `<category>` the action, brand and language) and the showcase as author.
- Since order 142 a **ready copy** answers. A cold request used to read both admin logs for the last
  24 hours, page by page (0.5 to 2 s), and the 60 s read cache is per Cloudflare location.
  - **Keeping it:** the Worker's minute cron keeps, per site, the feed entries of that window in D1
    (`IMPORTS`, table `changes_copy`, one row per site). D1 is used rather than the Cache API because
    the cron runs in one location, so a Cache API copy would only help requests landing there. Each
    run reads only what is new, from 2 minutes before its last read. It reads the whole window again
    every hour, after 10 minutes without a run, or when a read was cut off (10 pages).
  - **Answering:** a request answers from the copy when each site's copy it needs is at most
    180 s old (`CHANGES_COPY_MAX_AGE_S`: three missed cron minutes) and reaches back to its
    `since`. Otherwise it is the live read as before: no copy yet, an older one, or a `since`
    older than the window, which starts at the hour 24 h ago.
  - **Its age in the answer:** `meta.asOf` is when the logs were read, `meta.ageSeconds` how long
    ago (0 for a live read), and the header `x-changes-age` gives the same for JSON and Atom
    (exposed to browsers). The ETag leaves out `ageSeconds`.
  - **Unchanged:** the entries and their fields, and only the feed's own fields are stored,
    nothing personal of the log. Code: `src/changes-copy.js`, `src/changes-log.js`
    (`test/dbg-edge-changes-copy.test.mjs`).

Polling, e.g. once a minute: keep the newest `at` you have seen and ask for what came after it.

```sh
SINCE=$(date -u -d '-1 hour' +%Y-%m-%dT%H:%M:%SZ)
while true; do
  BODY=$(curl -s "https://deutsche-boerse.goeslive.today/api/changes?since=$SINCE")
  echo "$BODY" | jq -r '.items | reverse[] | "\(.at) \(.action) \(.url)"'
  NEWEST=$(echo "$BODY" | jq -r '.items[0].at // empty')
  [ -n "$NEWEST" ] && SINCE=$NEWEST
  sleep 60
done
```

Code: `tools/workers/dbg-edge/src/changes.js`; tests: `test/dbg-edge-changes.test.mjs`.

## GraphQL (read-only)

One read-only GraphQL endpoint over the data above: pages, news and instruments. It has no backend
of its own: every root field calls an existing route in-process, so that route's caching, last good
answer and limits apply unchanged. Since order 91 it runs on graphql-js, the reference
implementation (`graphql` 17.1.0, pinned exactly in `tools/workers/dbg-edge/package.json` and its
lockfile; the deploy workflow runs `npm ci` before `wrangler deploy`): it parses, validates with the
spec's rules and executes against the schema in SDL (`graphql-schema.js`, with the resolvers);
`graphql.js` adds the endpoint's limits as validation rules. The Worker bundle grew from 195 KiB
(58 KiB gzip) to 595 KiB (127 KiB gzip), 644 KiB (131 KiB gzip) since order 95. Since order 95 the
route imports the engine on demand (`import('./graphql.js')`; the SDL is a plain module of its own,
`graphql-sdl.js`), so a fresh Worker instance evaluates graphql-js only for its first GraphQL
request: startup (wrangler check startup, local, median of 7) 5.5 ms before graphql-js, 28.6 ms
with it loaded at startup (`buildSchema` 11 ms, graphql-js's diagnostics channel 9 ms), 4.7 ms
since; the first GraphQL request of an instance pays the ~23 ms once. Demo pages with three live example queries:
`/dbg-de/demo/graphql`, `/dbg-en/demo/graphql` (block `graphql-example`).

| Root field | Calls | Arguments |
|---|---|---|
| `pages` | `/api/search-index.json` (both brands) | `brand: DBG\|EUREX`, `lang: DE\|EN`, `type`, `query` (words in title, description or path), `limit` (20, max 100), `offset` |
| `page` | `/api/search-index.json`; `/api/content` for its `content`, and for a page the index does not list | `path: String!` |
| `news` | `/api/news` | `source` (`ALL`, `DBG_PRESS`, `DBG_AD_HOC`, `DBG_VOTING_RIGHTS`, `DBG_REGULATORY`, `EUREX_CIRCULARS`, `EUREX_NEWS`, `FEEDS`), `lang` (EN), `limit` (10, max 50; 300 for `DBG_AD_HOC`, `DBG_VOTING_RIGHTS`, `DBG_REGULATORY` since order 108 and for `DBG_PRESS`, `EUREX_CIRCULARS`, `EUREX_NEWS` since order 114; `ALL` and `FEEDS` 50), `tag`; answers `items`, `total`, `more`, `meta` |
| `instruments` | `/api/instruments/search` | `query`, `isin`, `wkn`, `type`, `issuer`, `underlying`, `currency`, `venue` (lists), `maturityFrom`, `maturityTo`, `sort: RELEVANCE\|NAME\|MATURITY`, `limit` (20, max 100), `offset` |
| `instrument` | `/api/instruments/search` | `isin` or `wkn` (the exact match, or `null`) |

Pages carry `path url title description lang brand type date` (last modified, ISO 8601), newest
first; on `page(path:)` also `content` (below). News items carry `url` (www) and `showcaseUrl`
(the showcase's copy, see News). Lists carry `meta { source asOf stale mock }` from the route they came from; instruments
carry `testData: true` (invented QZ ISINs, see Search).

### Page content: `page(path:) { content }`
Since order 111 one API serves a headless frontend: `page(path:)` has `content`, what
`/api/content/{path}` answers, in a shape that needs no HTML parsing:

| Field | What |
|---|---|
| `title`, `description`, `lang` | from the page's metadata; `lang` as /api/content (`de`, `en`, from the folder) |
| `metadata` | all metadata as `[{ name value }]` (`og:image`, …) |
| `sections` | `[{ index metadata }]` (section metadata, e.g. `style`) |
| `items` | default content and blocks of all sections, in order: `section` (its index), `kind` (`default` or `block`), `name`, `variants`, for default content `html`, `text` and `images`; for a block `cells` |
| `cells` | a block's cells row by row: `row`, `column`, `html`, `text`, `images` |
| `images` | `[{ src alt width height }]`, `src` absolute on the brand host |

`html` is sanitized: an allow-list of text markup (`p`, `h1`-`h6`, lists, `a`, `strong`/`em`/`b`/`i`,
`br`, tables, `img`), `href` and `src` absolute http(s) only (else a link is its text alone and an
image is left out), no other attributes (no `class`, `style`, `on…`); `script`, `style`, `iframe`,
`svg` and the like are dropped with their content, `picture`/`source`/`div` wrappers lose their
tags and keep their content. `text` is one line per paragraph, heading, list item or row. The
structure is flat (items, then cells, then images) so the deepest query,
`page { content { items { cells { images { src } } } } }`, is depth 6, the limit. Code:
`tools/workers/dbg-edge/src/api/page-content.js` (pure functions, test
`test/dbg-edge-page-content.test.mjs`).

Since order 116 each item also has the block's structured form (above) as fields of its own, flat
so it fits the depth rule: `form`, `entries` (`BlockEntry`: `title text image { src alt width
height } video link { href label } links { href label } options level current row column`),
`table { header rows }`, `feed { source limit tag options { name value } }`,
`video { src title poster { src } }`, `panels`, `adopts`; `page > content > items > entries > image >
src` is depth 6. It comes from the same page read, so the cost does not change (11).

Cost: `content` adds 10 to its `page` field (reading and converting a page is more work than an
index lookup): `{ page(path: "…") { title } }` costs 1, with `content` 11, five pages with content
in one query 55. `content` is only available on the root `page(path:)`, never inside
`pages { items }` (a list of 100 pages with content would be 100 page reads for one query): such a
query is refused before anything runs with "content is only available on page(path:)". The content
is read only when the query asks for it (one in-process call of `/api/content` on the page's brand
host, its 60 s caching included). `page(path:)` also answers a published page the query index does
not list (a demo page, a page published a moment ago) from its content; then `type` and `date`
are `null`, and a path with no page is `null` as before.

```graphql
{
  page(path: "/dbg-en/about-us/deutsche-boerse-group") {
    title url date
    content {
      lang
      items { section kind name text images { src alt width height } cells { row column text images { src alt } } }
    }
  }
}
```

### `POST /api/graphql`
Body `{ "query": "…", "variables": { … }, "operationName": "…" }` as JSON. Answers
`{ "data": …, "errors": [ … ] }` with `cache-control: no-store`. From other origins (aem.page
previews, localhost) the preflight allows `GET, POST, OPTIONS`.

### `GET /api/graphql?query=…[&variables=…&operationName=…]`
The same for simple queries, e.g. a link. Without errors the answer is cacheable for as long as the
shortest of the routes it used allows (at most 60 s, `public, max-age=…`); with errors `no-store`.

### `GET /api/graphql/schema`
The schema as SDL (`text/plain`). Introspection (`__schema`, `__type`, `__typename`) is on as well.

Limits, checked before anything runs (the answer is then HTTP 400 with `errors` and no `data`): at
most 8,000 characters, queries only (read-only), depth 6, 5 root fields (also through fragments),
cost 500 (each root field costs 1 plus its `limit`; `page` with `content` 11), `content` only on
`page(path:)`, and each argument at most its `@max` in the
SDL (`limit` 100 for pages and instruments, 50 for news; `offset` 10,000). These are graphql-js
validation rules (`limitRules`) that also see the variable values, so a `limit` given as a variable
is checked too. Everything the spec's rules refuse (unknown fields or arguments, wrong types, a
missing selection, a missing required argument) is refused with graphql-js's own messages.
Introspection does not count toward depth, root fields and cost. A route that answers with an error
gives HTTP 200, `null` for that field and an entry in `errors` with `extensions.code` (the route's
error code, e.g. `busy` or `too-broad`); the other fields still answer.

```graphql
{
  pages(brand: DBG, lang: DE, query: "Hauptversammlung", limit: 3) { total items { title path date } }
  news(source: DBG_AD_HOC, lang: DE, limit: 3) { items { date title url } meta { source asOf stale } }
  instruments(query: "turbo dax", type: ["Knock-out"], limit: 3) { total estimated items { isin name issuer strike testData } }
}
```

### Cost and the rate limit
Every request counts against the `graphql` rate-limit group (see Rate limits) with its computed
cost, not 1: each root field 1 plus its `limit` (the default when none is given: `pages` 20,
`news` 10, `instruments` 20; `page`, `instrument` and introspection count 1, `page` with its
`content` 11 since order 111), at least 1. So
`{ pages(limit: 1) { total } }` costs 2, five `instruments(limit: 99)` cost 500, and the group
allows 1,200 units a minute per address. A query refused by the limits still counts its cost (it
was parsed and validated). The answer's `x-rate-limit` header shows it, e.g.
`x-rate-limit: graphql; cost=3; counted`; over the limit the answer is HTTP 429 with
`retry-after: 60`, `x-rate-limit: graphql; cost=…; over` and
`{ "error": "rate-limited", "message": "Too many graphql requests from your address: try again in 60 s" }`.

### Examples (curl)

```sh
# the newest press releases (POST, JSON)
curl -s -X POST https://deutsche-boerse.goeslive.today/api/graphql \
  -H 'content-type: application/json' \
  --data '{"query":"{ news(source: DBG_PRESS, lang: EN, limit: 2) { items { date title url } meta { asOf } } }"}'

# one instrument by ISIN, with a variable
curl -s -X POST https://deutsche-boerse.goeslive.today/api/graphql \
  -H 'content-type: application/json' \
  --data '{"query":"query ($isin: String) { instrument(isin: $isin) { name type venue currency testData } }","variables":{"isin":"DE0005810055"}}'

# a simple query as a cacheable GET (max-age 60)
curl -s 'https://deutsche-boerse.goeslive.today/api/graphql?query=%7B%20pages(limit%3A%201)%20%7B%20total%20%7D%20%7D'
# -> {"data":{"pages":{"total":537}}}
```

### Error shapes (live answers, 1 Dec 2026)

| Case | HTTP | Body |
|---|---|---|
| over a limit | 400 | `{"errors":[{"message":"The query costs 501, more than 500 (each root field 1 plus its limit)","locations":[{"line":1,"column":1}]},{"message":"Argument \"limit\" of \"Query.pages\": the limit is 100 (found 500)","locations":[{"line":1,"column":9}]}]}` |
| not valid against the schema | 400 | `{"errors":[{"message":"Cannot query field \"nope\" on type \"Query\".","locations":[{"line":1,"column":3}]}]}` |
| a mutation | 400 | `{"errors":[{"message":"The endpoint is read-only: mutation is not supported, only queries",…},{"message":"The mutation operation is not supported by the schema.",…}]}` |
| a body that is not JSON | 400 | `{"errors":[{"message":"The body must be JSON: { \"query\": \"…\" }"}]}` |
| a route refuses a field | 200 | `{"data":{"instruments":null,"pages":{"total":537}},"errors":[{"message":"sorting needs at most 250000 hits, found 2000008: filter or add words","locations":[…],"path":["instruments"],"extensions":{"code":"too-broad"}}]}` |
| over the rate limit | 429 | `{"error":"rate-limited","message":"Too many graphql requests from your address: try again in 60 s"}` |

So: a 400 answer has `errors` and no `data` (nothing ran); a 200 answer has `data`, and `errors`
only for fields whose route failed, with the route's code in `extensions.code`; the 429 has the
shape of every other API error. Since order 108 GraphQL's `news(limit:)` goes up to 300 for the
three IR lists, as `/api/news` does (50 for the others: `news(source: DBG_PRESS, limit: 60)` is a
400 with "Argument "limit" of "Query.news": the limit is 50 for DBG_PRESS (300 for DBG_AD_HOC,
DBG_VOTING_RIGHTS, DBG_REGULATORY) (found 60)"); the cost model needs no change, because a field
costs 1 plus its limit: `news(limit: 300)` costs 301, so one such query fits the cost cap of 500
and four of them the group's 1,200 units a minute. Since order 114 the same holds for `DBG_PRESS`,
`EUREX_CIRCULARS` and `EUREX_NEWS` (two lists of 300 in one query cost 602, over the cap: one
per query). `NewsList` has `total` and `more` (below) and
`meta { partial }`. The OpenAPI description
(`/api/openapi.json`, operations `getGraphql` and `postGraphql`) says the same.

Tests: `test/dbg-edge-graphql.test.mjs` (schema, resolvers, validation, limits, introspection, the
Worker route), `test/dbg-edge-graphql-js.test.mjs` (graphql-js pinned and installed, SDL, the limit
rules with variables and fragments), `test/dbg-edge-page-content.test.mjs` (page content, its cost
and rule), `test/dbg-edge-news-showcase.test.mjs` (`showcaseUrl`), `test/graphql-example.test.mjs`
(the demo block). Locally,
`npm ci --prefix tools/workers/dbg-edge` once before `npm test`.

## Feed import (machine-made pages)

A feed item becomes a published page in a few seconds, without an authoring tool in between: the
Worker renders the item as Edge Delivery markup, stores it, and previews and publishes the path.
The admin service reads the markup from the site's BYOM overlay (`content.overlay` of dbg-com:
`https://deutsche-boerse.goeslive.today/_overlay{path}.html`); every path outside `/dbg-de/feeds/`
falls back to Document Authoring. Imported pages say that they come from a demo feed.

### `POST /api/import/{feed}`
`feed`: `eqs` (an issuer announcement, JSON body) or `figures` (monthly figures, CSV body with the
columns `section,label,current,previous`, `?month=YYYY-MM`). An empty body imports a demo item.
Needs a sign-in session of the status pages (cookie, same origin) or `authorization: Bearer
<import token>`; otherwise 401.

```json
{ "ok": true, "feed": "eqs", "path": "/dbg-de/feeds/eqs/20261130-183539-mainufer-solar-ag-…",
  "url": "https://deutsche-boerse.goeslive.today/dbg-de/feeds/eqs/…", "title": "…", "by": "someone@adobe.com",
  "at": "2026-11-30T18:35:39.000Z", "totalMs": 5893,
  "steps": [ { "step": "parse", "ms": 0 }, { "step": "render", "ms": 0 }, { "step": "store", "ms": 90 },
    { "step": "preview", "ms": 1587, "status": 200 }, { "step": "publish", "ms": 3353, "status": 200 },
    { "step": "verify", "ms": 863, "status": 200 } ] }
```
A failed preview or publish answers 502 with the same shape, `ok: false` and the failing step last.
EQS item fields: `type` (`ad-hoc` or `press`), `issuer`, `isin`, `wkn`, `headline`, `paragraphs[]`,
`date` (ISO). Pages: `/dbg-de/feeds/eqs/{yyyymmdd-hhmmss}-{headline}`, `/dbg-de/feeds/figures/{month}`.

### `GET /api/import/runs`
The last 20 imports (same auth), newest first: `{ "items": [ { "feed", "path", "url", "title", "ok",
"steps", "totalMs", "at", "by", "indexedMs" } ] }`. `indexedMs` is `null` until
`/api/import/indexed` has seen the page in the query index.

### `POST /api/import/instruments`
A CSV of instruments goes straight into the product search (same auth). Columns: `isin`, `name`,
`type`, `venue` (required), `wkn`, `symbol`, `issuer`, `underlying`, `currency`, `maturity`
(YYYY-MM-DD), `strike`, `segment`; at most 500 rows. An empty body imports three new demo
products (ISINs `QZ…`, names ending in "Demo-Feed"). The whole file is checked first: a missing
field, a wrong ISIN check digit, a bad date or an ISIN twice answers 400 `bad-feed` naming the
row (`row 3: …`) and writes nothing. A known ISIN is updated. Imported rows are test data (`"testData": true` in the search).
Answer: `{ "ok", "feed": "instruments", "count", "inserted", "updated", "isins": [...], "url"
(the product search for the first ISIN), "title", "steps": [parse, store, verify], "totalMs" }`;
`verify` checks every ISIN of the file in the full-text index with its new values (`found`) and
the first, middle and last ISIN through `/api/instruments/search` (`searched`). Facet counts
follow new, updated and removed rows: an update that moves a row to another facet value counts it
out of the old value and into the new one.

Update volume (order 60; the tender names about 1,000 Eurex updates a day, processed within
seconds). A file is written in a few D1 batches, not row by row: Cloudflare allows 1,000 D1
queries per Worker invocation, a `batch()` counting once, and 100 bound parameters per statement
(developers.cloudflare.com/d1/platform/limits). Before the fix (e8f0e0d, 1 Dec 2026) a 500-row
update file made 1,500 queries (a lookup, a write batch and a verify search per row), beyond the
limit; now it makes 9 (one batch reads the known rows in ISIN lists of 100, the writes go in
batches of at most 500 statements with the facet counts summed over the file, one batch checks
the full-text index, three product searches), a 50-row file 6. Since order 64 the Xetra plan
runs write and verify the same way: a run with 800 changed, 200 new and 50 delisted rows makes 10
queries instead of 1,253 (`test/dbg-edge-plans-bulk.test.mjs`). Counted in-process on the same
code (`test/dbg-edge-import-bulk.test.mjs`); a file with a wrong check digit makes none and is
refused whole, and the files after it go through.

Live measurement: `DEMO_CHECK_IMPORT_TOKEN=… node tools/load/instrument-updates.mjs` (the token
from the environment only, never printed; `--dry-run` reads and builds the files but sends
nothing). It updates 1,000 existing test-data rows only (ISINs `QZ…`, `"testData": true`, read
from the public search; never a real row): a new strike for every row (+0.25 % per round) and
for every tenth a maturity three months later, first as 2 files of 500, then as 20 files of 50
in a row with a faulty file (one wrong check digit) after file 10. Per file it prints accepted
(the API's answer), written (its parse and store steps) and searchable (until the public product
search returns the new strike of the file's last row), then median, max and wall time, whether
the faulty file was refused with its rows untouched and the files after it went through, the
import monitor's runs (`by`: `import token`; it lists the latest 20) and the change log. The
change log shows no entries for these imports: it lists preview and publish events, and an
instrument import publishes no page. Nothing is restored: the rows stay test data with their new
values. Measured on 1 Dec 2026, 09:25 CET (08:25 UTC), against https://deutsche-boerse.goeslive.today
on the code of e8f0e0d (exit 0):

| run | wall time | accepted (median / max) | written | searchable | server `totalMs` |
|---|---|---|---|---|---|
| 2 files of 500 | 2.9 s | 1,360 / 1,492 ms | 859 / 926 ms | 1,437 / 1,564 ms | 1,178 / 1,292 ms |
| 20 files of 50 | 7.3 s | 270 / 398 ms | 98 / 200 ms | 334 / 473 ms | 159 / 293 ms |

Every file found all its rows in the index (500/500, 50/50); of the 500-row files' server time,
store took 791-926 ms and verify 272-366 ms. The faulty file after file 10 was refused in 32 ms
(400 `bad-feed`, row 26), a row of it kept its value from the 500-row run, and the 10 files after
it went through. The import monitor listed 20 of the 22 imports (its latest 20) by `import token`;
the change log had none. Against the tender's 1,000 updates a day, a whole day's volume is about
3 s of work, and a single 50-row update is searchable in about a third of a second.

### `GET /api/import/indexed?path={path}`
Whether the query index lists the last published import of `path` yet, so the site search finds it
(same auth): `{ "path", "indexed": true, "indexedAfterMs": 34900 }`, measured from the end of the
import run; measured once, then kept with the run. Poll every 3-5 s after an import, up to about 2
minutes. 400 without `path`, 404 when no published import has that path. Measured on 30 Nov 2026:
the page was listed about 35 s after publishing; `/api/search-index.json` (cached 30 s, browser
60 s) then has it within about two minutes.

### `GET /api/import/sample/{feed}`
`{feed}`: `eqs`, `figures` or `instruments`. The demo item an empty import would use, to show the raw feed: `{ "feed", "contentType", "body" }`.
Or the showcase's files for the file drop, downloaded in DBG's naming (`x-file-name`, `content-disposition`): `vendor-products` (plan 367), `vendor-pairs` (plan 250), `vendor-master` (plan 187, order 198), `suspensions` (plan 394) and `suspensions-faulty` (order 166b: plan 394 with one wrong ISIN check digit, refused when dropped; docs/feeds.md).
No sign-in needed.

## Scheduled publishing

Since order 83 a scheduled publish goes through the four-eyes approval (below); nothing is
published at its time without it. Authors list pages and times in the DA sheet `/schedule` of the
group site (columns `path`, `publish at`: Frankfurt time `YYYY-MM-DD HH:MM` or ISO with a zone,
and optionally `requested by`, a note shown with the request) and preview the sheet; or they ask on
`/migration-status/freigaben` with a time. A cron trigger of the Worker runs every minute and
reads the previewed sheet (`https://main--dbg-com--moved-permanently.aem.page/schedule.json`,
uncached): each row with a future time becomes one approval request for that time, for the page's
current preview (a page without a preview is tried again on the next run). Since order 92 who
asked comes from the admin log of dbg-com, the way the change log attributes users
(`requesters.js`, read with `LOG_KEY_COM`): the person whose preview of `/schedule` made the
sheet version of the run that first showed the row (stored in D1 `schedule_seen`, so a later
preview by someone else changes nothing) is the requester, and the person whose preview made the
page version the request is for is stored too (`approval_requesters`). Neither may approve
(403 `four-eyes`). The free-text column `requested by` is only a note (`requesterNote`), never the
identity. When the log cannot name a person (not reachable, no entry for that version, or the
Worker's site key made the preview), there is no fallback: the request stays pending with
`requesterMissing: true` and the note "Anfrage ohne nachweisbaren Antragsteller", approving it is
refused with 409 `no-requester` (a reject works), and every cron run and every decision ask the
log again. Requests from the sheet made before order 92 have no stored sheet version: they cannot
be approved, only rejected. A second person on the approvers list approves it, never one of those
two; approved before its time, the request is `scheduled`, and the cron publishes it at the
time with the site key, only if the page was not previewed again since the request (else
`stale`: what is published is what was approved). A failed publish is tried again on the next
runs, five times at most (then `failed`). Approved after its time, it publishes at once. A page
published this way is copied into the page archive right away (below), and the change log names
both origins: "Zeitplan, Freigabe: angefragt von …, freigegeben von …". Code:
`tools/workers/dbg-edge/src/schedule.js`, `approvals.js`; the time and the publish in D1 table
`approval_schedule` (created on first use).

### `GET /api/import/schedule`
Every row of the sheet with the state of its approval (same auth as the imports): `{ "sheet",
"items": [ { "path", "at", "state", "error", "requestId", "requestedBy", "pagePreviewedBy",
"requesterNote", "requesterMissing", "approvedBy", "status", "attempts", "doneAt" } ] }`
(`requestedBy`: the sheet previewer named by the log, `null` while it names nobody; `requesterNote`:
the `requested by` column). `state`: `not-previewed` (the page has no preview yet), `planned`
(the request is made on the next run), `awaiting-approval`, `scheduled` (approved, waiting for its
time), `published`, `stale`, `rejected`, `failed`, `missed` (its time passed without a request) or
`invalid` (`error` says why). Rows published before order 83 keep `published`.

## Import plans

Editors list the feeds to import in the DA sheet `/import-plans` of the group site (columns `plan`,
`feed`, `every` such as `30m`, `6h` or `1d`, at least `15m`, and `active` yes or no) and preview
the sheet. The same one-minute cron reads the previewed sheet
(`https://main--dbg-com--moved-permanently.aem.page/import-plans.json`, uncached) and runs every
active plan whose interval has passed since its last run; a failed run is tried again after 15
minutes at the latest. Each run is listed under `GET /api/import/runs` (feed `xetra`). Code:
`tools/workers/dbg-edge/src/plans.js`.

Feed `xetra-instruments`: Deutsche Börse's public list of all instruments tradable on Xetra
("All tradable instruments", updated every exchange day), found through the link on
`https://www.cashmarket.deutsche-boerse.com/cash-en/trading/Tradable-Instruments-Xetra/Downloads`
(the file path changes with every file). Its active instruments are compared line by line with the
real Xetra rows of the product search (one ISIN can trade on several lines, one per currency; the
mnemonic tells them apart): new lines are added, changed ones updated, delisted ones (and any line
the database holds twice) removed, with their full-text entries and facet counts. A file that would remove or change more than a tenth of
them (and more than 50) is refused and nothing is written. Steps: `source`, `parse`, `compare`,
`store`, `verify`.

### Connector plans: the Import Center mechanism (since order 161)

Deutsche Börse's Import Center takes CSV, XLS, ZIP of CSV files and PDF (mostly kept as is) and runs
more than 300 import plans, each with a connector. The showcase mirrors that: a row of
`/import-plans` with a `connector` instead of a `feed`. Every example row in the repository is
invented ("Testdaten"); a run built from a public file names its source.

The columns are in docs/feeds.md, "Import Center": `plan`, `number` (the plan number, once per
sheet), `connector` (`csv`, `xls`, `zip-csv`, `pdf-as-is`), `target` (`eurex-products` or `noop`),
`columns` (the mapping `COLUMN=field; …`), `source` (an https URL, a page with `link`, or `drop`),
`link`, `every`, `active`. The same doc describes the connector and target interfaces, the CSV
encoding detection (UTF-8 with or without BOM, else Windows-1252) and the ZIP reader. `xls` and
`pdf-as-is` are registered names that answer 501 until order 162 builds them.

A run: the source (`source` step: the URL, the file the page links, or the dropped file), the
connector (`read`: files, records, encoding, separator), the mapping (`map`: rows; a missing column
or an empty required field refuses the file), then the target (`noop`: `write`; `eurex-products`:
`compare`, `store`, `verify`). www is asked with a browser's user agent, once per file and run; a
403 or 429 stops the run (no retry until the plan's next run). Test plans (target `noop`) are
not listed under `GET /api/import/runs`; the others are, with feed `plan-<number>`.

**300+ plans.** The runner runs beside the rest of the one-minute cron:
- **Selection:** each minute at most 25 due plans (env `PLANS_PER_MINUTE`), the longest due first
  (a plan that never ran counts as due now), ties by plan number.
- **No double runs:** the picked plans are claimed in one D1 batch, so a minute that overlaps the
  previous one does not run them again.
- **Time:** they run one after the other until 40 s are used (`PLANS_BUDGET_MS`). Unstarted claims
  are released.
- **Plans that do not fit** stay due and come first in the next minute. 300 new plans therefore
  take 12 minutes for their first run, and their intervals keep them spread after that.
- **Cost:** a plan reading one small file costs 1 fetch and 1 D1 call, plus 1 per minute for the
  sheet, the last runs, the claims and the minute's figures.
- **The minute's figures** are kept for a day and listed under `runner`, and in counts only under
  `GET /api/status` `importPlans`: rows read, active, invalid, run, due, waiting, ms, subrequests,
  longest due wait.
- **Tests:** `test/import-plans-scale.test.mjs` (320 plans over two simulated hours).

**Eurex product list** (plan 9500, daily, target `eurex-products`):
- **Source:** www.eurex.com's public `productlist.csv`, found through the Export link on
  `https://www.eurex.com/ex-en/markets/productSearch` (its path changes with the file). About
  3,060 products, `;`, UTF-8 with BOM, CRLF, 45 columns.
- **What it writes:** it replaces the product search's Eurex rows line by line (ISIN and product
  ID). F/O becomes Future/Option, and the product group becomes the segment. The stored underlying
  is kept, because the file has only underlying ISINs.
- **What it leaves alone:** the DA sheet `/data/eurex-products` of the futures quotes, which needs
  the www page and fragment of each product.
- **The guard,** as for Xetra: a file that removes or changes more than a tenth (and 50) is
  refused. Changes count against the last file the plan accepted, so the first run adopts the
  file's names ("DAX® Futures" for "Future on DAX INDEX"). Code: `import/eurex-list.js`.

### `GET /api/import/plans`
Every row of the sheet with its state (same auth as the imports): `{ "sheet", "items": [ { "plan",
"feed", "every", "active", "error", "state", "nextAt", "lastRun": { "at", "ok", "ms", "summary":
{ "fileDate", "checked", "added", "changed", "removed" }, "error" } } ], "runner": [ … ] }`.
`state`: `due`, `waiting`, `running`, `inactive`, `invalid` (`error` says why) or, since order
161, `drop` (a plan that only runs from a dropped file). A connector plan also has `number`,
`connector`, `target`, `source` and `mapping`; `runner` is the last 10 minutes of the runner.

### `POST /api/import/drop` (since order 161; stored in R2 since order 202)
A file dropped in the import monitor: the body is the file, its name in `x-file-name` (URL-encoded),
its size in `content-length`; same auth as the imports. The name must follow
`HHMMSS_<plan number>_<name>.<ext>` (a suspension file adds `_<yymmdd>_<n>`). The plan number routes
the file to that connector plan, which runs it with the same steps and records it as a plan run.

The name picks the plan before anything is stored: a file for an unknown plan, or one the plan's
connector does not read, is never kept. Then the body streams into the R2 bucket
`dbg-import-drops` (EU jurisdiction) and the import reads it from there, never whole: a ZIP by
ranges (its end, its central directory, then each entry's local header and data, unpacked as a
stream), a CSV as a stream; Excel and PDF files are read whole.

- **Sizes:** at most **100 MB (100,000,000 bytes)** in one request, the request-body limit of the
  zone; a larger file goes part-wise (below). CSV and ZIP files of any size are read in parts (a
  ZIP unpacks to at most 1 GiB and holds at most 200 files); Excel and PDF files at most 10 MB.
  A target that writes rows takes at most 25 MB of row text per file; the test plans' `noop` counts
  rows without keeping them.
- **Answers:** 200 with the run (`ok`, `plan`, `number`, `connector`, `target`, `file`,
  `summary`, `title`, `steps`, `totalMs`) and `stored` (`key`, `size`, `parts`, `state`, `kept`,
  `keptUntil`, `keptDays`, `tries`) and `retention` (`keptDays`, `rule`). The `source` step has the
  file's `bytes`, its `parts` (part-wise), its `key` and `storeMs` (how long storing it took).
- **400 refused**, with the reason and the steps so far, when one row is bad: nothing is written.
- **400** for a name off the rule (`bad-file-name`), or a number no plan has (`unknown-plan`),
  with a clear message; **400** `empty` for an empty body.
- **401** without a session or the import token (`Authorization: Bearer <import token>`).
- **411** `length-required` without `content-length`.
- **413** `too-large` over 100 MB, naming the part-wise route with its rules (`parts`: `start`,
  `part`, `complete`, `abort`, `partMin`, `partMax`, `parts`); also for an Excel or PDF file over
  10 MB.
- **501** for a connector not built yet; **502** for a target's guard.

The route is the same for a person dropping a file in the monitor and for a file transfer platform
that forwards each file as it arrives (order 198: docs/feeds.md, "Feeding the showcase from a file
transfer platform").

### The part-wise route (order 202)
For a file over 100 MB (R2 multipart). Same auth as the drop.

1. `POST /api/import/drop/start` with `x-file-name` (and `x-file-size`, to refuse an Excel or PDF
   file over 10 MB at once): the plan is checked as for the drop. Answers `{ "key", "uploadId",
   "plan": { "number", "plan", "connector", "target" }, "rules", "next", "retention" }`.
2. `PUT /api/import/drop/part?key=<key>&upload=<uploadId>&part=<n>` for every part, the part as
   the body with its `content-length`: part numbers 1 to 10,000, each at most 100 MB, every part
   but the last at least 5 MiB (5,242,880 bytes) and all but the last of one size (R2's rule). A
   part sent again replaces it. Answers `{ "key", "part", "size", "etag" }`; 400 `bad-part`, 411,
   413, 404 `no-upload` (another key or upload), 409 `not-uploading` (completed or aborted).
3. `POST /api/import/drop/complete?key=<key>&upload=<uploadId>`: the parts are checked (400
   `bad-parts` names a missing part or a part of another size; the upload stays open to send it),
   put together, and the file imported as by the drop; the same answer.
4. `POST /api/import/drop/abort?key=<key>&upload=<uploadId>`: the upload given up, its parts
   deleted: `{ "ok": true, "aborted": true, "key" }`.

The monitor's file drop sends a file over 100 MB this way by itself, in parts of 64 MiB.

### Retention and retry (order 202)
Keys: `drops/<YYYY-MM-DD>/<HHMMSS>-<plan>-<id>/<file name>` (UTC, the name kept to letters,
digits, `.`, `_` and `-`). A drop is **deleted as soon as its import finished ok**. Any other
(refused, failed, cut off) is **kept 7 days** for a retry: the bucket's lifecycle rule deletes
every object 7 days after it was stored, and aborts a part-wise upload not completed within 1 day.

- `POST /api/import/drop/retry?key=<key>`: a kept drop imported again from its stored copy (the
  plan as the sheet has it now), with the drop's answer. 409 `imported` when it was imported ok
  (and deleted), 409 `busy` while it is being imported, 410 `gone` when the lifecycle rule removed
  it. A run cut off by the Worker's limits may be retried after 15 minutes.
- `GET /api/import/drops`: the drops of the last 7 days, newest first (at most 50), `{ "retention":
  { "keptDays": 7, "rule" }, "limits": { "request", "partMin", "parts", "whole" }, "items": [
  { "key", "name", "plan", "size", "parts", "state", "at", "kept", "keptUntil", "keptDays", "tries" } ] }`;
  `state` is `uploading`, `stored`, `importing`, `deleted`, `kept`, `aborted` or `gone`.
- `GET /api/import/runs`: a run from a dropped file has `drop` (as in `items` above), so the
  monitor's recent imports show its size and offer a retry while it is kept.

### `POST /api/import/plans/run?plan={name}`
Runs one plan of the sheet now, also an inactive one (same auth). Answers the run: `{ "ok",
"plan", "feed", "summary", "title", "path", "url", "steps", "totalMs", "at", "by", "error" }`, 200
or 502 when the source failed or the file was refused; 404 for a plan the sheet does not have.

## Import Center data (order 162)

What the Import Center's plans write (docs/feeds.md). Public, read-only, cached 60 s.

### `GET /api/vendors`
The market data vendor list: `{ "counts": { "vendors", "named", "fromMaster", "fromPublic",
"products", "pairs", "contracts" }, "products": [ { "id", "name", "sort", "family", "access",
"vendors" } ], "vendors": [ { "id", "name", "nameSource", "slug", "match", "reason", "street",
"city", "country", "url", "phone", "fax", "source", "contracts": [number], "products": [id] } ],
"sources": { "names": { "source", "read" }, "files": [ { "plan", "table", "file", "at", "rows" } ]
}, "meta" }`. Products in the file's order with their vendor counts; vendors A to Z, numbers
without a name after them.

Where a vendor's name comes from (`nameSource`, since order 198):

- `master`: the vendor master (plan 187) has the number; name, address, `url`, `phone`, `fax`
  and `contracts` come from it. A vendor of the master without products is listed with an empty
  `products`, as the public vendor list does.
- `public`: the master lacks the number, and its product set matches exactly one public vendor of
  Market Data + Services (`match` `exact`); the name and address come from that vendor's page.
- `none`: neither; `name` is null and `reason` says why (`ambiguous`, `shared`, `none`,
  `unknown-product`).

`source` is the matching public vendor page, when there is one. `fromMaster` and `fromPublic`
count the names by where they come from; `contracts` counts the master's contract numbers.

### `GET /api/vendors/{id}`
One vendor by number or slug, with the same fields, its products by name and its contracts; 404
for a number the list does not hold.

### `GET /api/suspensions`
`{ "date", "rows": [ { "nr", "isin", "name", "segment", "type", "request" } ], "notices": [ {
"date", "seq", "file", "path", "url", "rows" } ], "pdf": { "url", "date", "read", "size",
"source" } | null, "meta" }`. `rows`: the current suspensions (the latest day's files, an ISIN
once); `notices`: the last 20 notice pages; `pdf`: the public daily notice, kept as it is, served at
`https://deutsche-boerse.goeslive.today/dbg-de/feeds/dokumente/sus-announcement.pdf`.

## Audit trail

Who previewed, published, unpublished, reindexed or synced code, on which page of which brand,
and when: the admin service's log of each site (`GET https://admin.hlx.page/log/moved-permanently/{site}/main`),
read with one site key each (role `author`, the lowest role with `log:read`; Worker secrets
`LOG_KEY_COM`, `LOG_KEY_EUREX`, 30 days). Reads and IP addresses are left out; refused attempts
stay in. Code: `tools/workers/dbg-edge/src/audit.js`.

### `GET /api/import/audit?since=24h&path=&user=&action=&limit=200`
Same auth as the imports. `since`: `30m`, `24h`, `7d` (at most 7 days); `path`: a path prefix;
`action`: `preview`, `delete preview`, `publish`, `unpublish`, `index`, `unindex`, `code`,
`purge` or `config`; `limit` up to 1000. Answers `{ "since", "items": [ { "at", "site", "brand",
"action", "path", "user", "status", "ms" } ] }`, both brands merged, newest first.

The Worker's own previews and publishes of dbg-com (site key; the log shows `helix@adobe.com`,
env `AUDIT_KEY_USERS` to change that) carry where they came from, matched in D1 by path and time:
`"via": "four-eyes"` with `requestedBy` and `approvedBy` (an approved request decided within 2 min
of the entry), `"via": "schedule"` with `scheduledAt` (a schedule row done within 2 min), or
`"via": "import"` with `feed`, `plan` (plan runs) and `startedBy` (an import run from 30 s before
its start to 2 min after its end). `user` stays as logged; `user=` matches part of an address in
any case (`benp` finds benp@adobe.com) and also finds `requestedBy`, `approvedBy` and `startedBy`;
the change log's "Person" field sends it. One D1 batch per request, bounded by `since`.

### Four-eyes publishing: `/api/import/approvals`
Same auth as the imports. An editor asks for a previewed group page (`/dbg-de/...`, `/dbg-en/...`)
to be published; a second person approves it and the Worker publishes the page with the site key.
Code: `tools/workers/dbg-edge/src/approvals.js`, state in D1 `dbg-import`, table `approvals`.

- `GET /api/import/approvals?status=` (`pending`, `approved`, `rejected`, `stale`, `failed`):
  `{ "me", "canDecide", "approvers", "items": [ { "id", "path", "url", "note", "requestedBy",
  "requestedAt", "previewModified", "status", "decidedBy", "decidedAt", "decisionNote",
  "publishStatus", "publishAt", "publishedAt", "fromSheet", "sheetPreviewedBy", "pagePreviewedBy",
  "requesterNote", "requesterMissing", "requesterProblem" } ] }`, newest first, at most 100.
- `POST /api/import/approvals` with `{ "path", "note" }`: 201 `{ "item" }`, a pending request with
  the time the page was last previewed. 400 `bad-path`, 404 `not-previewed` (preview it first),
  409 `pending` (one open request per page). An open request for an older preview of the page
  turns `stale` (decided by `system`) and the new request is taken. With the import token,
  `requestedBy` may name a demo editor; a signed-in user is always the requester.
- `POST /api/import/approvals/decide` with `{ "id", "decision": "approve" | "reject", "note" }`:
  200 `{ "item" }`. Refused with 403 `person-required` (the import token never decides),
  403 `not-approver` (not in `APPROVERS`, the comma-separated list in `wrangler.toml`; without
  it any signed-in person), 403 `four-eyes` (the requester; for a request from the sheet also
  whoever previewed the sheet or the page), 404 `not-found`, 409 `decided`, 409 `no-requester`
  (approving a sheet request whose requester the admin log cannot name yet).
  Approving checks the preview time again: when the page was previewed after the request, the
  request turns `stale` and nothing is published (409 `changed`), so what goes live is what was
  approved. A publish the admin service refuses is kept as `failed` with its status (502).

Editors can still publish directly in DA as long as their role in the site configuration allows
it; for enforced four-eyes publishing, editors get a role without publish rights and only the
Worker's site key publishes.

Since order 83 a request may name a time: `POST /api/import/approvals` `{ path, note, at }` with
`at` as Frankfurt `YYYY-MM-DD HH:MM` or ISO with a zone, in the future (else 400 `bad-time`).
Approved before its time it becomes `scheduled` and is published by the cron at the time (see
Scheduled publishing); items carry `publishAt` and, once published, `publishedAt`. The page shows
the time field "Veröffentlichen am" and the status "Freigegeben, geplant".

## Page archive

The same cron copies every new published version of the group site's pages (the live query index
decides: a page whose `lastModified` is newer than its last copy), at most 20 per run, oldest first,
into D1. The index's `lastModified` is when the content was last previewed, so a version is valid
from when it was published (the admin service's `live.lastModified`, read with the site key) until
the next version; when the admin service does not answer, from the preview time. The query index keeps a row
unchanged when only the body of a page changed, so each run also asks 30 of the archived pages in
turn for their live `last-modified` (HEAD); an edit is copied within about four minutes. A page the
Worker publishes itself (schedule, four-eyes approval) is copied at once. A version is the page's
title and `<main>`: a change only in the head the code puts around it (a code push) is no new
version, and the list shows one entry per publish time (the newest copy). Status pages, `/drafts/`
and `/library/` are left out. Code, styles and fragments are not archived: an archived page renders
with today's code. Code: `tools/workers/dbg-edge/src/archive.js`.

### `GET /api/archive?path={path}`
The versions of a page, newest first: `{ "path", "items": [ { "id", "title", "validFrom",
"capturedAt", "sha", "url" } ] }`. `url` shows that version.

### `GET /api/archive?path={path}&at={ISO time}`
The version valid at that time: `{ "path", "at", "version": { ... } }`; 404 when the archive has no
version of the page that early, 400 for a time that is not ISO.

### `GET /_archive/{id}{path}`
The archived page with a yellow notice on top ("Archiv: diese Seite, wie sie ab … veröffentlicht
war") and a link to the current version. Never indexed.

## Dark site

A stripped-down crisis page that replaces a brand's public pages during an incident (order 83;
`tools/workers/dbg-edge/src/darksite.js`, runbook in `docs/demo-day.md`).

- Content: the DA documents `/dbg-de/darksite` and `/dbg-en/darksite` (dbg-com) and
  `/ex-en/darksite` (dbg-eurex): logo, a short notice, contact and press contact, links to the
  investor announcements on www. The cron keeps a copy of each in D1 (`darksite_copies`: the
  document's text without scripts, frames, media or metadata, and the brand logo), refreshed when
  older than 10 minutes, from the published page on aem.live only (never the preview: since
  order 87). The dark-site pages are left out of the query indexes (`helix-query.yaml`) and the
  site search.
- The answer: a standalone HTML page (inline style and logo, nothing loaded from aem.live, our
  APIs or third parties) in the visitor's language (the path's, else `Accept-Language`; Eurex in
  English), status 200, `cache-control: no-store`, `x-darksite: on` (switched) or `origin`
  (aem.live failed). Only pages are replaced (GET/HEAD, no file extension or `.html`): `/api/*`,
  `/migration-status*`, the sign-in, `/_archive`, `/_overlay`, `.plain.html` fragments, code and
  media keep working.
- Manual switch: the DA sheet `/darksite` (env `DARKSITE_SHEET`, the published sheet on aem.live:
  a switch needs publish rights, since order 87), one row per
  brand with the columns `brand` (dbg or eurex), `darksite` (on/off, also an/aus, ja/nein) and
  `message` (optional, shown at the top). Read at most every 30 s by each Worker instance, so
  pages switch within about 40 s after publishing, either way; until then a reload can still show
  the other state (instances with the old sheet cached). `/api/darksite` shows the new state
  sooner.
- Automatic switch: a page request that fails at aem.live, gets a 5xx or no answer within
  `ORIGIN_TIMEOUT_MS` (8 s) answers with the copy. Code and media then answer 502.

Since order 129 `GET /api/darksite` reads the sheet and both D1 tables at once, without setting
up the tables on a read (the switch and the cron do that), and keeps its answer 30 s in the
location's Cache API (`Cache-Control: public, max-age=30`; the switch clears it). It had answered
in 644 ms (median, round 14 of the tech guide, Frankfurt, right after a deploy): every request read
the sheet, created the tables when an instance was new and queried D1, one step after the other.

### `GET /api/darksite`
Public, nothing secret: `{ "brands": { "dbg": { "on", "source": "sheet"|"webhook"|null, "message",
"since" }, "eurex": … }, "copies": [{ "brand", "lang", "title", "source": "live",
"fetchedAt", "bytes" }] }`.

### `POST /api/darksite/switch?brand=dbg|eurex|all[&state=off]`
The webhook for a monitoring alert (for example a Cloudflare DDoS notification). The token
(`DARKSITE_TOKEN` if set, else the import token) in `Authorization: Bearer …` or in
`cf-webhook-auth` (the secret header of Cloudflare webhook destinations). The body (an alert's
JSON) is kept as a note, 300 characters. Default `state=on`; the way back is the same call with
`state=off`. A switch by webhook stays on until switched off this way, whatever the sheet says.
Answers `{ "ok", "state", "brands" }`; 401 without the token, 400 for an unknown brand.

## Rate limits

Since order 96 the public APIs are protected against hammering with the Workers Rate Limiting
binding (`tools/workers/dbg-edge/src/ratelimit.js`, bindings `RL_*` in `wrangler.toml`). Counters
are per client address (an IPv6 client by its /64 network) and route group, per Cloudflare
location, in 60 s:

| Group | Routes | Units per minute | What a unit is |
|---|---|---|---|
| `graphql` | `/api/graphql` | 1,200 | the query's cost (each root field 1 plus its `limit`, at least 1) |
| `search` | `/api/instruments/search` | 600 | a request |
| `news` | `/api/news`, `/api/news.rss` | 600 | a request |
| `content` | `/api/content/*`, `/api/search-index.json` | 600 | a request |
| `other` | every other `/api/*` (market data, `/api/graphql/schema`, `/api/darksite`, …) | 1,200 | a request |

Why these numbers: a conference Wi-Fi puts a whole audience behind one address, the market blocks
poll, and the product search answers while typing. A demo page with the three GraphQL examples
costs 12 units, so 100 page loads a minute fit, and so do two queries of the highest cost, 500. The
readiness check sends one request every 2.1 s (under 30 a minute). A loop that hammers one group
gets 429s within seconds.

Over the limit: HTTP 429, `retry-after: 60` (exposed to browsers), `cache-control: no-store` and
`{ "error": "rate-limited", "message": "Too many graphql requests from your address: try again in
60 s" }`. The other groups still answer. Never limited: pages, preflights (`OPTIONS`), the dark-site
webhook `/api/darksite/switch`, requests with the import token, and signed-in approvers
(`APPROVERS`). When the binding is missing (unit tests, local) or fails, the request is answered:
the limiter never takes the APIs down. The counts are eventually consistent: each Cloudflare
machine checks its own count and shares it in the background. On one connection (a browser, a
client with keep-alive) the 429s start at once, one request late at most; a burst that opens a new
connection per request is spread over many machines and passes the limit for a while (measured
on 1 Dec 2026: 85 such requests, up to 15,000 units in 28 s, all answered). A temporary probe
binding (5 units in 10 s, removed again) showed that the weight counts: cost-3 requests on one
connection, 2 passed and the 3rd got 429; cost-1 requests, 6 passed and the 7th got 429. Every counted API answer carries
`x-rate-limit: <group>; cost=<units>; <state>` (`counted`, `over`, `exempt`, `no-binding`,
`failed:<error>`), e.g. `graphql; cost=21; counted`: what a query costs, and whether the limiter
works, without a burst. Tests:
`test/dbg-edge-ratelimit.test.mjs`.

## Security headers

The Worker adds to what Edge Delivery sends (its HSTS `max-age=31557600` and its nonce CSP stay
unchanged): `X-Content-Type-Options: nosniff` on every answer; on HTML `Referrer-Policy:
strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, a second CSP
`frame-ancestors 'self' https://main--{site}--moved-permanently.aem.page https://main--{site}--moved-permanently.aem.live`
(the page archive block frames the brand host, also on the site's previews) and a
`Permissions-Policy` that turns off camera, microphone, geolocation, payment, USB, serial, HID,
MIDI, motion sensors, display capture, wake lock, idle detection and XR. Plain HTTP is redirected
to HTTPS on the same host. HSTS keeps no `includeSubDomains`: not every goeslive.today subdomain
can be confirmed to be HTTPS. The sign-in cookies are `Secure; HttpOnly; SameSite=Lax` (Lax, as the
sign-in returns from adobelogin.com). Code: `tools/workers/dbg-edge/src/security.js`.

## Demo readiness check

For the day itself (warming the caches, sign-ins, what to do when a check fails): [docs/demo-day.md](../demo-day.md).

One command, from the repository root, with Node 18 or later and nothing to install:

```sh
node tools/smoke/demo-check.mjs
```

It checks the live parts the demo needs, one spaced request after the other (`--gap 400` ms) with a
short timeout each (`--timeout 10000` ms), and prints one line per check (`OK`, `WARN` or `FAIL`,
the time it took, what it saw), then a summary: 114 checks against the two brand hosts, the headless example and the size-S demo site. The
exit code is 1 when any check failed. GitHub Actions runs it by itself (workflow "Demo
readiness check", `.github/workflows/demo-check.yaml`): every 6 hours at 00:17, 06:17, 12:17 and
18:17 UTC, 90 s after every successful "Deploy dbg-edge", and by hand; the job summary lists the
lines, and a `FAIL` fails the job.

**Runs after a deploy are reliable; scheduled runs are best effort.** The run after each deploy
comes reliably: GitHub starts it when the deploy run ends. The scheduled runs of this repository
fire irregularly, or not at all. On 2 Dec 2026 the 6-hourly readiness check had run once, and the
30-minute Status watch had not run yet. Treat the schedules as a bonus, not as monitoring you can
count on; how to make them reliable is Ben's decision.

- Pages answer 200 with `<main>` and noindex: group home DE and EN, Eurex home, and the demo pages
  (market data, product search, content as API, page archive, scheduled publishing, A/B test,
  audiences, investor relations, the company pages, a feed page). The demo script itself is
  behind the Adobe sign-in, so the list is fixed in the script, taken from this file and the
  demo pages.
- The interfaces: a word and an ISIN search, the Eurex futures FDAX, FESX, FGBL and, since order
  164, FBEU, each by its own trading hours (Monday to Friday except Eurex holidays, CET: FDAX, FESX
  and FGBL 01:10-22:00, FBEU 08:00-19:00). Rules of the quote age:
  - **Day session** (from 08:00): fresh up to 35 minutes old (15 delay + 20).
  - **Before 08:00:** up to 60 minutes (15 + 45), because www's delayed order book changes only
    when an order changes; on 3 Dec 2026 at 03:00-03:20 CET it was 15-24 minutes old, once 42.
  - **Outside the hours:** a quote from anywhere in the last session counts. FBEU's book changes
    rarely: on 2 Dec its last change was at 17:26, the close at 19:00.
  - **A thin market (since order 173, FBEU only):** with the market open, a quote from today or
    the last session is `OK` with "www shows no FBEU order change since …". On 3 Dec at 09:57 CET
    www's own order book fragment still said 17:26 of the evening before, with the same rows as our
    copy: www's state, not a lag of ours. A quote from before the last session still warns.
  - Older quotes are `WARN`, and each line names its rule. Then the DAX snapshot, news from every
  source, RSS as valid RSS 2.0, the archive of `/dbg-de/demo/geplante-veroeffentlichung`, content
  as JSON, and the query index of each site (at least 150 group and 25 Eurex pages).
- Since order 161, import plans: `/api/status` `importPlans` shows the runner read
  `/import-plans` within the last 5 minutes (rows read, active), and the four connectors are
  registered; invalid rows WARN.
- Since order 161, Eurex products: `/api/instruments/search?venue=Eurex` counts at least 3,000.
- Since order 175, the change feed's log read: `/api/status` `changesLog` shows the cron's last
  full admin log read reaching the whole 24-hour window; WARN from 8 of its 10 pages, FAIL when cut
  (on 3 Dec 2026 during plan 9600's backfill: dbg-com 3 pages, dbg-eurex 2, 1,000 entries a page).
- Since order 167, IR announcements: plan 9600 ran in the last hour, with details copied N of M
  (WARN during the pilot and the backfill, FAIL when www stopped it, with www's answer); and the
  newest item of each IR list (DE and EN) has `showcaseUrl`.
- Since order 162, vendor list: `/api/vendors` holds at least 100 vendors once plans 367 and 250
  have read their files, with how many are named (order 198: how many from the vendor master and
  how many from the public vendor list); WARN before the first drop.
- Since order 162, suspensions: `/api/suspensions` answers the current list with its date and
  the daily notice PDF with its date; WARN before the first suspension file and when the PDF was
  read more than 4 days ago.
- Since order 158, IR depth: `/api/news?source=dbg-ad-hoc&lang=de&limit=300` holds at least as
  many entries as www's German ad-hoc list shows at check time (one request to www with a
  browser's agent). If www does not answer or refuses, the floor is 40. WARN when www lists more
  than 300.
- Since order 158, search paging: two pages of 20 of `/api/search?q=clearing&lang=de` equal the
  first 40 of one page of 50, with the same total.
- Since order 154, the site search over the page text: `/api/search?q=PricewaterhouseCoopers&lang=en`
  finds `/dbg-en/investor-relations/corporate-governance/auditor` (the word is only in its text)
  with a snippet; WARN while the backfill has not reached every page, FAIL without any page text.
- Since order 149, German Eurex:
  - the Eurex language map has rows;
  - its first `/ex-de` page answers `/api/content` with lang de and its English alternate;
  - the query index has at least 50 `/ex-de` pages, all lang de;
  - the sitemap lists every pair with its alternates and no nav or footer fragments.
- Since order 145, the version: `/api/version` names the commit that is serving. After a deploy,
  the workflow passes that deploy's commit (`DEMO_CHECK_EXPECT_COMMIT`) and its end
  (`DEMO_CHECK_DEPLOY_FINISHED`):
  - that commit is `OK`;
  - another commit deployed after that deploy ended is a `WARN` (a newer deploy is live);
  - anything else is a `FAIL`: the deploy did not go out.

  By hand or on the schedule, the line says what is serving.
- Since order 144, the Service Status: `/api/service-status?lang=en` answers Reports, Systems and
  Interfaces, Reports and Systems with tables (one tab missing is a `WARN`).
- Since order 139, the size-S demo site dbg-s-demo (`--s-demo`, default
  https://main--dbg-s-demo--moved-permanently.aem.live): its home, `/landing` and `/article` answer
  200 with `<main>` and noindex (header or meta). Only read, never changed.
- Since order 138, the Eurex alternates: the first `/ex-de` pair of the Eurex language map carries
  `hreflang` de, en and x-default (the English page) on both pages; skipped (`OK`, "skipped: no
  /ex-de pair …") while the map has none.
- Since order 134, the language alternates: `/dbg-de/ueber-uns` and `/dbg-en/about-us` both carry
  `hreflang` de, en and x-default to the pair in the served head.
- Since order 132, the SBOMs: `/api/sbom` lists the three files (with an ETag), and
  `/api/sbom/nextjs-headless.json` is CycloneDX JSON with components and its source hash.
- Since order 129, the Eurex product sheet: `/data/eurex-products` on dbg-eurex gives at least 4
  valid products (the Worker's own row check), and `/api/market/eurex/futures/FBEU` answers with rows.
- Since order 125, the public copies: `/api/docs` (HTML with an ETag that answers 304),
  `/api/docs.md`, `/api/types/api.d.ts` and `graphql.d.ts`, and `/api/examples/nextjs` with one of
  its files.
- Since order 116, tonight's additions: the headless example (`--nextjs`, default
  https://dbg-nextjs.goeslive.today) answers 200 with noindex and its security headers (CSP with
  script hashes, HSTS, frame-ancestors); GraphQL `page(path: "/dbg-en/about-us/deutsche-boerse-group")
  { content }` answers items with structured blocks at cost 11 (`x-rate-limit`); `/api/changes`
  answers a second request 3 s later fast. Since order 144 that is either the cron's copy
  (`x-changes-age` present and at most 180 s, at any duration) or the cache (at most 250 ms). A
  slow second answer from another Cloudflare location, per `cf-ray`, is a `WARN`;
  `/api/news?source=dbg-press&lang=en&limit=50` answers more than 10 items with `total`, `more`
  and `showcaseUrl`.
- A/B and audiences: the `?experiment=` and `?audience=` links on `/dbg-de/demo/ab-test` and
  `/dbg-de/demo/zielgruppen` are resolved from the page metadata as the experimentation plugin
  does it, and each variant document must answer and differ from the page (the swap itself runs
  in the browser and is not executed).
- The gate: `/migration-status` and `/migration-status/import-center` on both hosts redirect to
  the Adobe sign-in; the import API answers 401 without a sign-in. With the import token in the
  environment (`DEMO_CHECK_IMPORT_TOKEN=… node tools/smoke/demo-check.mjs`) it also reads the
  latest import runs and checks that the change log shows the schedule runs of
  `/dbg-de/demo/geplante-veroeffentlichung` (via `schedule`); without it that line says skipped.
- Since order 43: the security headers on an HTML page of each host, plain `http://` redirected
  to `https://` on the same host with path and query; the RSS feed in German (German title,
  `de-DE`) and English (`en`), and `/dbg-de/media` and `/dbg-en/media` with the feed of their
  language (the news-feed block adds the link in the browser: the check reads the block, its
  code and the feed); no two archive versions with the same `validFrom`, and the archive page
  with `?path=`; the Eurex product search band (`aside-first` section) and the DAX page's
  `column-line` charts; the English glossary and audio pages (`WARN`, not `FAIL`, while they are
  not published).
- Since order 49: the English demo pages (`/dbg-en/product-search`, `/dbg-en/market-data`,
  `/dbg-en/content-as-api`) with 200, noindex and English as the page language, the English nav's
  Name/ISIN/WKN field pointing to `/dbg-en/product-search`, the three pairs in `/language-map`,
  and the UK date style of English source lines (the date itself shows in the browser only: the
  check reads the served `scripts/api.js`).
- Since order 56: the header and footer keep visitors on the showcase. In `/nav`, `/dbg-en/nav`,
  `/footer` and `/dbg-en/footer` of the group and `/nav` and `/footer` of Eurex, a link to
  `www.deutsche-boerse.com/dbg-de|dbg-en/…` or `www.eurex.com/ex-en/…` whose page the showcase
  has (in the group or Eurex query index) is a FAIL ("nav links www although the showcase has the
  page"). Since order 76 links to pages kept on www on purpose, listed by brand with a reason per
  group in `tools/smoke/kept-on-www.mjs` (built from the live nav and footer on 1 Dec 2026), are
  OK; a www link that is neither on the showcase nor on that list is a WARN, so a new one shows
  up. Each page counts once per document.
- Since order 60, with the import token only: the instrument import refuses a file whose one row
  has an ISIN that can never be valid (400 `bad-feed`, row 2); a refused file writes nothing and
  records no run, so the check costs no writes. Without the token the line says "skipped".
- Since order 68: the live IR lists. `/api/news` for `dbg-ad-hoc`, `dbg-voting-rights` and
  `dbg-regulatory`, each in German and English, answers with entries (source, title, link and
  date; the line says so when it is the last good answer while www is down), and their six list
  pages on the brand host answer 200 with noindex.

- Since order 83: the dark site is off for both brands (FAIL when on, naming the sheet or the
  webhook), and a copy of each dark-site document is there (FAIL when missing, WARN when older than
  30 minutes: the cron is not refreshing), from one request to `GET /api/darksite`.

Other hosts: `--group https://… --eurex https://…`. Helpers and their tests:
`tools/smoke/checks.mjs`, `test/smoke-checks.test.mjs`, `test/smoke-www-links.test.mjs`.

## Lighthouse in CI

Since order 99 the workflow "Lighthouse" (`.github/workflows/lighthouse.yaml`) runs after every
successful Build on main (and by hand): Lighthouse 13.6.0, pinned (the version PageSpeed Insights
used on 1 Dec 2026), mobile, 3 runs per page, the median per category, on 4 group pages (home DE,
Investor Relations, a press release, the instrument search) and 4 Eurex pages (home, DAX Futures
with live prices, news, About us) on aem.live. The job summary has one table row per page; the job
fails only under performance 85, accessibility 95 or best practices 90 (SEO is shown only: the
showcase is noindex on purpose). One named exception instead of a lower bar: on Investor
Relations, best practices leaves out the `deprecations` audit when everything it reports is EQS's
unload listener (`charts3.equitystory.com`, the share-price frame; see docs/demo-day.md); any other
deprecation counts. At most one run at a time: a newer Build cancels the older run. Pages,
thresholds and the exception: `tools/lighthouse/scores.mjs` (tests: `test/lighthouse-ci.test.mjs`);
locally `node tools/lighthouse/ci.mjs [--runs 1] [--only "Investor Relations"]` with Chrome.

Since order 102 the same workflow has a second job, **`axe`**: axe-core 4.14.1 (pinned, with
puppeteer-core 25.19.0, installed by the job) on the 8 Lighthouse pages plus an IR list
(ad-hoc announcements), the GraphQL demo, a Eurex product page with tabs (Euro-Bund Futures) and
the media library carousel, desktop 1280 px, after the blocks have loaded and the page was
scrolled (lazy frames). It fails on any serious or critical violation of our markup; frames are
checked one by one, and the only exceptions are named third-party frames: EQS (`equitystory.com`)
and YouTube. Any other frame, also on our own hosts, fails. Code: `tools/a11y/axe-report.mjs`
(pages, exceptions, classification; tests `test/a11y-axe.test.mjs`) and `tools/a11y/axe.mjs`;
locally `A11Y_MODULES=<dir> CHROME_PATH=<chrome> node tools/a11y/axe.mjs [--only "<page>"]` after
`npm install --no-save --prefix <dir> axe-core@4.14.1 puppeteer-core@25.19.0`.

## Nightly content health

Since order 102 the workflow "Nightly content health" (`.github/workflows/nightly-health.yaml`,
02:30 CET, and by hand) walks every page of both sites' query indexes on aem.live (539 on 1 Dec
2026), one request at a time and at least 250 ms apart, and checks per page: 200, exactly one h1,
no `about:error`, no images or media from www.deutsche-boerse.com or www.eurex.com (also
without `www.`; `img`,
`source`, `video`, `audio`, posters, CSS backgrounds and the share image `og:image`; links to www
pages and documents are fine), the language the page gets matches its folder, and every internal
link of the main area resolves (HEAD, GET where HEAD is refused; each link once across all pages;
links to the brand hosts' Worker routes `/api/*`, `/_*` are checked there, all others on aem.live).
The job summary has the counts per check, the failing pages with the reason and the broken links
with the pages that link them; the full report is the artifact `health-report` (30 days). It
fails only when something is broken; redirects are noted. Code: `tools/health/checks.mjs` (tests
`test/health-checks.test.mjs`) and `tools/health/nightly.mjs`; locally
`node tools/health/nightly.mjs [--limit 20]`. What to do when it fails: docs/demo-day.md, "Checks
that run by themselves".

Alerts (since order 135): a failed *scheduled* run of this workflow (either job), of the Demo
readiness check or, since order 141, of the Status watch (every 30 minutes, see Status) opens, or comments on, the issue "Scheduled check failed: <workflow>" (label
`monitoring`) with the run, the Frankfurt time and the failing checks by name, redacted (no
tokens, e-mail addresses or private hosts). The next scheduled run that passes closes it. Runs
started by hand, by a push or after a deploy never report. Only the report job may write issues
(`issues: write`); there are no secrets and no external services. A dispatch with
`simulate_failure` tests it. Code: `tools/alerts/` (tests `test/alerts.test.mjs`); details in
docs/demo-day.md.

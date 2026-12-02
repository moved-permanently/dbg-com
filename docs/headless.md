# A headless example: the showcase's content in another frontend

Since order 107, `examples/nextjs-headless/` is a small Next.js app (Next.js 16.4.6, React
19.3.1, pinned exactly, its own `package.json` and lockfile; App Router, static export) that reads
**only the showcase's public API**: no access to Document Authoring, no token, no second content
source. Since order 108 it is hosted as its own Cloudflare Worker, **dbg-nextjs**, an assets-only
Worker serving the static export, on its workers.dev address and on dbg-nextjs.goeslive.today
(a custom domain attached through the Cloudflare API, below).

## What it shows

| Page of the example | Built from |
|---|---|
| `/press/en/`, `/press/de/` | GraphQL `news(source: DBG_PRESS, lang: EN \| DE)`: date, title, link (to the showcase's own copy where it has one, since order 111) |
| `/instrument/DE0005810055/` | GraphQL `instrument(isin: …)`: the reference data of one instrument |
| `/page-json/` | GraphQL `page(path: "/dbg-en/about-us/deutsche-boerse-group") { content }` (since order 111; before, `/api/content/…`): the published company page |

Since order 111 the example needs **one API, GraphQL**. The page renders headings, paragraphs (with links), lists and images of the default
content the same way. Since order 116 the card-like blocks (cards, teaser, teaser-grid, columns)
come from their **structured form** (GraphQL `form` and `entries { title text image link }`, see
docs/api/README.md, "Structured blocks") as a grid of cards, with no knowledge of their cell
layout; lightbox-image is still read from its cells; every other block (breadcrumb, sub-navigation, video, …) is a plain box with the block's
name. Nothing is passed through as raw HTML: the mapping (`lib/map.mjs`) turns the page HTML into
plain nodes first, so scripts, frames and unknown markup cannot get in. The mapping functions are
tested with `node --test` (`test/map.test.mjs`, `npm test` in the folder); they are not part of the
repository's own `npm test` or lint, and the folder is not served by the code bus (`.hlxignore`).

At build time the example reads the API four times (two press lists, one instrument, one page),
all GraphQL, one request at a time at least 500 ms apart, with one retry after 2 s (or
`Retry-After`) on a network error, 429 or 5xx (`lib/api.mjs`). Each GraphQL request counts with
its cost against the rate limit (docs/api/README.md): the two press lists 21 each, the instrument
1 and the page with its content 11, so 54 of the `graphql` group's 1,200 units a minute.

## Two ways to read a page

Both exist, and both answer the same content, read from the same published page:

| | GraphQL `page(path:) { content { … } }` | `GET /api/content/{path}` |
|---|---|---|
| Shape | flat: `items` (default content and blocks, each with its `section`), a block's `cells` with `row` and `column` | nested: `sections[].content[]`, a block's `rows[][]` |
| Fragments | sanitized HTML (`html`: text markup, links, images, absolute URLs only) and plain text (`text`) | the page's HTML as published (absolute URLs) |
| Images | objects `{ src alt width height }`, `src` on the brand host | inside the HTML (`<picture>`) |
| Fields | only what the query asks for, with the page's index data (`date`, `type`) in the same answer | everything, always |
| Cost | 11 in the `graphql` rate-limit group; only on `page(path:)`, not for each page of `pages` | 1 in the `content` group |
| Caching | a GET query: as long as the routes it used (60 s); POST not at all | 60 s |

GraphQL suits a frontend that already reads lists from GraphQL (one API, one client); the route
suits a simple fetch or a frontend that wants the page's HTML unchanged. `/api/content` stays as
it is. The example keeps `contentView` (the mapping of the route's JSON, tested) next to
`pageView` (the GraphQL one): both give the same view.

Since order 121 the data layer (`lib/map.mjs`) names the API's answers with the generated types
of `examples/types/` (JSDoc), and the workflow "API types (drift check)" runs `tsc --checkJs`
over it, so an API change that breaks the example fails there.

## Run it locally

(The same as the deploy does, without the deploy.)

```sh
cd examples/nextjs-headless
npm ci
npm test          # the mapping functions
npm run build     # next build: writes the static site to out/
npx serve out     # then open http://localhost:3000
```

The build, measured on 1 Dec 2026: 980 KB in `out/`, 41 files, 8 HTML
pages; 600 KB of it is Next.js's JavaScript in `out/_next/`, which a page this simple does not
need (the pages also read fine with JavaScript off).

CI: the workflow "Deploy dbg-nextjs (headless example)" (`.github/workflows/headless-example.yaml`)
runs `npm ci`, `npm test` and `npm run build` in the folder and deploys the result (below).

## Hosting: the dbg-nextjs Worker

- **What runs**: `examples/nextjs-headless/wrangler.toml` defines the Worker `dbg-nextjs` with
  static assets only (`[assets] directory = "./out"`, no script): the files of the export, an
  address without a file answers `404.html` with status 404 (`not_found_handling = "404-page"`),
  `/press/en` and `/press/en/` both answer the page (`html_handling = "auto-trailing-slash"`).
  `out/_headers` (written after `next build` by `scripts/headers.mjs`, order 116; before, a
  static `public/_headers`) adds `X-Robots-Tag: noindex, nofollow` and the brand hosts' security
  headers to every answer: `Strict-Transport-Security: max-age=31557600`, `X-Content-Type-Options:
  nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, the same `Permissions-Policy`,
  `X-Frame-Options: DENY` and a `Content-Security-Policy` for a static export: `script-src 'self'`
  plus the SHA-256 hash of every inline script Next writes into the built pages (a static file
  cannot carry a per-request nonce; the hashes change with each build, so they are computed from
  `out/`), `style-src 'self' 'unsafe-inline'` (the layout's style and the 404 page's style
  attributes), images from the brand hosts, `connect-src 'self'`, Cloudflare Web Analytics (the
  zone injects its beacon into the custom domain's pages: `https://static.cloudflareinsights.com` in
  `script-src`, `https://cloudflareinsights.com` in `connect-src`; found on the live pages, where
  the first deploy blocked it), `object-src 'none'`,
  `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. One rule for every path:
  Cloudflare joins the values of matching rules with commas, which would make two policies of
  two CSPs. Not set: `require-trusted-types-for` (the brand hosts have it), because Next's chunk
  loader assigns script URLs without a Trusted Types policy. Code: `lib/headers.mjs` (tests
  `test/headers.test.mjs`); `robots.txt` says
  `Disallow: /` and every page has a noindex meta: it is a demo. The hostname is in neither the
  configuration nor the code: the custom domain dbg-nextjs.goeslive.today was attached through
  the Cloudflare API (`PUT /accounts/<id>/workers/domains`, 1 Dec 2026, 22:54 CET), not by the
  deploy, which never touches domains or DNS. Links into the showcase go to the brand host
  (deutsche-boerse.goeslive.today); the press items link to the showcase's own copy of a release
  where the API names one (`showcaseUrl`, marked "on the showcase"), else to
  www.deutsche-boerse.com.
- **How it is deployed**: the workflow "Deploy dbg-nextjs (headless example)"
  (`.github/workflows/headless-example.yaml`) runs `npm ci`, `npm test`, `npm run build` and, on
  main only, `wrangler deploy` with the same pinned wrangler (4.170.0), secret
  `CLOUDFLARE_API_TOKEN_BENPETER` and variable `CLOUDFLARE_ACCOUNT_ID_BENPETER` as dbg-edge. It
  then reads the workers.dev address from wrangler's output, checks `/`, `/press/en/`,
  `/robots.txt` (200) and a missing page (404), and writes them, the file count and the size to
  the job summary; the job fails when `/` does not answer 200. It runs on every push to main that
  changes the example or the workflow, by hand, and **daily at 04:20 UTC** (05:20 CET). One run at
  a time (a later one waits). It is kept apart from Build.
- **How fresh it is**: the pages are built from the API when the workflow runs, so the press list
  is as fresh as the last build (at most a day, or the last push); the instrument and the page
  likewise. For fresher pages: build more often, or rebuild when the publish event feed
  (`/api/changes`) shows a change.
- Other static hosts would serve `out/` as is (it is plain files).

## What the API made awkward (and what orders 108 and 111 fixed)

- **Two APIs for one site.** Lists (news, instruments, page index) are in GraphQL; a page's
  content was only in `/api/content/<path>`, so a frontend talked to both. *Fixed in order 111*:
  `page(path:) { content }` in GraphQL (above); the example reads GraphQL only.
- **Blocks arrive as HTML in table cells** (Document Authoring's model): there is no structured
  schema per block, so a frontend has to parse HTML and know each block's cell layout to render it;
  the example knew four blocks and showed the rest as named boxes. *Fixed in order 116* for the
  most used blocks: /api/content and GraphQL give them a structured form next to the cells (items,
  links, accordion, tabs, table, news-feed, video); the example renders its card-like blocks from it.
- **No language on most pages.** `lang` in the page JSON was `null` unless the page set it.
  *Fixed in order 108*: the API now fills it from the language folder (`/dbg-en/…` en).
- **Fewer news items than asked, silently.** `news(source: DBG_PRESS, limit: 20)` answers 10: the
  press list is read from www's first page only. *Fixed in order 108* as far as a client needs it:
  news answers say `total` (3,527 on www) and `more: true`, so a client can tell "cut off" from
  "that is all"; the example shows "10 of 3,527".
- **News links go to www**, not to the showcase's own press release pages, so a frontend cannot
  link inside the showcase without mapping the URLs itself. *Fixed in order 111*: news items (in
  `/api/news` and GraphQL) have `showcaseUrl`, the showcase's own copy on the brand host where the
  query index has it (on 1 Dec 2026: 6 of the 10 newest press releases in each language, 1 Eurex
  circular, 1 notification of major holdings, the 3 feed imports); the example links to it.
- **Instruments are reference data only**: no quote or price for a single instrument (only the DAX
  index and the Eurex futures have market data).
- **GraphQL `news(limit:)` was at most 50**, while `/api/news` answers the IR lists with up to 300.
  *Fixed in order 108*: up to 300 for the three IR sources in GraphQL too.

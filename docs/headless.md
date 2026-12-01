# A headless example: the showcase's content in another frontend

Since order 107, `examples/nextjs-headless/` is a small Next.js app (Next.js 16.4.6, React
19.3.1, pinned exactly, its own `package.json` and lockfile; App Router, static export) that reads
**only the showcase's public API**: no access to Document Authoring, no token, no second content
source. It is code that builds, not a hosted site.

## What it shows

| Page of the example | Built from |
|---|---|
| `/press/en/`, `/press/de/` | GraphQL `news(source: DBG_PRESS, lang: EN \| DE)`: date, title, link |
| `/instrument/DE0005810055/` | GraphQL `instrument(isin: …)`: the reference data of one instrument |
| `/page-json/` | `/api/content/dbg-en/about-us/deutsche-boerse-group`: the published company page |

The page from JSON renders headings, paragraphs (with links), lists and images of the default
content, and the cells of four simple blocks (teaser, cards, columns, lightbox-image) the same
way; every other block (breadcrumb, sub-navigation, video, …) is a plain box with the block's
name. Nothing is passed through as raw HTML: the mapping (`lib/map.mjs`) turns the page HTML into
plain nodes first, so scripts, frames and unknown markup cannot get in. The mapping functions are
tested with `node --test` (`test/map.test.mjs`, `npm test` in the folder); they are not part of the
repository's own `npm test` or lint, and the folder is not served by the code bus (`.hlxignore`).

At build time the example reads the API four times (two press lists, one instrument, one page),
one request at a time at least 500 ms apart, with one retry after 2 s (or `Retry-After`) on a
network error, 429 or 5xx (`lib/api.mjs`). Each GraphQL request counts with its cost against the
rate limit (docs/api/README.md): the two press lists 21 each and the instrument 1, so 43 of the
`graphql` group's 1,200 units a minute; the page counts 1 in the `content` group.

## Run it locally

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

CI: the workflow "Headless example" (`.github/workflows/headless-example.yaml`) runs `npm ci`,
`npm test` and `npm run build` in the folder on every push that changes it (and by hand) and
writes the size of `out/` to its job summary. It deploys nothing.

## What hosting it would take (not done)

- **Any static host**: `out/` is plain files (HTML, JavaScript, CSS) with `trailingSlash: true`
  (`/press/en/index.html`), so an object store with a CDN in front, GitHub Pages or any web server
  serves it as is. A rebuild is needed to pick up new content: on a schedule, or triggered by the
  publish event feed (`/api/changes`, docs/api/README.md) when a page or list changes.
- **A path on the existing Worker**, e.g. `/headless/` on the brand host: add the build's `out/`
  as static assets of dbg-edge (wrangler's `assets` setting), build it in the deploy workflow
  before `wrangler deploy` and let the Worker answer `/headless/*` from the assets before its other
  routes; `basePath: '/headless'` in `next.config.mjs`. That makes the deploy depend on the live
  API at build time, adds the export's size to every deploy, and needs a decision about caching
  and the rate limit for those pages.

## What the API made awkward

- **Two APIs for one site.** Lists (news, instruments, page index) are in GraphQL; a page's
  content is only in `/api/content/<path>`, so a frontend talks to both.
- **Blocks arrive as HTML in table cells** (Document Authoring's model): there is no structured
  schema per block, so a frontend has to parse HTML and know each block's cell layout to render it;
  the example knows four blocks and shows the rest as named boxes.
- **No language on most pages.** `lang` in the page JSON is `null` unless the page sets `lang`
  metadata; the example takes it from the path (`/dbg-en/…`).
- **Fewer news items than asked, silently.** `news(source: DBG_PRESS, limit: 20)` answers 10: the
  press list is read from www's first page only (the IR lists read further pages since order 105),
  and the answer does not say that more exist (no `total`, no `partial`).
- **News links go to www**, not to the showcase's own press release pages, so a frontend cannot
  link inside the showcase without mapping the URLs itself.
- **Instruments are reference data only**: no quote or price for a single instrument (only the DAX
  index and the Eurex futures have market data).
- **GraphQL `news(limit:)` is at most 50**, while `/api/news` answers the IR lists with up to 300.

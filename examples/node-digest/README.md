# Node.js example: a digest from the public API

A plain Node.js 24 script with **no dependencies** (Node's own `fetch`, `node:fs`, `node:test`). It
reads the public API of the Deutsche Börse Group showcase (https://deutsche-boerse.goeslive.today)
and writes a digest of it, as a CSV file and as a static HTML page. It shows a backend team what
"no backend coding" means here: the API is public, documented (`/api/docs`, `/api/openapi.json`)
and typed (`examples/types`). The Next.js example (`examples/nextjs-headless`) does the same for a
frontend.

It makes three requests, one after the other:

| What | Request |
|---|---|
| the latest group press releases, in English or German | `GET /api/news?source=dbg-press&lang=en&limit=5` |
| one IR list with its total (notifications of major holdings by default) | `GET /api/news?source=dbg-voting-rights&lang=en&limit=5` |
| one instrument search | `GET /api/instruments/search?q=SAP&limit=5` |

## Run it

From this folder, with Node.js 24 or later and nothing to install:

```sh
node digest.mjs                          # English, notifications of major holdings, SAP
node digest.mjs --lang de                # German press releases, IR list and links
node digest.mjs --ir dbg-ad-hoc --q Siemens --limit 10
node digest.mjs --help                   # every option
```

| Option | Default | |
|---|---|---|
| `--lang en\|de` | `en` | the language of the lists and of the showcase links |
| `--ir <list>` | `dbg-voting-rights` | or `dbg-ad-hoc`, `dbg-regulatory` |
| `--q <query>` | `SAP` | the instrument search, 1 to 80 characters |
| `--limit <n>` | `5` | entries per list, 1 to 20 |
| `--out <dir>` | `out` | where `digest.csv` and `digest.html` go |
| `--cache <file>` / `--no-cache` | `.digest-cache.json` | the ETag cache |
| `--base <url>` | `https://deutsche-boerse.goeslive.today` | the API host (`http://127.0.0.1:<port>` for a local server) |

The exit code is 0 when the digest was written, 1 when a request failed (nothing is written then),
and 2 for a refused option.

## What it prints

The first run (2 Dec 2026):

```
200  GET /api/news?source=dbg-press&lang=en&limit=5
200  GET /api/news?source=dbg-voting-rights&lang=en&limit=5
200  GET /api/instruments/search?q=SAP&limit=5
3 requests: 3 fetched, 0 unchanged (304)
Press releases 5 of 3527, Notifications of major holdings 5 of 285, Instrument search: SAP 5 of about 15866
Wrote out/digest.csv and out/digest.html
```

The same command a moment later:

```
304  GET /api/news?source=dbg-press&lang=en&limit=5 (unchanged, from the cache)
304  GET /api/news?source=dbg-voting-rights&lang=en&limit=5 (unchanged, from the cache)
304  GET /api/instruments/search?q=SAP&limit=5 (unchanged, from the cache)
3 requests: 0 fetched, 3 unchanged (304)
```

Every answer of the API has an ETag. The script keeps each answer's ETag and body in
`.digest-cache.json` and sends the ETag as `If-None-Match` the next time. While the data is the
same, the API answers `304 Not Modified` without a body, and the digest is made from the cached
answer. The lists change when a press release or a notification is published; the press list is
read from www at most every few minutes.

## What it writes

`out/digest.csv`: one header, one line per entry, CRLF line ends, quoted where needed. A cell
that starts with `=`, `+`, `-` or `@` gets a leading `'`, so a spreadsheet never runs it as a
formula. `on_showcase` is `yes` when the link goes to the showcase's own copy.

```
section,date,title,detail,url,on_showcase
Press releases,2026-11-30,BKG Property Group Joins the Scale Segment of the Frankfurt Stock Exchange,,https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases/BKG-Property-Group-Joins-the-Scale-Segment-of-the-Frankfurt-Stock-Exchange-5664976,no
Press releases,2026-11-27,Deutsche Börse Group Receives Unconditional Clearance of Allfunds Acquisition from European Commission,,https://deutsche-boerse.goeslive.today/dbg-en/media/news-stories/press-releases/deutsche-b-rse-group-receives-unconditional-clearance-of-allfunds-acquisition-from-european-commission-5789320,yes
Notifications of major holdings,2026-11-17,"Massachusetts Financial Services Company, Boston, Massachusetts, Vereinigte Staaten von Amerika",Regulatory announcement,https://www.deutsche-boerse.com/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings/Massachusetts-Financial-Services-Company-Boston-Massachusetts-Vereinigte-Staaten-von-Amerika-5761366,no
Instrument search: SAP,,SAP SE O.N. (DE0007164600),Share · Xetra · EUR,https://deutsche-boerse.goeslive.today/dbg-en/product-search?q=DE0007164600,yes
```

`out/digest.html`: one self-contained page of about 6 KB.
- **The sections:** each section is a numbered list with a note such as "5 of 285, newest first,
  more on the source". Each entry shows its date, its topic or type, and whether it links to the
  showcase or to www.
- **The requests:** a table at the end lists the requests of the run, with "304 (from the cache)"
  for the unchanged ones.
- **Self-contained:** the page has no scripts and loads nothing from elsewhere; its Content
  Security Policy is `default-src 'none'; style-src 'unsafe-inline'`. Every text is escaped, and
  links are only absolute http(s) URLs.
- **The links:**
  - A press release or IR entry links to the showcase page when the API names one
    (`showcaseUrl`), else to the item on www.
  - An instrument links to the showcase's product search for its ISIN
    (`/dbg-en/product-search?q=…`, `/dbg-de/produktsuche?q=…`).

## Polite by construction

`lib/client.mjs` sends:
- one request at a time (calls made at once wait for each other);
- a `User-Agent` that names the example
  (`dbg-node-digest/1.0 (+https://github.com/moved-permanently/dbg-com/tree/main/examples/node-digest)`);
- `accept: application/json`.

It handles failures and limits like this:
- **Timeout and retry:** each attempt has a 10 s timeout. A timeout, a network error or a 5xx is
  tried once more after 1 s. A 4xx is not retried; a 429 says when to try again.
- **Request budget:** never more than 10 requests a run, retries included. A normal run makes 3.
- **Host:** only paths of `--base` are asked for.

The API's own rate limits are in `/api/docs` ("Rate limits").

## Types

`lib/digest.mjs` and `lib/client.mjs` are typed through JSDoc against `examples/types/api.d.ts`.
For example, `@typedef {import('../../types/api.d.ts').components['schemas']['NewsList']} NewsList`.
That file is generated from the Worker's OpenAPI description. The workflow "API types (drift
check)" runs `tsc --noEmit --checkJs` over both files. By hand, from `examples/types` after
`npm ci`:

```sh
npx tsc --noEmit --allowJs --checkJs --strict false --noImplicitAny false --allowImportingTsExtensions \
  --target es2022 --module nodenext --moduleResolution nodenext ../node-digest/lib/client.mjs ../node-digest/lib/digest.mjs
```

## Tests

```sh
npm test            # node --test: recorded answers and a local server, never the live API
npm run test:live   # optional: two runs against the live API (DIGEST_LIVE=1), 6 requests
```

The tests use only recorded answers:
- `test/fixtures/*.json` are real answers of 2 Dec 2026, each with its ETag.
- `test/client.test.mjs` covers the cache, the 304s, one request at a time, the timeout and the
  retry, 429 and 4xx, and the budget of 10.
- `test/digest.test.mjs` covers the sections, the CSV, the HTML and the options.
- `test/cli.test.mjs` runs `node digest.mjs` twice against a local `node:http` server that answers
  the recorded answers: 200s, then 304s.

The workflow "Node.js example" (`.github/workflows/node-digest.yaml`) runs `npm test` when this
folder changes. Nothing is deployed.

`out/` and `.digest-cache.json` are not committed (`.gitignore`).

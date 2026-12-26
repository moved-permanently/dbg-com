# Security and robustness review of the dbg-edge Worker (order 118)

**Date:** 2 December 2026. **Reviewer:** the showcase's coding agent, for the IT audience in January.
**Code:** `tools/workers/dbg-edge/src/` at commit `f9d4c7f` (before) and the commits of order 118
(after). **Tests:** `test/dbg-edge-security-review.test.mjs` (one or more per fix).

## Scope

The public surface of the Worker on deutsche-boerse.goeslive.today and eurex.goeslive.today:
every `/api/*` route (market data, search, news and RSS, content, GraphQL, changes, status,
archive, OpenAPI), the token routes (`/api/import/*` with approvals, plans and audit,
`/api/darksite/switch`, `/_overlay/*`), `/_archive/*`, and the page proxy to the two Edge Delivery
origins, plus every outbound fetch the Worker makes (also from its cron). Not in scope: the
Edge Delivery origins and Document Authoring themselves, the IMS sign-in flow beyond how the
Worker checks its session, Cloudflare zone settings (WAF, analytics), the headless example
(dbg-nextjs, a static site; its headers in docs/headless.md).

## Method

1. Read every route handler and every module that builds an outbound URL; listed every host the
   code names (`https://…`) and every `fetch(` call (30 sites in 14 modules).
2. Followed each client value (path parameter, query parameter, GraphQL argument and variable,
   request body, sheet cell) to the URL or SQL it ends in; tried the shapes that change meaning on
   the way: `..` and `%2e%2e` (the URL parser treats an encoded dot as a dot), double encoding
   (`%252e`), encoded slashes, absolute URLs, `//host`, backslashes, query and fragment, control,
   bidirectional and zero-width characters, very long values.
3. Read how each cache key is built (news cache, search cache, last good, changes cache, the
   upstream fetch cache) and whether any answer depends on a request header.
4. Read every error path for what reaches the client, and every `console.*` for what reaches the
   logs.
5. Ran the GraphQL limit rules against aliases, fragments, variables, introspection and batches,
   and measured them locally; confirmed findings against the live API where that was read-only
   (one query, below).
6. `npm audit --omit=dev` of the Worker: graphql 17.1.0, 0 vulnerabilities.

## Findings

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | Medium | GraphQL `page(path:)` accepted an encoded traversal: `page(path: "/%2e%2e/%2e%2e/api/status")` became the in-process call `/api/content/%2e%2e/%2e%2e/api/status`, which the URL parser resolves to `/api/status`, so a GraphQL client could run other API routes in-process (past their own rate-limit groups) and get their answers fed to the content resolver. Confirmed live on 2 Dec 2026, before the fix, with that one read-only query (the answer, "Cannot return null for non-nullable field Page.path", showed the status route's body reaching the page resolver). The route `/api/content/{path}` itself was not affected (the request URL is normalised before it), but it accepted double-encoded and invisible characters. | Fixed |
| 2 | Medium | No allowlist of outbound hosts, and `upstream()` (news lists, content, futures) followed redirects to any host: a redirect from an upstream would have made the Worker fetch and parse a foreign URL. The admin API calls were not limited to this org's two sites either (only by how their paths were built). | Fixed |
| 3 | Low | The schedule sheet (`/schedule`, written by authors) rejected `..` but not `%2e%2e`: a row such as `/%2e%2e/%2e%2e/%2e%2e/other/main/x` would make the preview lookup read `admin.hlx.page/status/moved-permanently/other/…` with the Worker's admin key. Needs write access to the sheet; publishing goes through `approvalPath`, which was already strict. | Fixed |
| 4 | Low | Tokens compared with `===` (not constant time) in four places: the import token (`import/index.js` and the rate limiter's exemption), the overlay token, the dark-site switch (Bearer and `cf-webhook-auth`). | Fixed |
| 5 | Low | The GraphQL request was not bounded beyond its query: a POST body or `variables` of any size was parsed (a 2,000-item `type` list became a 2,000-value search URL); a JSON array (batch) was answered as a query without `query`. | Fixed |
| 6 | Low | An unexpected exception in a resolver reached the client with the runtime's message (`Cannot read properties of undefined …`); an exception nothing caught ended as Cloudflare's HTML error page instead of the API's JSON error. | Fixed |
| 7 | Low | No length limit on API addresses (only `q` of the instrument search had one): very long `tag`, `path` or `since` values were carried into cache keys and upstream URLs. | Fixed |
| 8 | Info | Cache keys: the news cache is keyed by source, language, tag and `pages` under the brand host's own origin; the search cache by its normalised query, filters, sort and page; the last good answer by path and sorted query (so another query only makes its own entry); the changes cache by site and hour; the upstream fetch cache by URL. No API route reads a request header (only the rate limiter reads `cf-connecting-ip`, set by Cloudflare), and only the brand hosts in `ORIGINS` reach the routes. No way found for one client to put an answer into another client's entry. | No change |
| 9 | Info | Limits: aliases and fragment spreads each count as root fields and for the cost (`{ a: page … }` six times: "Too many root fields: 6"), variables are seen by every rule, a batch is refused, introspection is outside the depth and cost rules but bounded by graphql-js's own `MaxIntrospectionDepthRule` ("Maximum introspection depth exceeded"), and the rate limiter counts the computed cost (two `news(limit: 300)` through a fragment: cost 602, refused, and counted 602). In-process calls are charged through the GraphQL cost. | No change |
| 10 | Info | Token routes and session: refused without the token or with a wrong one (401, JSON, `no-store`); approvals need a signed-in person for decisions (order 92); the session cookie is checked with an HMAC (constant time) and is `Secure; HttpOnly; SameSite=Lax`, so cross-site POSTs carry no session; the import routes send no CORS headers. No token, key or cookie is logged (checked by a test over every `console.*`). | No change |
| 11 | Info | `approvalPath` (four-eyes requests) already refused `..`, `//` and `%`: first suspected, not a finding. | No change |
| 12 | Info | Error answers name only public upstream hosts and paths (`upstream answered 404: www.eurex.com/…`); admin-log answers are reduced to the feed's own fields (order 100) and the status route answers nothing internal (order 104). The page proxy passes the visitor's request headers to aem.live, as Adobe's reference Worker does. | No change |

## Fixes

- **One allowlist for every outbound fetch** (`src/outbound.js`, findings 1-3): `outbound()`
  replaces `fetch()` in all 14 modules; it allows https only, without credentials or port, the
  three www hosts (deutsche-boerse.com, eurex.com, cashmarket.deutsche-boerse.com), the two brand
  origins and their preview tier, the two brand hosts (status probes), `ims-na1.adobelogin.com`
  under `/ims/`, `admin.hlx.page` only under `/{op}/moved-permanently/dbg-com|dbg-eurex/`, and
  since the editorial override creates documents `admin.da.live` only under
  `/source/moved-permanently/dbg-com/`, with the signed-in editor's own token, which is used in the
  sign-in callback and never stored (docs/feeds.md). It
  checks the URL as the runtime sends it (after normalisation, so an encoded traversal cannot
  leave an allowed path) and follows redirects itself (at most 3, GET and HEAD, allowed hosts only);
  the page proxy keeps `redirect: 'manual'`. A refused URL is a 502 `upstream` before anything is
  sent. A test fails when any module calls `fetch(` directly.
- **One page path normaliser** (`src/paths.js`, findings 1, 3, 7): `safePagePath()` decodes once
  (an encoded slash is a slash), refuses dot segments (also encoded or double-encoded), empty
  segments, backslashes, query and fragment, controls, invisible and bidirectional characters,
  invalid escapes and more than 512 characters; segments are letters and digits of any script and
  `- _ . ~`. Used by GraphQL `page(path:)`, `/api/content/{path}` and the schedule sheet. In
  addition GraphQL's in-process route calls refuse any path the URL parser would change
  (`stableInternalPath`).
- **Constant-time tokens** (`src/secrets.js`, finding 4): `sameSecret()` compares the SHA-256
  digests of both values without an early exit (whatever the lengths; an unset secret never
  matches); `bearerOk()` for `Authorization: Bearer`. Used in all four places.
- **Bounded GraphQL requests** (finding 5): a POST body over 64 KB is 413, `variables` over 8,000
  characters 400, a batch 400 ("Batching is not supported"), before anything is parsed further.
- **Errors** (finding 6): a resolver failure without a route error code is `"internal error"`
  (`extensions.code: internal`); an exception nothing caught is a JSON 500
  `{ "error": "internal", "message": "internal error" }` on `/api/*` (text elsewhere), `no-store`,
  logged with the path and the error only.
- **Lengths** (finding 7): an API address (path and query) over 2,048 characters is 414
  `{ "error": "too-long" }` before any work; GraphQL keeps its 8,000-character query rule within a
  32,768-character address.

## Workflow token rights (order 142)

Build (`main.yaml`) and Deploy dbg-edge (`deploy-dbg-edge.yaml`) declared no `permissions`, so
their runs got the repository's default token rights. Every workflow now declares a top-level
`permissions: contents: read`. Only the three report jobs of the scheduled checks get more, with
`issues: write` on that job alone: Demo readiness check, Nightly content health and Status watch.
`test/workflow-permissions.test.mjs` reads every file under `.github/workflows`. It fails when a
workflow has no top-level permissions, has more than `contents: read` there, or has a job asking
for more than `contents: read` that is not on its allow list.

## Routes added since order 118 (order 151)

**Date:** 2 December 2026. **Code:** `tools/workers/dbg-edge/src/` at commit `d7e52c9` (before)
and the fix commit of order 151 (after). **Tests:** `test/dbg-edge-security-151.test.mjs`.
**Routes:** `/api/version` (order 145), `/api/service-status` (orders 144, 147), `/api/search`
(order 128, Eurex language rule order 138), `/api/changes` from the D1 copy (order 142),
`/api/sbom` (order 132), the German circulars (`/api/news?source=eurex-circulars&lang=de`,
order 147) and the sitemap filter of the brand hosts (`/sitemap.xml`, orders 134 and 149).
**Method:** the rules of the first review, route by route: every query parameter followed to the
URL, SQL or cache key it ends in; the rate-limit group (`routeGroup`); the cache headers of the
200 and of the error answers; what an error answer names; CORS. Each parameter was also tried
live (read-only GETs on the public API) with the names every JavaScript object has
(`constructor`, `__proto__`, `toString`), which is how findings 13 and 14 were found.

| # | Severity | Finding | State |
|---|---|---|---|
| 13 | Low | A request value was checked with `TABLE[value]`, which also finds the names every object inherits. `/api/service-status?lang=constructor` passed the check and built three www URLs from the prototype's text (refused before sending, so the answer was a 502 "www.deutsche-boerse.com did not answer", where a 400 belongs). `/api/changes?brand=__proto__` was a 500. `/api/instruments/search?sort=constructor` was a 500: the prototype's text (`function Object() { [native code] }`, not the client's) reached `ORDER BY` and D1 refused it. `/api/search?date=toString` was a 200 without a date filter. No value of the client reached a URL or SQL, and nothing was leaked or cached. | Fixed |
| 14 | Low | `/api/news` and `/api/news.rss` took any `lang` and answered in English (`lang=xx`, `lang=de-DE`, `lang=constructor`), each with its own last-good entry. With the German circulars (order 147) `lang` has a meaning: a misspelt `de` silently gave English circulars. | Fixed |
| 15 | Low | The sitemap filter (order 149) and its alternates change the origin's sitemap, but the answer kept the origin's `ETag` and `Last-Modified`. A client revalidating against them got the origin's 304 and kept a list from before the language map or the filter changed. | Fixed |
| 16 | Info | `/api/version`: reads nothing from the request; `no-store`; group `other`; CORS `*`. It names the commit, its URL, the deploy run and the deploy time, all validated at deploy (40 hex, digits, Unix seconds; anything else is `null`). The commit and run URLs point at the private repository and give nothing without access. The same fields are in the `x-showcase-version` header. | No change |
| 17 | Info | `/api/service-status`: `lang` only (after the fix: `de` or `en`, else 400); fixed www URLs per language and tab, host on the allowlist; 60 s; group `other`. One tab that fails is `"not available right now"`, all three a 502 that names only www.deutsche-boerse.com; the parser keeps text only (no markup reaches the answer). | No change |
| 18 | Info | `/api/search`: `q` is trimmed, at most 100 characters, at least 2 letters or digits, at most 8 words, without control, invisible or bidirectional characters; `brand`, `lang`, `type`, `date` and `sort` are lists; `limit` and `offset` digits with bounds; group `search`; 60 s. The language rule of order 138 only drops rows. Errors are 400 with the rule that failed. | No change |
| 19 | Info | `/api/changes` from the D1 copy: `since` (ISO time, at most 7 days back), `brand` and `lang` are checked before anything is read; the copy's SQL has no client value (one fixed `SELECT`, the cron's write binds its two values); 60 s; group `other`; the answer is the feed's own fields with `meta.ageSeconds` and `x-changes-age`. Without the admin keys: 503 "not set up", nothing more. | No change |
| 20 | Info | `/api/sbom`: the name must match `[a-z0-9-]+.json` and be an own key of the bundle; nothing else of the Worker is reachable (`constructor.json`, `__proto__.json` and `..%2fpackage.json` are 404). 300 s; group `other`; the 404 lists the public file names. | No change |
| 21 | Info | German circulars: `lang=de` picks one fixed www.eurex.com URL; the cache entries are per source and language; the date parser (order 147) reads German month names and returns an ISO date or nothing. | No change |
| 22 | Info | The sitemap filter reads only the origin's sitemap (aem.live, not the client), with one lazy pattern per `<url>`; the request's query does not change it. As every page of the proxy it is not rate-limited. | No change |
| 23 | Info | CORS: every route above answers `access-control-allow-origin: *` for GET, HEAD and OPTIONS (no credentials), also on 400, 404 and 500; the error answers are `no-store`. | No change |

**Fixes:**
- **Own keys only** (finding 13): `isOwnKey(table, value)` (`src/api/own-key.js`, re-exported
  by `http.js`) is `Object.hasOwn` for a non-empty string. It is used for `lang` of the Service
  Status, `brand` of the changes, `sort` of the instrument search and `date` of the site search.
  Every other list check of the API was already `includes` on an array or `Object.hasOwn`.
- **News language** (finding 14): `newsLang()`: `de` or `en`, `en` when absent, else 400
  `lang must be de or en` before any upstream fetch. The blocks, the readiness check, the Node.js
  example and GraphQL (`Lang` enum) send only `de` or `en`.
- **Sitemap validators** (finding 15): the filtered sitemap answer drops `ETag` and
  `Last-Modified`, so a client gets the current list; a HEAD of the sitemap too (checked live
  after the first fix: the HEAD still had the origin's `Last-Modified`). The cache time stays the proxy's (60 s,
  must-revalidate).

## What is left

- The allowlist is fixed in code: changing `ORIGINS` or `IMS_BASE` to another host needs the same
  change in `src/outbound.js` (a refused fetch says which host).
- The rate limiter counts per Cloudflare location (Workers Rate Limiting, order 96): a client
  spread over many locations gets more than 1,200 units a minute in total. Accepted for a showcase;
  a global limit would need Durable Objects.
- The brand hosts' CSP is Edge Delivery's (nonce, `strict-dynamic`, with `'unsafe-inline'`
  `http:` `https:` as fallbacks for old browsers), unchanged; the WAF rule and other zone settings
  stay with Ben.
- `/api/content/{path}` reads any published path of the brand origin (also `.json` sheets), as the
  site serves them publicly anyway; `/drafts/`, `/migration-status`, `/_dbg-auth` and `/api/` stay
  closed.
- Not reviewed: the Edge Delivery and DA services themselves, and the IMS sign-in beyond the
  session check.

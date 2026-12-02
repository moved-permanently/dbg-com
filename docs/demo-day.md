# Demo day, first week of January 2027: the technical side

For the person running the demo. The storyline, the clicks and a fallback for every step are in
the German demo script: [/migration-status/demo-script](https://deutsche-boerse.goeslive.today/migration-status/demo-script)
(behind the Adobe sign-in; readable without it on
[main--dbg-com--moved-permanently.aem.live](https://main--dbg-com--moved-permanently.aem.live/migration-status/demo-script)).
This page only covers getting the site ready and what to do when something is off.

## The evening before and the morning of

1. **Run the readiness check** from a clone of the repository (Node 18 or later, nothing to install):

   ```sh
   node tools/smoke/demo-check.mjs
   DEMO_CHECK_IMPORT_TOKEN=… node tools/smoke/demo-check.mjs
   ```

   The first run needs no secrets; its change-log line says "skipped". The second also reads the
   import runs and the change log. The import token: ask Ben. Set it only in your shell for that
   one command; never put it into a chat, a ticket, a document or a commit. Exit code 0 means no
   FAIL; read the WARN lines, they do not block. Details: [Demo readiness check](api/README.md#demo-readiness-check).
2. **Read the latest GitHub run**: the repository's Actions tab, workflow "Demo readiness check".
   It runs at 00:17, 06:17, 12:17 and 18:17 UTC and 90 s after every successful "Deploy dbg-edge";
   the job summary lists FAIL and WARN lines first. "Run workflow" starts one by hand.
3. **Warm the caches from the room you present in**, 10 to 15 minutes before the start, in the
   browser you will present with. The caches are per Cloudflare location, so warming from home
   does not help in Frankfurt. Open each address once, at least 2 seconds apart, never in a burst:
   - product search: `/dbg-de/produktsuche?q=DE0005810055`, `?q=581005`, `?q=dax`, and the
     English `/dbg-en/product-search?q=dax` (answers are cached 60 s; the one-minute cron keeps
     the frequent words warm in the database anyway);
   - news: `/dbg-de/media`, `/dbg-en/media` and `https://eurex.goeslive.today/ex-en/find/circulars`
     (fresh for 5 minutes, then served while refreshed for up to 30 more): open them again about
     5 minutes before you start;
   - market data: `/dbg-de/marktdaten` and the Eurex
     [DAX futures](https://eurex.goeslive.today/ex-en/markets/idx/dax/dax-futures-139902) page.

   Do not run `tools/instruments/load-search.mjs`, `bench-search.mjs` or
   `tools/load/instrument-updates.mjs` (it updates 1,000 test-data rows) on demo day.

## Sign in beforehand

- **Adobe sign-in on the brand host**: open https://deutsche-boerse.goeslive.today/migration-status
  at most an hour before (the session lasts 8 hours). It covers the import center, approvals
  (Freigaben), change log (Änderungsprotokoll) and the PageSpeed page.
- **Document Authoring**: https://da.live with the same Adobe account; open the folder
  `/dbg-de/demo` and the sheet `/schedule`. Since order 83 a row of `/schedule` publishes only once
  a second person approved it on `/migration-status/freigaben` (it shows there as a request for its
  time); plan the approver for the schedule step too.
- **A second person for four-eyes**: an approver (today benp@adobe.com or tausendp@adobe.com),
  signed in on `/migration-status/freigaben` in their own browser. The person who asks can never
  approve. For a row of `/schedule` (since order 92) "who asks" is what the admin log shows, not
  the `requested by` column: whoever previewed the sheet with the row and whoever last previewed
  the page. Neither of them can approve, so the approver must be someone who previewed neither:
  if Ben previews sheet and page, the approver is tausendp@adobe.com, and the other way round.
  Typing another name into `requested by` changes nothing (it only shows as a note).
- **"Anfrage ohne nachweisbaren Antragsteller"** on a schedule request: the admin log does not
  name a person for the sheet or page preview yet (log not reachable, or the preview was made
  with the Worker's site key, e.g. by an import run). It cannot be approved until it does; the
  Worker asks the log again every minute and at every decision, so a log that was only late fixes
  itself. If it stays: reject the request, change the row's time (a new time is a new request),
  and preview the sheet yourself in DA (signed in, not through an import or the Worker).
- **The GraphQL demo pages** (`/dbg-de/demo/graphql`, `/dbg-en/demo/graphql`): open each once
  within 30 min before showing them, on the demo network. A news list nobody at that Cloudflare
  location asked for in the last 35 min waits once for www (0.3-1.5 s); after that its answers
  come from the cache (0.1-0.3 s) for any limit (since order 91).
- **The "Technische Demo" notice**: click "Verstanden" once on both hosts, or show it on purpose
  in a private window.

## If an upstream source is down during the demo

The live data comes through the Worker from www.eurex.com and www.deutsche-boerse.com. When one
of them answers with an error or does not answer at all, this is what the audience sees (measured
on 1 Dec 2026 with every `/api` answer forced to 502, and with no answer at all):

| Source (where in the demo) | Covered by | Then |
|---|---|---|
| Eurex futures quotes FDAX, FESX, FGBL (`/dbg-de/marktdaten`, Eurex DAX futures page) | Cloudflare keeps the order book 60 s and the statistics 10 min; after that the last good answer for 24 h | the last quotes with "letzter bekannter Stand 09.12.26, 09:58" / "last known data, as of 9 Dec 2026, 09:58" in the source line |
| DAX simulation: snapshot, constituents, intraday chart (`/dbg-de/marktdaten`) | needs Eurex's previous close (10 min); then the last good answer for 24 h | as above, the last values with their time |
| News lists: press releases, IR lists, Eurex circulars, Eurex news (`/dbg-de/media`, IR pages, Eurex home and Find) | the news cache: fresh 5 min, then stale up to 30 min more; after that the last good answer for 24 h | the last list, its source line saying "letzter bekannter Stand" / "last known data" |
| RSS feeds (the RSS link under each list) | the last good feed for 24 h | the last feed (valid RSS) |
| Instrument search (`/dbg-de/produktsuche`) | no upstream: its own database; word searches 60 s | if the database is busy: the note, the search form stays usable |

Without a good answer from before (the first request of that page in that Cloudflare location),
the block shows only the note "Die Daten sind gerade nicht verfügbar." / "The data is not
available right now." where its data would be, without a blank area. A source that does not
answer at all is given up after 2 x 4 s by the Worker and after 12 s by the browser, so nothing
waits longer than that. Warming the caches from the room (step 3 above) also stores the last good
answers there. Pages that already show data keep it when a later refresh fails; the note then
adds "Wir versuchen es gleich noch einmal." / "We will try again shortly.".

## If a check fails

Most likely cause, then the quickest fix or fallback. The per-step fallbacks ("Wenn es live nicht
klappt") are in the demo script; use those during the demo.

- **Pages**: a page was unpublished or renamed → republish it in DA, or use the aem.live
  address from the script's fallback.
- **Search** (word, ISIN): the instrument database is busy or the Worker was just redeployed →
  wait a minute and run the check again; spaced requests, never bursts.
- **Eurex futures**: WARN outside trading hours is normal (Mon–Fri 01:10–22:00 Frankfurt time);
  FAIL means www.eurex.com did not answer → show the Eurex DAX futures page, as in step 3.
- **DAX snapshot**: simulated data; a FAIL means the Worker API is down → check the latest
  "Deploy dbg-edge" run.
- **News and RSS**: an upstream list (Eurex circulars, press releases) did not answer → reload
  after a minute; the news cache serves the last good answer for up to 35 minutes.
- **Archive**: a version is missing or doubled → wait a few minutes (copies are made every
  minute); show the versions of 30 November meanwhile.
- **Content as JSON**: the page path changed → pick another page in the picker.
- **Query indexes**: fewer pages than expected → a large unpublish or an index rebuild; the
  site search still works with what is indexed.
- **A/B and audiences**: a variant document is missing → republish it in DA; the forcing links
  in the script still show the page itself.
- **Import monitor**: the import API does not answer 401 without a sign-in → the Worker is down
  or misconfigured; check the latest "Deploy dbg-edge" run, and use the script's step 1 fallback.
- **Gate** (`/migration-status`): no redirect to the Adobe sign-in → stop and tell Ben (the
  status pages would be open); the readable copies on aem.live stay available.
- **Security headers, HTTPS redirect**: the Worker was replaced or rolled back → check the latest
  "Deploy dbg-edge" run; this does not change what the audience sees.
- **English demo pages, English nav, language map**: a document was changed by a clean-up →
  republish `/dbg-en/nav` or `/language-map`, or switch to the German twins.
- **Nav/footer stays on the showcase**: FAIL means a header or footer link goes to www although the
  showcase has that page (the line names it) → tell whoever maintains the nav and footer documents;
  during the demo, use the showcase address of the page. Links to pages kept on www on purpose
  (`tools/smoke/kept-on-www.mjs`: the regulatory news hub, Eurex forms, legal pages, calculators,
  calendars, statistics and download lists) are OK ("N links to pages kept on www on purpose").
  WARN means a www link that is neither on the showcase nor on that list ("not on the showcase
  and not on the kept-on-www list"): a new link in the nav or footer → either bring the page
  over, or add it to the list with its reason if it stays on www.
- **IR lists** (ad-hoc, voting rights, other regulatory; German and English): a FAIL on
  `/api/news` means www.deutsche-boerse.com's list did not answer and there is no last good answer
  yet in that location → open the page once more after a minute; a FAIL on a list page means it
  was unpublished or renamed → republish it in DA.
- **Eurex band and charts**: a Eurex re-import changed the home or DAX page → republish it; the
  demo does not depend on it.
- **Instrument import refusal** (with the token): FAIL means the import did not refuse a file with
  an impossible ISIN → do not import instrument files in the demo; tell Ben.
- **Change log** (with the token): no schedule entry in the last 7 days → the line looks back 7
  days only; run the schedule step once in a rehearsal.
- **Approvals older than 24 hours** (with the token, since order 95): WARN names pending requests
  asked more than 24 h ago, e.g. rehearsal leftovers like request 1 for
  `/dbg-de/demo/geplante-veroeffentlichung` (30 Nov). A person on the approvers list rejects them
  on `/migration-status/freigaben` before the demo (rejecting publishes nothing).
- **GraphQL**: FAIL means a small query got no data or a mutation was not refused as read-only →
  do not show the GraphQL demo pages; tell Ben.
- **Approvals** (with the token, since order 92): WARN "Anfrage ohne nachweisbaren Antragsteller"
  names pending schedule requests the admin log cannot attribute; they cannot be approved → see
  "A second person for four-eyes" above (reject, new time, preview the sheet yourself).

## Checks that run by themselves: where to look, what to do

All on GitHub, repository moved-permanently/dbg-com, tab **Actions**; open a run and read its
**job summary** (the tables are at the top of the run page).

| Workflow | When | Fails when | What to do |
|---|---|---|---|
| **Nightly content health** | every night 02:30 CET (03:30 CEST), and by hand ("Run workflow") | a page in a query index is not 200, has no or several h1, has `about:error`, shows an image or media from www.deutsche-boerse.com or www.eurex.com (also its share image, `og:image`), links in its main area to something that does not resolve, or its language does not match its folder; a whole run also fails when one of the language folders `/dbg-de`, `/dbg-en`, `/ex-de`, `/ex-en` has no page (the summary counts the pages per folder, since order 151) | The summary names each page and the reason; the full list is the artifact **health-report** (JSON) at the bottom of the run. Fix the DA document (or the importer that made it), publish it, run the workflow by hand again. Broken links list the pages that link them. A page that redirects is noted, not counted. |
| **Lighthouse**, job `lighthouse` | after every successful Build on main, and by hand | a page under performance 85, accessibility 95 or best practices 90 (mobile, median of 3; 12 pages: 4 group, 4 English and, since order 151, 4 German Eurex pages) | The table shows the page and the category; reproduce with `node tools/lighthouse/ci.mjs --runs 1 --only "<page name>"` or PageSpeed Insights. A one-off dip in performance: run it by hand once more before acting. |
| **Lighthouse**, job `axe` | with the Lighthouse job (one run per push) | a serious or critical axe-core violation in our markup on one of 16 pages (the 12 Lighthouse pages and 4 more) | The summary names the page, the rule and the elements (CSS selectors). Fix the block or the content; never add an exception for our own markup. A third-party frame other than EQS or YouTube fails too: name it in `tools/a11y/axe-report.mjs` with a reason only if its markup is truly not ours. |
| **Demo readiness check** | every 6 hours and after each deploy | see "If a check fails" above | as described there |
| **Status watch** | every 30 minutes (:07 and :37) | one of the 14 probes of `/api/status` failed in two consecutive runs of the last half hour, or the probes stopped (no run for 15 minutes) | The summary names the probe and its last reason; look at `/dbg-en/demo/status` for the 24-hour view. A failed news source or the Eurex quotes are usually www being slow: they fall back to the last good answer. A failed origin, database or GraphQL probe needs a look at the Worker (Deploy dbg-edge, its logs). |

**Reliable after a deploy, best effort on the schedule.** The checks run reliably after each
deploy: the Demo readiness check starts 90 s after every successful "Deploy dbg-edge". Since
order 145 it also checks that `/api/version` names the commit just deployed, so a deploy that did
not go out fails there. GitHub's scheduled runs fire irregularly in this repository: on 2 Dec 2026
the 6-hourly readiness check had run once and the Status watch not at all. Don't count on the
schedules; to check before the demo, run the workflow by hand.

Before the demo, check that the latest run of each is green; a red nightly run from the night
before is usually a content problem that a publish fixes in minutes.

**Failure alerts (since order 135).** When a *scheduled* run of Nightly content health (either job),
of the Demo readiness check or, since order 141, of the Status watch fails, the run's own report job opens an issue in
moved-permanently/dbg-com, tab **Issues**, titled "Scheduled check failed: <workflow>" with the
label **monitoring**. The issue gives the run link, the time (Frankfurt) and the failing checks by
name. If that issue is already open, each further failed run adds a comment instead, and the next
scheduled run that passes comments and closes it by itself. Runs started by hand, by a push or
after a deploy never report.
- **Who sees them:** everyone with access to the repository. GitHub notifies whoever watches it
  (**Watch** → All activity, or Custom → Issues), by e-mail and in the GitHub inbox, as their own
  notification settings say. Nothing is sent anywhere else.
- **Closing one by hand:** open the issue, write a line on what was wrong and what fixed it, and
  press **Close issue**. If the cause isn't fixed, the next failed scheduled run opens a new one.
- **Testing the alert:** Actions → the workflow → **Run workflow**, tick **simulate_failure**. This
  skips the checks and opens (or comments on) the real issue with a "simulated failure" line.

The first nightly run (by hand, 1 Dec 2026, 18:55 UTC; 539 pages and 525 distinct links in 2.4 min)
found one thing: 3 press releases whose share image (`og:image`, `twitter:image`) still points to
www.deutsche-boerse.com (the portrait photos of the people announced). Their metadata needs an
image on the showcase. Cause: the documents had no Image row, and Edge Delivery then takes the
first photo the text links as the share image; the importer now sets the Image row (order 103).
Since order 103 the check also counts deutsche-boerse.com and eurex.com without www, which finds
a fourth: the English 24/7 trading release (…-5742594), whose share image is on
https://deutsche-boerse.com/…

## If someone asks why Investor Relations shows best practices 81

PageSpeed Insights (Lighthouse 13.6.0, 1 Dec 2026, 11:14 CET) scores `/dbg-de/investor-relations`
best practices 81 on mobile and desktop; every other group page has 100. The only failing audit
is `deprecations`, "Uses deprecated APIs", with one warning: "Unload event listeners are
deprecated and will be removed." Its source is EQS's own script
https://charts3.equitystory.com/js/_v3/vendor/post-message-v3.js, line 59, column 11
(`window.addEventListener('unload', () => { resizeObserver.disconnect(); });`), loaded by the
share-price frame `charts3.equitystory.com/teaser/deutsche-boerse-preview-one/German/t2/`.
www.deutsche-boerse.com/dbg-de/investor-relations embeds the same two EQS frames (t2 and t3), so
the same listener runs there; its own PSI score was not measured (the PSI API quota was used up
that day). The fix is on EQS's side: `pagehide` instead of `unload`. Loading the frames only after
a click would hide the warning from the lab run while every real visitor still gets it, so the
showcase loads them as before (lazily, 245 px reserved each).

SEO 61 on the same page: the showcase is `noindex, nofollow` on purpose (the Worker's
`x-robots-tag` and robots.txt), which costs about 31 of the 100 points on every page. The rest
was `link-text`: links whose whole text is "MEHR", "MORE" or "READ MORE" (the footer's brands
column, the home page's values and brands band, the English megamenu teasers, the stage buttons). Since order 67 those links carry their
heading as hidden text ("Read more – Analyst and Investor Conference"); what is shown is
unchanged. With noindex kept, 69 is the most SEO can score.

## Rate limits: what if someone hammers the APIs?

The public APIs count requests per address and group (README, "Rate limits"). To show it, run a
loop from a laptop (not from the demo machine's browser session you still need for GraphQL, since
the GraphQL budget of that address is spent for up to a minute):

```sh
Q='{"query":"{ pages(limit: 50) { total } }"}'
args=(); for i in $(seq 1 200); do
  args+=(--next -s -o /dev/null -w "%{http_code} " -X POST -H 'content-type: application/json' \
    --data "$Q" https://deutsche-boerse.goeslive.today/api/graphql)
done
curl "${args[@]:1}"; echo
```

One `curl` sends all 200 requests over one connection, the way a browser or a real client does.
Each request costs 51 units of 1,200 a minute: after about 23 requests the answers turn from 200
to 429 (with `retry-after: 60`). A loop that starts a new `curl` per request opens a new
connection each time; those land on many Cloudflare machines, each counting on its own and
sharing its count in the background, so the 429s come later there. Meanwhile the pages, the product search and the news still answer
from the same address. A minute later GraphQL answers 200 again. A cheap query
(`{ pages(limit: 1) { total } }`, cost 2) needs about 600 requests a minute to be limited: a cost-500
query uses 250 times what that one does. Signed-in approvers and the import token are never limited.

## Dark site: switch, check, switch back

A dark site is the stripped-down crisis page that replaces a brand's site during an incident.
Each brand has one (group in German and English, Eurex in English): a short notice, contact and
press contact, links to the investor announcements on www. It needs nothing from aem.live, our
APIs or third parties, so it also works while aem.live is down.

**In the demo (about 40 s each way):**

1. Open the DA sheet `/darksite` (dbg-com). One row per brand: `brand` (dbg or eurex),
   `darksite` (on/off), `message` (optional, shown at the top of the dark site).
2. Set `darksite` of the brand to `on`, optionally a message, then **publish** the sheet in DA
   (Preview, then Publish). The Worker reads the published sheet only, so a switch needs publish
   rights like any other live change; a preview alone switches nothing.
3. Within about 40 s every page of that brand shows its dark site; until then a reload can still
   show the other state (reload; it is never cached). `/api/darksite` shows the new state sooner
   (7-8 s in the rehearsal of 1 Dec 2026, Eurex); the pages alternated between both states for
   30-38 s, because Worker instances still had the old sheet cached, then stayed consistent.
   The status pages (`/migration-status`), the APIs, code and media keep working.
4. Back: set `off`, publish the sheet, wait about 40 s, reload; until then a reload can still show
   the other state.

While aem.live itself is down the sheet cannot be published or read: switch by webhook (below).

Check at any time: `https://deutsche-boerse.goeslive.today/api/darksite` (state per brand, the
copies and their age). A page answer carries `x-darksite: on` (switched) or `origin` (aem.live
failed and the copy stepped in).

**Automatically:** when aem.live fails, answers with a server error or does not answer within 8 s,
each page answers with the dark-site copy the Worker keeps (refreshed by the cron every 10 minutes
from the published dark-site pages; a change in DA reaches the copy once it is published).
Nothing to do; it ends with the outage. To show it without an outage, use the sheet.

**By webhook (monitoring, Cloudflare DDoS notification):**
`POST https://deutsche-boerse.goeslive.today/api/darksite/switch?brand=dbg|eurex|all` with the
token in `Authorization: Bearer …` or in the `cf-webhook-auth` header. The way back:
the same call with `&state=off`. A webhook switch stays on until switched off this way, even if
the sheet says off; `/api/darksite` shows `"source": "webhook"` then.

For a Cloudflare notification: a webhook destination with the URL above (with `brand=`) and the
token as its secret (Cloudflare sends it as `cf-webhook-auth`), then a notification on the
DDoS alert of the zone that sends to it. Which DDoS alerts the account offers depends on its plan
(the advanced HTTP DDoS alert needs a paid plan); someone with access to the account sets this up.
The import token: ask Ben; it is never put into a chat, a ticket, a document or a commit.

**Readiness check:** "Dark site off" (FAIL when a brand is on: switch it off before the demo) and
"Dark-site copy" (FAIL when a copy is missing: publish the dark-site documents and wait for the
next cron run; WARN when a copy is older than 30 minutes: the cron is not running).

## During the demo: do not

- **Push to main.** Code goes live at once on both hosts (no build, no release step). A push that
  touches `tools/workers/dbg-edge` also redeploys the Worker ("Deploy dbg-edge", about a minute),
  which empties its caches. Announce a push freeze for agents and people from the evening before.
- Run load tests or benchmarks against the hosts, or many searches in a burst.
- Click "Run now" on an import plan unless someone asks: it really reconciles the Xetra list.
- Publish, unpublish or edit `/nav`, `/dbg-en/nav`, `/language-map` or `/schedule` beyond what the
  script says.

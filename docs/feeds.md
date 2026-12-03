# New feeds: from a sample file to live in under an hour

Since order 100 a new DBG feed (sample data or a feed URL, in CSV, JSON, XML or RSS/Atom) is
onboarded with a small declarative mapping instead of new code. The mapping turns the feed's
records into the two record types the showcase already imports:

- **news items**, the shape of the EQS import (`POST /api/import/eqs`): `type` (`ad-hoc` or
  `press`), `issuer`, `isin`, `wkn`, `headline`, `paragraphs`, `date`. Each becomes a published
  page under `/dbg-de/feeds/eqs/…` (see docs/api/README.md, "Feed import");
- **instrument rows** for the product search (`POST /api/import/instruments`): `isin`, `name`,
  `type`, `venue` and optionally `wkn`, `symbol`, `issuer`, `underlying`, `currency`, `maturity`,
  `strike`, `segment`.

The kit (`tools/feeds/`): `adapter.mjs` (parsing, mapping, validation, import preview; no network,
no writes), `try.mjs` (the dry-run CLI), `mappings/` (one JSON file per feed, four examples), tests
in `test/feeds-adapter.test.mjs` with one small fixture per format in `test/fixtures/feeds/`.

## The steps

| # | Step | Who | Time |
|---|---|---|---|
| 1 | Send a sample file or the feed URL, with a line on what it is (news or instruments, how often it changes) | the feed's owner at DBG (or its vendor) | – |
| 2 | Copy the closest mapping from `tools/feeds/mappings/`, set `format`, `records` and the `fields` | a developer | 10–15 min |
| 3 | Dry run offline until the report is clean: `node tools/feeds/try.mjs <mapping> <sample> --offline` | the developer | 5–10 min |
| 4 | Issues in the data itself (empty required fields, bad ISINs, duplicates) go back to the owner | the feed's owner | – |
| 5 | Dry run online: what the import would change (new, update, unchanged) | the developer, with the editor (news) or the product data owner (instruments) | 5 min |
| 6 | Add the sample as a fixture and a test, commit, push (lint and tests green) | the developer | 10 min |
| 7 | The first real import with the import token, e.g. `--emit` gives the instrument CSV; news items are sent one by one | the holder of the import token (Ben) after the editor's go for news, since news imports publish pages | 5 min |
| 8 | Check: the product search finds the ISINs; the pages appear in `/api/changes` and the import monitor | the developer and the editor | 5 min |

Steps 2–8 fit in an hour for a feed in one of the four formats. Most of the time is spent on the
field list, not the code.

What the hour does not include: running a new feed **by itself** on a schedule. The import plans
(`/import-plans` sheet) run the feeds the Worker knows; for a new feed type the mapping moves into
the Worker as a plan source. That is a code change with its own review and deploy (an estimate:
half a day). Until then a new feed is imported by hand (step 7) or by a scheduled job outside the
Worker that runs the dry run and, when it is clean, the import.

## A mapping

```json
{
  "name": "Issuer instrument list (CSV, German columns)",
  "target": "instruments",
  "format": "csv",
  "csv": { "delimiter": ";" },
  "fields": {
    "isin": { "from": "ISIN", "type": "isin" },
    "name": "Produktname",
    "type": "Produkttyp",
    "maturity": { "from": "Fälligkeit", "type": "day" },
    "strike": { "from": "Basispreis", "type": "number", "decimal": "," },
    "venue": "Handelsplatz"
  }
}
```

- `target`: `news` or `instruments`. `format`: `csv`, `json`, `xml` or `rss` (RSS 2.0 and Atom 1.0;
  the record list is found by itself).
- `records`: where the list is (`data.announcements`, `referenceData.instrument`); not for CSV.
- `fields`: our field and where it comes from. A path has dot segments, a number picks an item of
  a list (else the first), `@name` is an XML attribute (`@isin`, `link.@href`); a list of paths is
  tried in order (`["pubDate", "updated"]`, so one mapping reads RSS and Atom).
- `type`: `text` (the default: tags removed, entities decoded), `paragraphs` (HTML `<p>` or blank
  lines), `number` (`"decimal": ","` for 24.000,50), `date` (ISO, RFC 822, `DD.MM.YYYY HH:MM` in
  Frankfurt time; the result is ISO UTC), `day` (`YYYY-MM-DD` from `DD.MM.YYYY` or ISO), `isin`,
  `map` (`"map": { "AdHoc": "ad-hoc" }`, optional `default`), `value` (a constant). `nulls` lists
  source values that mean "none" (`"open end"`); `default` fills an empty value.
- `key`: what makes a record unique for the duplicate check (default: the ISIN for instruments,
  headline and date for news); `required`: fields required beyond the target's own (news:
  `headline`, `date`; instruments: `isin`, `name`, `type`, `venue`).

## The dry run

```sh
node tools/feeds/try.mjs tools/feeds/mappings/issuer-instruments-csv.json test/fixtures/feeds/issuer-instruments.csv
node tools/feeds/try.mjs tools/feeds/mappings/newsroom-feed.json https://newsroom.example/feed.rss --offline
```

It prints the first records in our shape (`--first N`), the validation report (by record:
`missing`, `bad-date`, `bad-number`, `bad-value`, `bad-isin`, `duplicate`) and the import
preview: for instruments the CSV the import would get (`--emit` prints all of it) checked with the
import's own parser (the same function `POST /api/import/instruments` uses, so "accepts it" means
the import would take the file; it refuses a file whole for one bad row); for news the page path
each item would get. Online it then reads, GET only and spaced, the public product search for
each ISIN and the published page for each news path, and says new, update (with the fields that
change) or unchanged. It writes nothing. Exit code 1 when there are issues or the import would
refuse the file.

The four example mappings and their fixtures: `issuer-instruments-csv` (CSV, `;`, German numbers
and dates), `exchange-instruments-xml` (XML attributes, CDATA, "open end"), `newsroom-json` (nested
JSON, HTML body), `newsroom-feed` (RSS 2.0 and Atom 1.0 with one mapping).

## Import Center: connectors, plans and file names (order 161)

The Import Center at Deutsche Börse takes four file types, CSV, XLS (old Excel), ZIP holding CSV
files, and PDF (mostly kept as uploaded), and runs more than 300 import plans, each with a
connector that decides how its file is processed. The showcase mirrors that mechanism in the
Worker (`tools/workers/dbg-edge/src/import/`). Every example row in the repository is invented
("Testdaten"); a page or row built from a public file names its source.

### File names

`HHMMSS_<plan number>_<name>.<ext>`, for example `072122_367_iproduct.csv` or
`071536_250_ip_vendorlist.csv`. A suspension file adds `_<yymmdd>_<n>`:
`193730_394_Web_Sus_Announcement_260917_12.xls` is plan 394, name `Web_Sus_Announcement`,
date 2026-09-17, number 12. `fileNameParts(name)` (`import/file-name.js`) reads it; a name that
does not follow the rule, or whose plan number no plan has, is refused when it is dropped.

### Plan columns (DA sheet `/import-plans`)

| Column | Content |
|---|---|
| `plan` | the plan's name, shown in the monitor |
| `number` | the plan number, 1 to 6 digits, once per sheet: the number in a file name routes the file here |
| `connector` | `csv`, `xls`, `zip-csv` or `pdf-as-is` (`xls` and `pdf-as-is` built in order 162); order 167: `www-announcements` (reads its own source, see below) |
| `target` | where the rows go: `eurex-products` (the product search's Eurex rows), `noop` (read and count, write nothing); order 162: `md-products`, `md-vendors`, `suspensions`, `file-as-is`; order 167: `announcement-pages` |
| `sheet` | an Excel plan's sheet (order 162, for example `Meta data`); without it the first sheet |
| `columns` | the mapping, `COLUMN=field; COLUMN=field`: which column of the file fills which field of the target |
| `source` | an https URL (read as is), a public page's URL together with `link` (the file's link on that page, for files whose path changes), or `drop` (only through the file drop in the monitor) |
| `link` | with a page as source: the end of the file's link, for example `productlist.csv` |
| `every` | how often, `15m` to `…d`; not needed for `drop` |
| `active` | `yes` or `no` |
| `limit` | order 167: at most this many items of each list, ever (the pilot: `5`); empty for all |
| `per run` | order 167: at most this many items in one run (default 25) |

A row with `feed` instead of `connector` is the older form (`xetra-instruments`) and works as
before. A bad row is listed with its reason and never runs.

### The connector interface (`import/connectors.js`)

```js
{
  ready: true,                       // false: a registered name not built yet (answers 501)
  accepts: ['.csv'],                 // file name endings it reads
  description: '…',                  // one line for the plan list and the monitor
  read: async ({ name, bytes }, plan) => ({
    files: [
      { name, header, records, encoding, delimiter },  // a table: records as { header: value }
      // or a file kept as it is: { name, bytes, contentType }
    ],
  }),
}
```

`registerConnector(name, connector)` adds one or replaces a placeholder (`xls`, `pdf-as-is`); a
working connector cannot be replaced. `read()` refuses a file by throwing
`ApiError(400, 'refused', '<file>: <reason>')`; nothing is written then. Connectors only read.

- `csv`: separator `,` `;` or tab (the most frequent in the header line outside quotes), quoted
  fields with `""` and line breaks inside, CRLF or LF. Encoding: a UTF-8 BOM means UTF-8, else
  strict UTF-8 is tried, and if the bytes are no valid UTF-8, Windows-1252. That is detected, not
  guessed: umlauts, ß or ® in Windows-1252 are single bytes (E4, DF, AE) that UTF-8 only allows
  followed by continuation bytes, which ordinary text does not have. Plain ASCII reads the same
  either way. A record with another field count than the header refuses the file.
- `zip-csv`: the ZIP read in the Worker by a reader of its own (`import/zip.js`, about 120 lines,
  3 KB, no library: stored and deflated entries through the runtime's
  `DecompressionStream('deflate-raw')`, CRC-32 checked, at most 200 files and 50 MB unpacked; no
  ZIP64 or encryption). Each CSV goes through `csv`; one refused file, or a file that is not a
  CSV, refuses the ZIP.

### Targets (`import/plan-targets.js`)

```js
{
  required: ['symbol', 'isin'],      // fields the mapping must fill in every row
  description: '…',
  write: async (env, { rows, files, plan, step }) => ({ ok, summary, title, path }),
}
```

`registerTarget(name, target)` adds one. The run: read the source (or the dropped file), run the
connector, apply the mapping to every record of every file (a missing column or an empty required
field refuses the file), then the target writes, or refuses before writing.

## Order 162: vendor list, suspensions, the PDF as it is

Three of DBG's own formats on the interface above, with their plans, targets and pages. Every row
in the repository is invented ("Testdaten"); the showcase's live data comes from public pages and
says so.

| Plan | File | Connector | Target | Mapping (`columns`) | Source |
|---|---|---|---|---|---|
| 367 | `<time>_367_iproduct.csv` | `csv` | `md-products` | `ID=id; IPRODUCT=name; SORTORDER=sort` | `drop` |
| 250 | `<time>_250_ip_vendorlist.csv` | `csv` | `md-vendors` | `ID_VENDOR=vendor; ID_IPRODUCT=product` | `drop` |
| 394 | `<time>_394_Web_Sus_Announcement_<yymmdd>_<n>.xls` | `xls` (sheet `Meta data`) | `suspensions` | `Nr.=nr; ISIN=isin; Name=name; Marktsegment=segment; Wertpapierart=type; Antragstyp=request` | `drop` |
| 9394 | the daily notice PDF | `pdf-as-is` | `file-as-is` | none | `https://www.cashmarket.deutsche-boerse.com/resource/blob/5801258/092e6535437af33160b28245270c6653/data/Sus_Announcement.pdf`, every `1d` |

### Market data vendor list (plans 367 and 250)

- `import/vendors.js`: `productsFromRows` (ID a number, once; IPRODUCT not empty; SORTORDER a
  number or empty; `family` and `access` from the name around its last slash: `/Real-time`,
  `/Delayed`, `/Member Connection` or a sub-vendor), `pairsFromRows` (numbers only, each pair
  once). One bad row refuses the file; each file replaces its table (`md_products`, `md_pairs`)
  in one batch and the run says what was added, changed and removed.
- Names: DBG sent no vendor master file. `matchVendors` gives a vendor number the name and
  address of a public vendor of Market Data + Services when the number's set of product names
  equals that public vendor's set and no other public vendor and no other number have the same
  set (`match: exact`); otherwise the number stays and `reason` says why: `ambiguous` (several
  public vendors have the set), `shared` (several numbers have one public vendor's set), `none`,
  `unknown-product` (the vendor file names a product the product file lacks).
- The public reference: `import/mds-public.js`, built by `tools/mds/public-vendors.mjs` (every
  vendor page of https://www.mds.deutsche-boerse.com/mds-en/real-time-data/vendorlist, one at a
  time, 2.5 s apart, stops on 403 or 429) and `tools/mds/snapshot-module.mjs`. Read on 3 Dec
  2026: 136 vendors, 195 products, 140 requests. 7 vendors have no products listed; 76 share
  their exact product set with another vendor; of the 129 vendors with products, the product set
  names 60, and 69 keep their number (`ambiguous`: several public vendors have the same set).
- The showcase's files: `import/showcase-files.js` builds both files in DBG's format from the
  public reference (`;`, Windows-1252, invented product and vendor numbers);
  `GET /api/import/sample/vendor-products` and `vendor-pairs` hand them out (linked beside the
  monitor's file drop), `tools/mds/build-files.mjs` writes them to disk. The pages say the data
  comes from the public vendor list.
- `GET /api/vendors`, `GET /api/vendors/{id}` (docs/api/README.md); block `vendor-list` (A to Z,
  search, the Product facet with vendor counts, 10/25/50/All per page) and `vendor-detail`.

### Suspensions (plan 394)

- `import/xls.js`: old Excel (BIFF8 in an OLE2 compound file, the workbook in the mini stream or
  in regular sectors, string tables continued across records) and `.xlsx` (with `zip.js`), no
  library: 12.1 KB of source (4.3 KB gzipped) against about 900 KB for SheetJS, loaded only when a
  plan reads Excel. The test files are written by SheetJS 0.18.5 (an independent writer).
- `import/suspensions.js`: names trimmed (the file pads them), every ISIN's check digit as for
  instruments (`validIsin`); one bad row refuses the file. The date and number come from
  `_<yymmdd>_<n>` in the file name. Each file is a notice page "Aussetzung der Preisfeststellung"
  at `/dbg-de/feeds/aussetzung/<date>-<n>`, stored in D1 and published by the import itself
  (preview, publish, check on aem.live; nothing else of the admin API). The current suspensions are
  the latest day's files, an ISIN once.
- The showcase's file: `GET /api/import/sample/suspensions`
  (`090000_394_Web_Sus_Announcement_261202_1.xls`, old Excel written by SheetJS) holds the one
  row of the public daily notice of 2 Dec 2026; Marktsegment, Wertpapierart and Antragstyp are
  not in the notice and were added.
- The faulty example beside it (order 166b): `GET /api/import/sample/suspensions-faulty`
  (`091500_394_Web_Sus_Announcement_261202_2.xls`, linked as "Faulty example file (Fehlerhafte
  Beispieldatei)" beside the file drop) holds the same public row plus three invented rows
  (Testdaten), one of them with a wrong ISIN check digit (`XT000TEST058`, the file's row 4).
  Dropping it shows the refusal rule on the drop field: refused with "row 4: XT000TEST058 is no
  valid ISIN (format or check digit)", nothing written, the current suspensions unchanged. The
  readiness check downloads it from the live site and runs plan 394's connector, mapping and row
  check on it (the plan row from the live plans sheet); it drops nothing.
- `GET /api/suspensions`; block `suspension-list` on the pages
  `/dbg-de/maerkte-services/handel/aussetzung-der-preisfeststellung` and
  `/dbg-en/markets-services/trading/suspension-of-price-determination`.

### The PDF as it is (pdf-as-is, file-as-is)

The public daily notice "Bekanntmachung Freiverkehr (Open Market) – Aussetzung der
Preisfeststellung" (same URL every day) is read once a day, one request per run, and kept
unchanged in D1: only its header (`%PDF-`) is checked and its date read from the creation date of
its info dictionary. An unchanged file (same SHA-256) is not written again. The Worker serves it on
the group host at `/dbg-de/feeds/dokumente/sus-announcement.pdf`; the suspension list links it
with its date.

## Order 167: IR announcement details (plan 9600)

The three IR lists (ad-hoc, voting rights notifications, other regulatory announcements), in German
and English, link each item to its detail page on www. Plan 9600 copies those details to the
showcase, so a list item links to our page once it is live.

| Plan | Connector | Target | Source | Every |
|---|---|---|---|---|
| IR-Mitteilungen | `www-announcements` | `announcement-pages` | `https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services` (named for the monitor; the connector reads the six lists itself) | `15m` |

- **Reading the lists:** the six lists as `/api/news` reads them (whole lists, about 1,000 items
  on 3 Dec 2026), one page after the other, each list page cached 15 minutes, with 20 s a list
  (the news cache's background budget; the visitor's 6 s cut the long lists in the cron).
- **Reading a detail:** one at a time, at least 2.5 s apart, with a browser's user agent, at most
  25 a run (`per run`) and none started after 150 s. The newest first in each list, the lists in
  turn.
- **When www refuses:** the first 403 or 429 (a detail or a list page) stops the run. The monitor
  lists the run as failed with www's answer, and `/api/status` `importPlans.announcements` has it
  as `stopped`. The plan tries again at its next run (the runner's retry: at most 15 minutes).
- **Pages that are already there:** before a detail is read, its path is asked on the site's
  preview (aem.page). A page there that this plan did not write is left alone and counted
  (`exists`), so nothing in DA is overwritten. A detail www does not have (404, or a page without
  text) counts as `failed` and is tried again in later runs, three times at most.
- **The page** (`import/announcements.js`) is under the list item's path, lower-cased as
  `showcaseUrl` is (`/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/<name>-<id>`):
  - the IR breadcrumb;
  - www's title and date line ("Erschienen am: …", "Datum: … 07:45" for ad-hoc);
  - the summary (text-highlight);
  - the text with its tables as table blocks (www's layout tables unwrapped), links absolute to
    www, attached PDFs linking to www's files. A table that stood inside www's 728 px layout table
    (the voting rights notices) keeps that width on phones and scrolls sideways, as on www
    (`spaced wide auto`); one on its own fits the column (`spaced`). On phones the text is www's
    17/23 px (template `announcement`, `styles/styles.css`);
  - the source line in the page language ("Quelle: www.deutsche-boerse.com (Originalmeldung),
    automatisch übernommen am …" / "Source: … (original announcement), copied automatically on
    …");
  - metadata: Template `announcement`, `lang`, Description (the first sentence of the first line
    that says something), the IR sidebar contact.
  German pages show what www's German page shows; for voting rights that is the English EQS text.
- **Publishing:** stored in D1 `docs` (feed `announcement`), served to the admin service by the
  overlay (`/_overlay/…`, for an announcement path only for such a row), then previewed,
  published and checked on aem.live with the site's key, as order 162's notices are.
- **A list read only partly** (since order 184): the 20 s budget or a failed page can end a list's
  paging early (the 14:11 UTC run on 3 Dec 2026 read 150 of the English regulatory list's 190
  items while www was slow). The run record's `source` step names each list with its items, www's
  total and whether the read was cut; `/api/status` `importPlans.announcements.partial` names the
  short lists with their last full read; the counts hold that read (the short list's known pages
  count by their state), and the readiness line warns. Items missing from a short read are never
  treated as gone: nothing of them is read, written or removed, and the next full read clears it.
- **List reads** (order 190). Each list page comes fresh from www, one after the other at the
  plan's pace (2.5 s apart, 60 s a list): the 15-minute edge cache of each page on its own mixed
  moments when www changed a list (3 Dec 2026, evening: www removed voting-rights items, and an
  item at a page break was on neither page we held). A read with fewer or more items than www
  states is a short read (counts held from the last full read). A list whose first page www does
  not answer (a 404 at 19:26 and 22:26 that day) is a short read of that list with www's answer
  (`partial[].failed`, named in the readiness line); the other lists are read, and only all six
  failing, or a 403 or 429, stops the run. An item www no longer lists is never treated as gone.
- **Items only www's sitemaps list** (since order 190). www's group sitemaps still list older
  announcements no list on www shows any more (373 on 3 Dec 2026: 183 German, 190 English, about
  2018-2021). The sheet's `sitemap` column on row 9600 switches them on: empty is off, a number caps
  how many are ever taken (the pilot: `25`), `all` takes them all.
  - **The source:** the first run with the column set reads the two sitemap indexes
    (`/service/sitemap/dbg-de|dbg-en/sitemap_index.xml`) and each file they list (gzip; one per
    language on 3 Dec), four www requests at the plan's pace, and keeps the announcement details
    among them in D1 (`announcement_sitemap`: path, www address, list, language, www id). Later runs
    never read the sitemaps again.
  - **The order:** the list items first, then the sitemap items in what room is left of the run's
    25, newest first by www id, at the same pace (2.5 s apart, none started after 150 s, a browser's
    user agent, the first 403 or 429 stops the run). An item a list shows is a list item, never a
    sitemap item.
  - **Gone:** www's 404, 410 or a redirect (seen, not followed) means the page is gone: it is
    recorded as `gone`, never written and never read again.
  - **The copy:** the same detail page, existence check, overlay, search type and hand-back as a list
    item. www files all of these items in the ad-hoc folder whatever their kind (voting rights,
    managers' transactions, capital market information), so the copy sits there too, with the ad-hoc
    list in its breadcrumb, as www shows it. The fields a list would give come from the detail page:
    the date is www's date line, the type is the folder's list, the issuer is in www's title.
  - **Counts:** the run record and `/api/status` `importPlans.announcements.sitemap` count them
    apart; the list items' figures do not change. The readiness line warns while any are left.
- **The IR sign-up teaser** (page version 3, order 190). www shows "Unser Anmeldeservice" / "Our
  Sign-up Service" at the top of its footer on every IR announcement detail (434 px at 1280, about
  500 px at 390: the near-constant gap the pilot measured, list and sitemap copies alike). The IR
  pages of the site and the hand-imported notice end with it as a teaser block; a copy now does
  too, in the form most IR pages have (the picture from the site's media, the link to our sign-up
  page).
  - **Older copies:** a copy of page version 2 (its text is current) counts as copied and gets the
    teaser from its stored copy, previewed and published again: no www read. Only with the sheet's
    `refresh` column on row 9600: empty is off, a number caps how many are ever refreshed (the
    pilot), `all` refreshes the rest. After the run's copies, in the time left, at most 50 a run;
    the sitemap items first, then the list items, each newest first by www id. A copy below
    version 2 is copied from www again, as before.
  - **Counts:** `/api/status` `importPlans.announcements.refresh` (total, refreshed, failed this
    run, left, cap); the readiness line warns while copies wait.
  - **No change in the feed:** a refresh publishes the unchanged text again, so `/api/changes` and
    `.atom` (type announcement and all) leave out a publish within 10 minutes of the plan's refresh
    of that path (`announcement_pages.refreshed`, the time of the publish); the default view shows
    pages only anyway. The first copy, a later publish and an unpublish of the path stay.
  - **Room in the change log:** each refresh adds about 3 to 4 admin log entries to the 24 h
    window `/api/changes` reads (at most 10 pages of 1,000). The plan refreshes nothing in a run
    while dbg-com's last full log read needed 8 pages or more, or was cut; `refresh.waiting` and
    the readiness line say so, and the refreshes go on as older entries leave the window.
  - **The share image** (page version 4): a copy sets `Image` to `/default-meta-image.png` in its
    metadata, as www's notices have none of their own; without it, the teaser's picture (the
    page's first) had become its og:image and its image in the query index. The refresh brings
    the copies of version 3 first, before the run's copies (at most 50 a run), then the rest.
  - **Its date in search:** `/api/search-index.json` and `/api/search` give an announcement copy
    its own date (www's date line, kept per copy in `announcement_pages.published`, noon UTC), not
    the time it was copied: the date a result shows, "newest first" and the date filter. The date
    of the copies written before comes from their stored copy, without www (at most 500 a run;
    www's forms "17.09.2026", "Datum: 14. Nov.. 2023 10:45", "Oct 15, 2026"; a copy without a date
    it can read keeps its time and is marked, so it is not read again).
    The sitemap has no lastmod; the change feed shows publish times, as it should.
  - **What stays as it is:** the rest of the gap is www's own spacing (its text in 60 px-spaced
    boxes and the empty layout tables of the EQS text, which the copy leaves out), its scripts, and
    the table styling of the site's table block on phones (www lays the voting rights tables out
    536 px wide with taller rows, the copy 728 px wide in a box that scrolls sideways).
- **Page version:** `ANNOUNCEMENT_VERSION` (2 since the pilot): a page copied by an older version
  is copied again in the next runs, read from www once more. Only the plan's own pages: a page of
  the site (`exists`) is never read or written. Raise it only when the page itself changes.
- **State:** `announcement_pages` (path, state `copied`, `exists` or `failed`, tries, version) and
  `announcement_status` (the last run in counts, for `/api/status`).
- **The pilot:** `limit` `5` copies the 5 newest of each list (30 pages). Without `limit` the
  backfill runs: about 1,000 details at 25 a run, every 15 minutes, which is about 10 hours. After
  the backfill a run reads only the details that are new in the lists.
- **Where the pages show:** `/api/news` gives `showcaseUrl` once a page is in the query index (an
  item not copied yet keeps linking to www). The site search derives the type `announcement`
  ("Mitteilung" / "Announcement") from the path and ranks it after every editorial page that
  matches (by date as before). The page archive copies them as any published page (at most 20 new
  versions a cron run, so it keeps up with 25 every 15 minutes). The change feed (`/api/changes`)
  lists each publish as `type: announcement`, which since order 167b is out of its default view
  (`type=page`): `type=announcement` shows them, `type=all` both.
- **Handing a page back to editors** (order 167b). The plan's copy is served by the overlay,
  which the admin service asks before DA. So a DA document at the same path is not what a preview
  takes, as long as the copy is there. To take one announcement over in DA:
  1. Sign in on the showcase and open the import monitor
     (`https://deutsche-boerse.goeslive.today/migration-status/import-center`, the same sign-in as
     the status pages).
  2. Under "Hand an announcement back to editors", paste the announcement's address on the showcase
     or on www, or its path, and choose **Hand back**. The answer names the path. From now on the
     overlay answers 404 there, and the plan never copies the path again (state `released`).
  3. Open the DA document at that path ("Open the DA document"; create it there if it does not
     exist yet), then **Preview** and **Publish** it in DA or with the Sidekick. Until you do, the
     preview and the live site keep the plan's last copy; nothing is previewed, published or
     unpublished by the hand back itself.
  4. Changed your mind? **Undo** next to the path in the list "Handed back" makes the copy the
     plan's again; its next run copies it anew from www and publishes it over the DA document's
     preview. Without a copy stored the path is forgotten, and the next run copies it unless the
     site already has a page there.
  The same as an API, signed in or with the import token: `GET /api/import/announcements` lists the
  paths handed back (`path`, `by`, `at`); `POST /api/import/announcements` with `{ "path": "…" }`
  hands one back, with `{ "path": "…", "undo": true }` takes it back (400 for a path that is no IR
  announcement detail, 409 for an undo of a path not handed back). `/api/status`
  `importPlans.announcements.released` counts them; the readiness line names them.
- **Tests:** `test/announcements.test.mjs`, `test/announcement-plan.test.mjs`,
  `test/site-search-announcements.test.mjs`, `test/order167-readiness.test.mjs`,
  `test/import-center-release.test.mjs`, `test/dbg-edge-changes-type.test.mjs` (the change feed's
  `type`, see docs/api/README.md).

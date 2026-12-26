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

Since order 209 a plan may also carry a **file-name pattern** (column `pattern`), for files whose
names carry no plan number, such as host print reports named after their business date:
`sr<YYYYMMDD>.txt`. A pattern is literal text (letters in any case) with the placeholders
`<YYYYMMDD>` or `<YYMMDD>` (the business date, at most one; it must be a real day), `<HHMMSS>` and
`*` (any text); the whole name must match. The routing (`planForFile`, before anything is
stored):

1. a name with a plan number (`HHMMSS_<plan>_<name>.<ext>`) goes to that plan, as before, even
   when a pattern would match it too; a number no plan has is refused;
2. otherwise the patterns of the sheet's plans: exactly one must match, and that plan gets the
   file and its business date; a name that two patterns match is refused as ambiguous
   (`ambiguous-file-name`, naming both plans); a name that none matches is refused
   (`bad-file-name`, naming both rules).

### Plan columns (DA sheet `/import-plans`)

| Column | Content |
|---|---|
| `plan` | the plan's name, shown in the monitor |
| `number` | the plan number, 1 to 6 digits, once per sheet: the number in a file name routes the file here |
| `connector` | `csv`, `xls`, `zip-csv` or `pdf-as-is` (`xls` and `pdf-as-is` built in order 162); order 167: `www-announcements` (reads its own source, see below); order 209: `eurex-trading-report` (a sectioned host print report) |
| `target` | where the rows go: `eurex-products` (the product search's Eurex rows), `noop` (read and count, write nothing); order 162: `md-products`, `md-vendors`, `suspensions`, `file-as-is`; order 167: `announcement-pages`; order 209: `eurex-trading-volumes` |
| `sheet` | an Excel plan's sheet (order 162, for example `Meta data`); without it the first sheet |
| `columns` | the mapping, `COLUMN=field; COLUMN=field`: which column of the file fills which field of the target |
| `source` | an https URL (read as is), a public page's URL together with `link` (the file's link on that page, for files whose path changes), or `drop` (only through the file drop in the monitor) |
| `link` | with a page as source: the end of the file's link, for example `productlist.csv` |
| `every` | how often, `15m` to `…d`; not needed for `drop` |
| `active` | `yes` or `no` |
| `limit` | order 167: at most this many items of each list, ever (the pilot: `5`); empty for all |
| `per run` | order 167: at most this many items in one run (default 25) |
| `minutes` | order 203: the minutes of the hour the plan may start at (`4, 19, 34, 49`): it starts only in one of them, at most once per interval; empty: whenever its interval has passed |
| `pattern` | order 209: a file-name pattern a dropped file without a plan number routes by (`sr<YYYYMMDD>.txt`), see File names; empty: number routing only |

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
| 9394 | the daily notice PDF | `pdf-as-is` | `file-as-is` | none | since order 210 the FWB notices list with link `Sus_Announcement.pdf`, every `1d` (before: one notice's fixed blob URL); since 25 Dec 2026 the list's own search for "Aussetzung" (below) |

### Market data vendor list (plans 367 and 250)

- `import/vendors.js`: `productsFromRows` (ID a number, once; IPRODUCT not empty; SORTORDER a
  number or empty; `family` and `access` from the name around its last slash: `/Real-time`,
  `/Delayed`, `/Member Connection` or a sub-vendor), `pairsFromRows` (numbers only, each pair
  once). One bad row refuses the file; each file replaces its table (`md_products`, `md_pairs`)
  in one batch and the run says what was added, changed and removed.
- Names: since order 198 from the vendor master (plan 187, below). For a vendor number the master
  lacks, `matchVendors` gives it the name and address of a public vendor of Market Data + Services when the number's set of product names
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
- The showcase's files: `import/showcase-files.js` builds them in DBG's format from the public
  reference (`;`, Windows-1252, invented product and vendor numbers);
  `GET /api/import/sample/vendor-products`, `vendor-pairs` and (order 198) `vendor-master` hand
  them out (linked beside the monitor's file drop), `tools/mds/build-files.mjs` writes them to
  disk. The pages say the data
  comes from the public vendor list.
- `GET /api/vendors`, `GET /api/vendors/{id}` (docs/api/README.md); block `vendor-list` (A to Z,
  search, the Product facet with vendor counts, 10/25/50/All per page) and `vendor-detail`.

### Market data vendor master (plan 187, order 198)

- The file: `<HHMMSS>_187_vendor.csv`, read by the `csv` connector as it is (`;` or `,`, UTF-8 or
  Windows-1252). Columns `ID`, `ID_P_CONTRACT`, `NAME`, `URL`, `STRASSE_POSTFACH`, `PLZ_ORT`,
  `PLZ_LAND`, `PHONE`, `FAX`. One row per vendor and contract: an ID comes once per contract, a
  contract may belong to several vendors, the pair is unique.
- The plan row: number 187, connector `csv`, target `md-vendor-master`, columns
  `ID=id; ID_P_CONTRACT=contract; NAME=name; URL=url; STRASSE_POSTFACH=street; PLZ_ORT=city;
  PLZ_LAND=country; PHONE=phone; FAX=fax`, source `drop`.
- `import/vendors.js` `masterFromRows`: one vendor per ID with its sorted contracts; every text
  field trimmed (a name may end in a blank), an empty one null (`URL`, `PHONE`, `FAX` may be empty
  in every row). One bad row refuses the file, naming the row: an ID or contract that is no whole
  number, an empty name, a pair that repeats, rows of one ID that differ in name or address
  (`NAME`, `STRASSE_POSTFACH`, `PLZ_ORT`, `PLZ_LAND`; for URL, phone and fax the first one given
  counts).
- The store (`import/vendor-store.js` `writeMaster`): the file replaces `md_master` (one row per
  vendor) and `md_contracts` (vendor, contract) in one batch; the run says what was added,
  changed (a field or the contracts) and removed, counted by vendor.
- The vendor list: a vendor number the master has takes its name, address, website, phone and fax
  from it (`nameSource: master`) and lists its contracts; one the master lacks keeps the public
  match (`public`) or none (`none`, with the reason). A vendor of the master without products is
  listed without products, as the public vendor list is. The readiness line says how many names
  come from the master and how many from the public list.
- The showcase's file: `GET /api/import/sample/vendor-master` (linked beside the file drop).
  Names and addresses of the 136 public vendors, the 250 file's invented vendor numbers (the 7
  vendors without products after them), invented contract numbers (27 vendors on two contracts,
  19 contracts shared by two vendors), URL, PHONE and FAX empty, 15 names ending in a blank:
  163 rows. After the three files are dropped, all 136 vendors are named from the master.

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


**Order 210: the notice from www's current link.** On the cash market's FWB notices list every
suspension has its own PDF, all named `Sus_Announcement.pdf`, each under its own blob id; the
fixed blob URL plan 9394 first had was one notice (of 2 Dec 2026), so the plan read a frozen copy.
With the list page as source and `Sus_Announcement.pdf` as link, every run reads the page, takes
the newest notice it links (`linkOn`: of several links with the ending, the highest
`/resource/blob/<id>/`; www gives every new file a new id), then reads that PDF at least 2.5 s
later (`LINK_GAP_MS`), both with a browser's user agent; a 403 or 429 stops the run. The kept notice
keeps its own date (its /CreationDate) and its own URL as source; a notice older than the one kept
never replaces it; every run is recorded as a check (D1 `file_checks`), so `/api/suspensions`
gives `pdf.checked` beside `pdf.read` (when it last changed) and the readiness line says
"unchanged at www since …, checked …" instead of warning when only the notice stayed the same,
and "not read for N days" when the plan did not look.

**Since 25 Dec 2026: the list's search as source.** The FWB notices list holds every kind of notice
(about 211,000) and shows the newest 10. After the 23 Dec batch of admissions and delistings no
suspension was among the 10, and every run failed ("links no file ending in
Sus_Announcement.pdf"). The source is now the search form of the same page, for "Aussetzung", 50
results, newest day first:
`https://www.cashmarket.deutsche-boerse.com/cash-de/Informieren/fwb-bekanntmachungen/fwb-bekanntmachungen/4312342!search?query=Aussetzung&hitsPerPage=50&sort=sDate%20desc`.
It lists the suspensions of earlier days too, so a day without a new one keeps the last notice and
counts as a check. 50 results, because within a day the search does not sort by blob id: on 25 Dec
the newest notice was the 16th result.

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
- **Editorial override: taking a page out of the feed** (order 167b). The plan's copy is served by the overlay,
  which the admin service asks before DA. So a DA document at the same path is not what a preview
  takes, as long as the copy is there. To take one announcement over in DA:
  1. Sign in on the showcase and open the import monitor
     (`https://deutsche-boerse.goeslive.today/migration-status/import-center`, the same sign-in as
     the status pages).
  2. Under "Editorial override: take a page out of the feed", choose **Browse pages**, a folder and
     the page (the six lists in both languages, their pages from the query index with the dates of
     `/api/news`, newest first, with a filter), or paste its address on the showcase or on www.
     Then choose **Take out of the feed**. Adobe asks you to sign in first, because the document is
     created in your name. The page then comes back with the result:
     - The full announcement is now a document in DA at the same path, made from the stored copy:
       headline, text, tables, links, sign-up teaser and metadata.
     - If DA already has a document there, it is kept unchanged, and the result says so.
     - If the plan has no stored copy of the page, the result says that the editor starts empty.
     - If DA does not take the document (no write access, no answer), the page stays in the feed,
       and the result says why.

     Once the document is there, the overlay answers 404 for the path, and the plan never copies it
     again (state `released`).
  3. Open the document ("Open the page in Document Authoring"), change it, then **Preview** and
     **Publish** it in DA or with the Sidekick. Until you do, the preview and the live site keep the
     plan's last copy; nothing is previewed, published or unpublished by the override itself.
  4. Changed your mind? **Reconnect to the feed** next to the path in the list "Pages
     out of the feed" makes the copy the plan's again; its next run copies it anew from www, and
     that version replaces what is online. The DA document is kept. Without a copy stored the path
     is forgotten, and the next run copies it unless the site already has a page there.

  The document is written with the editor's own Adobe sign-in (`import/take-out.js`): the callback
  of the sign-in gate gets a fresh access token, creates the document with it and forgets it. The
  Worker stores no token and needs no key for DA. DA checks the editor's write access to the site,
  and the document's history names the editor.

  The same as an API: `GET /api/import/announcements` lists the paths out of the feed (`path`,
  `by`, `at`), signed in or with the import token. `POST /api/import/announcements` with
  `{ "path": "…" }`, signed in, answers with `signIn`, the address the browser goes to; the
  callback returns to the import center with the result in the cookie `dbg_override` (`state`
  `released` or `failed`, `document` `created`, `kept` or `none`, `message`). The import token
  gets 403, as it has no editor. `{ "path": "…", "undo": true }` puts a path back, signed in or
  with the import token (400 for a path that is no IR announcement detail, 409 for an undo of a
  path not out of the feed). `/api/status`
  `importPlans.announcements.released` counts them; the readiness line names them.
- **Tests:** `test/announcements.test.mjs`, `test/announcement-plan.test.mjs`,
  `test/announcement-take-out.test.mjs`,
  `test/site-search-announcements.test.mjs`, `test/order167-readiness.test.mjs`,
  `test/import-center-release.test.mjs`, `test/dbg-edge-changes-type.test.mjs` (the change feed's
  `type`, see docs/api/README.md).

## Order 203: Eurex circulars (the circulars plan)

The circulars and newsflashes our two circulars lists show (`/ex-en/find/circulars`,
`/ex-de/ressourcen/rundschreiben`) become pages of dbg-eurex: those of the last 12 months, then
each new one. Connector `eurex-circulars`, target `circular-pages` (`import/circular-plan.js`, the
page in `import/circulars.js`). It follows plan 9600 throughout.

- **Read:** both lists as www.eurex.com has them (the source of `/api/news?source=eurex-circulars`),
  each page fresh, one after the other, at least 2.5 s apart, 60 s a list; items older than 12
  months are left out. A list whose first page does not answer is read short (`partial`, with
  www's answer); the other list is read; both failing, or a 403 or 429, stops the run.
- **Copy:** each circular without a page, newest first over both lists, at most 25 a run, none
  started after 150 s, one page at a time 2.5 s apart with a browser's user agent; the first 403
  or 429 stops the run. A circular www does not answer is failed and tried again (three times),
  before new ones and without using up the pilot's cap.
- **Path and twin:** www's own path, lower-cased as `showcaseUrl` has it
  (`/ex-en/find/circulars/circular-5799418`, a newsflash
  `/ex-en/find/circulars/eurex-readiness-newsflash-…-5745620`); the German twin under its own
  (`/ex-de/ressourcen/rundschreiben/circular-5799388`). Twins share the circular's number
  (`083/2026`, kept per copy); www names no language alternates for them.
- **The page:** the blocks of the first Eurex batch's circular page: breadcrumb (Eurex, Find, the
  list, the title), the Find sub-navigation, the topline (www's date line, "Eurex"), the h1 and
  teaser line, the text (paragraphs as www breaks them, links absolute to www), its tables as
  `table` blocks (www's "Further information" table: recipients, contact, authorized by),
  `further-information` with the attachments as links to www (the PDFs stay www's files), the
  footer teaser of the www page (`teaser shapes`), then the source line in the page language and
  the metadata (Image: the default share image, Theme: `eurex` as every Eurex page has it, Title,
  Description: the teaser line). Page version 2 (order 203b) added the theme: the pilot's copies
  of version 1 rendered without the Eurex stylesheet; a copy of an older version gets it from its
  stored page, published again before new circulars, without a www read.
- **Never over a document of the site:** a path dbg-eurex's preview already answers that this plan
  did not write (no `docs` row of feed `circular`) is left alone and counted (`exists`).
- **Never gone:** a circular a list stops showing keeps its row and its copy and still counts.
- **Publish:** stored in D1 `docs` (feed `circular`), served by the overlay (`/_overlay/…` answers
  for a circular path only for such a row), previewed and published on dbg-eurex with dbg-eurex's
  own site API key (`ADMIN_API_KEY_EUREX`, role basic_publish). Without that key the plan reads
  nothing and says so in `/api/status`. dbg-eurex needs a BYOM overlay in its site configuration
  (`content.overlay`: `https://eurex.goeslive.today/_overlay`, markup), as dbg-com has one.
- **Pilot:** the `limit` column caps how many circulars are ever taken (over both lists).
- **Runs:** every 15 minutes at the `minutes` 4, 19, 34, 49, never with plan 9600 (11, 26, 41, 56).
- **Lists, RSS, `/api/news`:** an item with our copy links it (`link`, `showcaseUrl`), the others
  www; RSS's `<link>` is `link`, its `guid` stays www's URL. Since order 203d the links are joined
  when an answer is served (from the query index and the plan's `circular_pages`, read at most
  once a minute per Worker instance), so a cached list links a copy published after its read.
- **Change feed and search:** type `circular` (`/api/changes?type=circular`, not in the default
  `page` view); search types the German copies `circular` too, ranks the circulars after the
  editorial pages by relevance, and shows each under the circular's date.
- **Counts:** `/api/status` `importPlans.circulars` (total, copied, exists, failed, left, limit,
  stopped or error without URLs); the readiness line warns while circulars are left.
- **Attachments (order 203b):** each attachment PDF of a circular's "Further information" list
  (the 218 circulars of the 12 months carry 211, 50.6 MB, median 0.2 MB, the largest 1.8 MB) is
  read with its circular, at the plan's pace and within the run's limits, checked to be a PDF and
  kept as it came in D1 `files` (as the suspension PDF), served from eurex.goeslive.today under the
  circular's list: `/ex-en/find/circulars/files/<www id>/<name>.pdf` (German:
  `/ex-de/ressourcen/rundschreiben/files/…`). The page links our copy; www only for a PDF not
  copied yet, failed or larger than 1,950,000 bytes (a D1 row holds at most 2,000,000). A failed
  PDF is tried again in a later run (three times), before new circulars; when it is kept the
  stored page gets its link and is published again (no new read of the circular). A PDF linked
  inside a circular's text stays a link to www. Each PDF's state in `circular_files`; the counts in
  `importPlans.circulars.pdfs` (total, copied, failed, left, large, bytes) and the readiness line.
  Kept until removed: no expiry; the D1 database IMPORTS is in the EU jurisdiction.
- **In-text pictures (order 207, page version 3):** 46 of the 218 copies of 4 Dec have pictures in
  their text, 52 in all, 12 distinct: the decorative Eurex Support banner (alt "") of 40 English
  newsflashes and 12 content pictures (tables, diagrams, with alt text) of 3 English-German pairs.
  The copies first kept www's picture URL; the Edge Delivery preview fetches such a picture from
  www.eurex.com at every preview, and www refused some of those fetches (`about:error` on 4
  newsflash copies of 4 Dec, the same banner was taken on 36 others), as the Eurex importer found
  (order 51, its DA media copies). So the plan keeps each distinct picture (JPEG, PNG, GIF, WebP,
  checked by its bytes, at most 1,950,000 bytes) once in D1 `files`, read at the plan's pace with
  its circular, served from eurex.goeslive.today under the list as the PDFs
  (`…/files/<www id>/<name>`), and the copy points to it; alt stays as on www. A circular whose
  picture failed waits (failed, tried again, three times); a picture given up (too large, failed
  three times, not one of www's raster blobs) becomes a link to www with its alt text, or is left
  out when decorative, so no copy loads a picture from www. A 403 or 429 for a picture stops the
  run, the circular is copied at the next one. A copy of version 2 gets version 3 from its stored
  page (pictures read once each, no new read of the circular), published again where that changes
  it. The state of each picture in `circular_pictures`, the counts in
  `importPlans.circulars.pictures` (as `pdfs`).

## Order 209: Eurex host print reports, daily trading volumes (plan 9620)

Plan 9620 of `/import-plans` takes the Eurex host report "Trading Quantities", a print-style text
file named after its business date: connector `eurex-trading-report`, target
`eurex-trading-volumes`, source `drop`, no schedule, pattern `sr<YYYYMMDD>.txt`. It is dropped
like any file (the monitor, or the token route); its name routes it by the pattern (see File
names) and gives the business date.

### The print-report connector (`import/print-report.js`, `import/trading-report.js`)

`parsePrintReport(text, config)` reads any sectioned print report by its configuration (the
title line, the header lines, the sections with their title lines and columns, sections to read
past); `TRADING_QUANTITIES` is the configuration of this report, so another report with other
titles reuses the parser with its own. The reading:

- **Lines:** CR, CRLF and LF may all be in one file (they are here: CR for the header lines, CRLF
  for some blank lines, LF for the rest); trailing spaces are trimmed; a tab is refused, because
  it would move the columns. The title and header lines are aligned print lines too: since order
  209b their patterns allow runs of spaces between words, numbers and punctuation (`Total of
  7710 contracts in    761 series.`), anchored to the whole line; the showcase file prints them
  padded that way.
- **Sections:** found by their title lines (trimmed, spaces collapsed); each must be there once.
  Everything between a title and its first dashed line is the column header; after it a dashed
  line is skipped, a line without a number after its first word is a caption ("SUM OF OPTIONS
  PRODUCTS") and skipped, every other line is a row.
- **Columns by position, not only by spaces:** most rows of the Futures Market Overview have no
  volume, so splitting on spaces alone would move the figures. A row with fewer cells than columns
  is placed by the dashed line's segments (one per column), else by the right edges of the
  section's full rows. Each cell must be what its column holds (whole numbers, prices with four
  decimals, ratios with two, dates `YYYYMMDD`, product codes of 3 to 5 characters, which may start
  with a digit); a cell that is not is refused with its line.
- **Index Information** is read past: nothing of it is kept, stored or shown.
- **The checks** (each refuses the whole file, naming its section and the check; nothing is
  written): *SMO* is the sum of the options rows in all seven columns; *SMF* the sum of the
  futures rows; *SUM* = *SMO* + *SMF* (series; volume = calls + puts + futures; open interest and
  trades likewise); in the header Calls and Puts are *SMO*'s call and put volume, Options (tot.)
  = Calls + Puts, Futures (tot.) is *SMF*'s volume, the total contracts = Options + Futures, the
  series *SUM*'s; F*** is the sum of the F groups (volume and open interest), O***'s volume the sum
  of the O groups', F***'s volume sum *SMF*'s volume, O***'s call and put volume *SMO*'s; in the
  Futures Market Overview volume, open interest and trades per product add up to that product's
  row of the futures section, and every overview product is there. O***'s open interest is not
  checked against the O groups (it is *SMO*'s, not their sum). The title's date must be the
  business date of the file name. A blank cell counts as 0.
- **Size:** read whole, at most 20 MB (`maxBytes`, checked when the file is dropped). A report of
  3.3 MB and 42,500 lines is read and checked in about a quarter of a second.

### What is stored, the pages (`import/trading-plan.js`, `import/trading-pages.js`)

Only what the pages and the futures table need, in D1 (IMPORTS): `trading_reports`, one row per
business date (the header totals, every product group with its call/put ratio, the ten futures and
options products with the highest volume, the file and when it was imported), and
`trading_report_futures`, per business date and product the contract months that have a volume,
open interest or trades figure (the empty rows are not stored), written in batches of 100. The
newest 60 business dates are kept.

Then, on dbg-eurex, through its overlay and with its own key as the circulars plan publishes
(stored in D1 `docs`, feed `trading-volumes`):

| Page | en | de |
|---|---|---|
| one per business date | `/ex-en/data/statistics/trading-statistics/daily-trading-volumes/<YYYY-MM-DD>` | `/ex-de/marktdaten/statistik/handelsstatistik/taegliche-handelsvolumen/<YYYY-MM-DD>` |
| overview | `/ex-en/data/statistics/trading-statistics/daily-trading-volumes` | `/ex-de/marktdaten/statistik/handelsstatistik/taegliche-handelsvolumen` |

They sit under www's daily trading statistics: www lists them at
`/ex-en/data/statistics/trading-statistics`, whose German twin is
`/ex-de/marktdaten/statistik/handelsstatistik`. A day's page shows its business date in its
title and first line ("Business date: Wednesday, 9 December 2026"), never "today", with the header
totals, the product groups and their call/put ratio, the top futures and options products, the
file it came from and a link to its twin. The overview shows the newest business date stored
("Newest report: business date …") and lists every date, newest first. A report older than the
newest adds its own pages and its date to the list and never replaces the newest; the same date
dropped again replaces that day. A report marked Testdaten says so on its pages. A path dbg-eurex
already has as a page of its own is left alone (counted as `exists`).

### The futures-prices table: where volume, open interest and trades come from

`/api/market/eurex/futures/{product}` (and the futures-prices block) keeps www.eurex.com's quotes
(bid, ask, last, change, settlement) and takes volume, open interest and trades from the newest
imported report when that report is not older than the last completed trading day
(`api/trading-days.js`: Monday to Friday without the exchange holidays, a day completed at 22:00
in Frankfurt). Then all three come from that one report for every contract month (a month without
a figure there is 0 that day), the answer's `figures` is `{ source: 'report', date, file,
testdata }` and the block shows a trades column and the note "Volume, open interest and trades:
Eurex report for the business date …". Days are never mixed: either every month's figures are the
report's or every month's are www's. Otherwise (no report, an older one, the product not in the
newest) the figures are www's as before, `figures: { source: 'www' }`, no note.

### The showcase file

The monitor offers `sr<YYYYMMDD>.txt` beside the drop (`GET /api/import/sample/eurex-trading-report`)
for the last completed trading day. It is built from the Eurex futures figures the Worker already
read for the futures table (kept in D1 `futures_seen`, at most once in 10 minutes per product):
volume and open interest per contract month as www.eurex.com showed them, last as www's (figures
without any volume, as www shows them before a trading day starts, never replace kept ones). The rest
is invented and the file says so in a Testdaten line, which its pages show: trades, open, high and
low, two options products (OTST1, OTST2), the product groups, the Index Information row. Every
check holds. It makes no www read of its own; before the futures table was read once it answers
503.

## Feeding the showcase from a file transfer platform (order 198)

Our design for the showcase, not a description of any other system. A file transfer platform
that receives the files for the Import Center forwards each file as it arrives, one request per
file:

- `POST https://deutsche-boerse.goeslive.today/api/import/drop`
- `Authorization: Bearer <import token>`
- `x-file-name`: the file's name, URL-encoded, for example `091502_187_vendor.csv`
- the body: the file's bytes as they arrived, at most 100 MB, with their size in `content-length`
  (a larger file goes part-wise, below)

The plan number in the name (`HHMMSS_<plan number>_<name>.<ext>`) picks the plan of the sheet
`/import-plans`; its connector reads the file, its target checks and writes the rows, and the run
happens in that request: the answer comes when the import is done.

What the sender sees:

| Answer | When | What was written |
|---|---|---|
| 200, the run (`ok`, `plan`, `number`, `target`, `file`, `summary`, `title`, `steps`) | the file was read and written | the target's table or page |
| 400 `refused`, with the reason (the row and what is wrong) and the steps so far | one row is bad | nothing |
| 400 `bad-file-name` | the name does not follow `HHMMSS_<plan number>_<name>.<ext>` | nothing |
| 400 `unknown-plan` | no plan of the sheet has the number in the name | nothing |
| 401 `unauthorized` | no token, or a wrong one | nothing |
| 411 `length-required` | no `content-length` | nothing |
| 413 `too-large` | more than 100 MB in one request (the answer names the part-wise route), or an Excel or PDF file over 10 MB | nothing |

A sender retries only on a network error or a 5xx; a 4xx answer stays the same when the same
file is sent again. A file whose import did not finish ok stays stored for 7 days, so it can also
be imported again from the stored copy (`POST /api/import/drop/retry?key=<key>`, the `key` from the
answer's `stored`) without sending it again.

Sending the same file again:

- `md-products` (367), `md-vendors` (250), `md-vendor-master` (187): the file replaces its table
  again with the same rows; the run says 0 added, 0 changed, 0 removed.
- `suspensions` (394): the file's notice page (its date and number from the name) is written and
  published again with the same rows; the current suspensions stay the same.
- `noop` (the test plans): the rows are read and counted again; nothing is written.

An example with an invented file:

```sh
printf 'ID;ID_P_CONTRACT;NAME;URL;STRASSE_POSTFACH;PLZ_ORT;PLZ_LAND;PHONE;FAX\r\n7001;501;Alpha Testdaten GmbH;;Teststraße 1;60311 Frankfurt am Main;Germany;;\r\n' \
  | iconv -f UTF-8 -t WINDOWS-1252 > 091502_187_vendor.csv
curl -sS -X POST "https://deutsche-boerse.goeslive.today/api/import/drop" \
  -H "Authorization: Bearer $IMPORT_TOKEN" \
  -H "x-file-name: 091502_187_vendor.csv" \
  --data-binary @091502_187_vendor.csv
```

## Large files: stored in R2, read in parts (order 202)

Our design for the showcase. Every dropped file is stored in the R2 bucket `dbg-import-drops`
(EU jurisdiction, binding `DROPS` of the Worker) and the import reads it from there, so no file is
read into the Worker's memory whole. The file name picks the plan first: a file for an unknown
plan, or one the plan's connector does not read, is refused before anything is stored.

Sizes:

| What | Limit | Why |
|---|---|---|
| one request (a drop, or one part) | 100 MB (100,000,000 bytes) | the zone's request-body limit (Cloudflare Free plan) |
| a part (all but the last) | at least 5 MiB, all of one size | R2 multipart |
| parts of one file | 1 to 10,000 | R2 multipart |
| a ZIP | at most 200 files, unpacked at most 1 GiB | the Worker's CPU time per request |
| an Excel or PDF file | 10 MB | read whole |
| rows a target writes | 25 MB of row text per file | the Worker's memory (`noop` only counts) |

The part-wise route, for a file over 100 MB (the monitor's file drop uses it by itself, in parts
of 64 MiB):

1. `POST /api/import/drop/start` with `x-file-name`: the plan check; the answer has the `key` and
   `uploadId`.
2. `PUT /api/import/drop/part?key=<key>&upload=<uploadId>&part=<n>` for parts 1 to n.
3. `POST /api/import/drop/complete?key=<key>&upload=<uploadId>`: the parts put together and the
   file imported, with the drop's answer. A missing part or one of another size is refused (400
   `bad-parts`) and can be sent before completing again.
4. Or `POST /api/import/drop/abort?key=<key>&upload=<uploadId>` to give the upload up.

Reading: a ZIP by ranges, its end first (the end record, at most 64 KiB plus 22 bytes), then its
central directory as one range, then per entry its 30-byte local header and its data, unpacked as
a stream (`DecompressionStream('deflate-raw')`) and checked against the entry's size and CRC-32 at
its end. Each CSV, a dropped one or a ZIP entry, is decoded chunk by chunk (UTF-8 with or without
BOM, else read again as Windows-1252) and parsed as it comes, with the same rules as before. One
bad row still refuses the whole file and nothing is written; the steps are the same (`source`
with the file's `bytes`, `parts`, `key` and `storeMs`, then `read`, `map`, `write`). Code:
`import/drops.js` (routes), `import/drop-store.js` (the rules), `import/zip-ranges.js` and
`import/zip.js` (the ZIP), `import/csv.js` (`csvParser`, `readCsvStream`), `import/sources.js`.

Times: the steps' `ms` and the monitor's "Done after" are measured with the Worker's clock, which
only moves on I/O (a read from R2, a database call) and stands still while the Worker only
computes. For a large, CPU-heavy file (unpacking, reading rows) they are lower bounds: the drop of
a 149 MB ZIP answered "Done after 2.3 s" for a request of 7.2 s wall time and 4.1 s CPU time. The
real wall and CPU time of each request are in Workers Observability (the dashboard, Workers &
Pages -> dbg-edge -> Observability). The monitor's file drop says so.

Retention: a drop is deleted as soon as its import finished ok. Any other is kept for a retry and
the bucket's lifecycle rule deletes it 7 days after it was stored (an upload not completed within
1 day is aborted). `POST /api/import/drop/retry?key=<key>` imports a kept drop again (the monitor
offers "Retry" in the drop's outcome and in the recent imports); `GET /api/import/drops` lists the
drops of the last 7 days with their state and how long each is kept. Keys:
`drops/<YYYY-MM-DD>/<HHMMSS>-<plan>-<id>/<file name>` (UTC).

Tests: `test/dbg-edge-drop-store.test.mjs` (sizes, the 413 answer, parts, keys, retention),
`test/dbg-edge-zip-ranges.test.mjs` (the ZIP over ranges), `test/dbg-edge-csv-stream.test.mjs`
(the streamed CSV), `test/import-drop.test.mjs` (the routes with an R2 bucket in memory, the
monitor's part-wise upload).

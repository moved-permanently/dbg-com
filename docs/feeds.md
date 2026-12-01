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

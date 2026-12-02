# Getting the content out again: export and restore

Since order 103 the content of a site in Document Authoring (DA) can be exported with one
command, read only, so it never depends on one tool or one vendor:

```sh
DA_TOKEN=<your IMS token> node tools/export/export.mjs moved-permanently/dbg-eurex /some/folder
node tools/export/restore.mjs /some/folder --dry-run
# since order 129: a real restore, into a folder under /drafts/ only
node tools/export/restore.mjs /some/folder moved-permanently/dbg-eurex --prefix /drafts/restore-drill/2026-12-02
```

## What an export is

- Every **document** as DA stores it (`.html`: `<body><header></header><main>…</main><footer>`,
  blocks as `<div class="…">` tables, metadata as the `metadata` block), every **sheet** as DA's
  JSON (`.json`: one or more sheets with their rows, e.g. `redirects.json`, `/schedule`,
  `/darksite`), and every **media** file (images, SVG, PDFs, videos), including the folders DA
  keeps for a document's own images (`/folder/.document-name/…`).
- All under their DA paths: `/ex-en/markets.html` in DA is `<folder>/ex-en/markets.html`.
- `manifest.json`: org, site, time of the export, the number of folders, counts per type, the total
  size, and for each file `path`, `type` (document, sheet, media), `size`, `lastModified` (DA's,
  ms since 1970) and `sha256`; files that could not be read are listed under `errors`.

It reads the DA list and source APIs (`GET admin.da.live/list/…`, `GET admin.da.live/source/…`)
with the user's own IMS token from the environment (`DA_TOKEN`, or `IMS_TOKEN`), which is never
printed; it can only export what that user may read. It is polite: at most 3 requests at a time,
starts at least 100 ms apart, a retry after 429 or 5xx (waiting `Retry-After` where DA sends one,
else 1, 2, 4, 8 s), and it follows DA's continuation token for long folders. It resumes: run it
again into the same folder, and every file whose `lastModified` and `sha256` still match is kept
(an interrupted run leaves `.export-state.jsonl` for that).

Measured on 1 Dec 2026, from the showcase's workspace:

| Site | Files | Documents | Sheets | Media | Folders | Size | Time | Again (resume) |
|---|---|---|---|---|---|---|---|---|
| dbg-eurex | 388 | 173 | 3 | 212 | 50 | 43.4 MB | 44.6 s | 5.5 s, nothing fetched |
| dbg-com | 1,342 | 441 | 9 | 892 | 111 | 611.3 MB | 150.1 s | – |

## What an export is not

- **Preview and live state**: which documents are previewed or published, and when. That lives
  in Edge Delivery (the admin service's status), not in DA; after a restore every page has to be
  previewed and published again.
- **The admin configuration**: the site configuration (content source, CDN, headers, the query
  index configuration, access), API keys and secrets. That lives in the configuration service
  (`admin.hlx.page/config/…`) and is changed by an org admin.
- **Users and permissions**: who may read, write or publish (DA's permission sheet of the org, the
  IMS organisations).
- **The code**: blocks, styles and scripts are in the GitHub repository moved-permanently/dbg-com;
  the Worker's data (D1: imports, approvals, archive, instruments) is in Cloudflare.
- **DA's version history**: the export is the current version of each file.

## Restoring into a prefix (since order 129)

`restore.mjs <folder> [<org>/<site>] --prefix /drafts/<name>` writes every file of the manifest to
`<prefix><path>` in DA (`/ex-en/markets.html` → `/drafts/restore-drill/2026-12-02/ex-en/markets.html`):

- the prefix must be a folder under `/drafts/` (never previewed or published by the sites, not in
  the query index) with plain names; every target path is checked to stay inside it, so nothing is
  written elsewhere; without `--prefix` (or with one outside `/drafts/`) it refuses (exit 2);
- it first checks the export (every file against the manifest's sha256) and refuses before writing
  anything when one no longer matches;
- media first, then sheets, then documents, each `POST admin.da.live/source/<org>/<site><target>`
  as multipart `data`, with the export's polite limits (3 at a time, starts 100 ms apart, retries
  after 429 and 5xx);
- each written file is read back (`GET` of the same address) and compared with the manifest's
  sha256; a file that differs is reported as failed (exit 1);
- it resumes: a file verified under the same prefix (`.restore-state.jsonl` in the export folder)
  is not written again; run it again after an interruption.

DA only: nothing is previewed or published. `--dry-run` (also with `--prefix`) prints the uploads
without making them.

### The restore drill (order 129, 2 Dec 2026)

dbg-eurex, exported fresh and restored into the same site under `/drafts/restore-drill/2026-12-02/`,
from the showcase's workspace (Frankfurt time 05:36-05:40). The drill folder is left in place.

| Step | Command | Time | Requests | Result |
|---|---|---|---|---|
| Export | `node tools/export/export.mjs moved-permanently/dbg-eurex /tmp/drill/dbg-eurex` | 44.7 s | 52 lists, 389 reads | 389 files (173 documents, 4 sheets, 212 media), 51 folders, 43.4 MB, no errors |
| Dry run | `node tools/export/restore.mjs /tmp/drill/dbg-eurex moved-permanently/dbg-eurex --dry-run --prefix /drafts/restore-drill/2026-12-02` | not timed (seconds) | 0 | 389 uploads, all under the prefix, every file matches the manifest |
| Restore | `node tools/export/restore.mjs /tmp/drill/dbg-eurex moved-permanently/dbg-eurex --prefix /drafts/restore-drill/2026-12-02` | 81.1 s | 778 (389 writes, 389 read-backs, no retry) | 389 written, 389 read back with the manifest's sha256, 0 failed |
| Again (resume) | the same | 0.2 s | 0 | 389 already there |
| Compare | a listing of the restored folder (read only) | not timed (seconds) | 52 lists | 389 files in 51 folders: 173 documents, 4 sheets, 212 media, as the export; no file missing, none extra |

DA stores the uploads byte for byte: every document, sheet and media file came back with the
sha256 it was exported with. The copy is not previewed (`main--dbg-eurex--moved-permanently.aem.page/drafts/restore-drill/2026-12-02/ex-en/markets` 404) and not reachable on the brand host (the Worker answers 404 for `/drafts/`); the original pages are unchanged.

### A real restore over the original paths (runbook)

Not offered by `restore.mjs` (the prefix is required); it would need its own order and go. What it
would add to the drill:

1. Freeze editing of the site (authors, the import plans and the schedule of order 92), and export
   the current state first: the export taken before the restore is the way back.
2. Check the export to restore: `--dry-run`, every file matching its manifest.
3. Write it over the original paths: as the drill, media, sheets, documents, each read back. At the
   drill's pace that is about 0.21 s and 2 requests a file: dbg-eurex (389 files) 81 s and 778
   requests, dbg-com (1,342 files, 611 MB) about 5 minutes and 2,700 requests plus the time for the
   larger media. Files in the site that are not in the export stay (DA has no "make the folder
   equal"): list them from a fresh export and decide.
4. Preview and publish again: DA holds the sources only; every page and sheet has to be previewed
   and published (the admin service's bulk preview and publish, its own limits), then re-indexed.
   For dbg-eurex: 173 documents and 4 sheets; until then aem.live serves what it had.
5. Not covered by an export, so checked or restored by hand: the site configuration (content
   source, CDN, headers, the query index configuration, access), secrets and API keys, users and
   permissions, the code (GitHub) and the Worker's data (D1); DA's version history.
6. Compare: the query index (counts per type), the nightly content health check over all pages,
   the readiness check, spot checks of pages with images and of the sheets (redirects, the
   dark-site sheet, the product sheet of order 126).

### How a restore would go (order 103's plan, for reference)

A real restore over the original paths would:

1. Check the export: `restore.mjs … --dry-run` with no mismatches.
2. Upload media first, then sheets, then documents (so the documents' images exist when they are
   previewed), each with `POST` to the DA source API as multipart `data`, as the showcase uploads
   its own documents today; into an empty site, or with a list of what would be overwritten.
3. Preview, then publish the pages (the admin service's bulk preview and publish), and re-index.
4. Compare: the site's query index, a crawl of the pages (the nightly content health check) and
   spot checks.

Code: `tools/export/da.mjs` (tests `test/export-da.test.mjs`, with a fake DA), `export.mjs`,
`restore.mjs`.

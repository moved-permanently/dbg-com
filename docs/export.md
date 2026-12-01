# Getting the content out again: export and restore

Since order 103 the content of a site in Document Authoring (DA) can be exported with one
command, read only, so it never depends on one tool or one vendor:

```sh
DA_TOKEN=<your IMS token> node tools/export/export.mjs moved-permanently/dbg-eurex /some/folder
node tools/export/restore.mjs /some/folder --dry-run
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

## How a restore would go

This version has the **dry run only**: `restore.mjs <folder> [<org>/<site>] --dry-run` prints, for
every file of the manifest, the upload it would make (`POST admin.da.live/source/<org>/<site><path>`,
into the site it came from unless another is named), the total, and the files that no longer match
the manifest's sha256. Without `--dry-run` it refuses.

A real restore (a later order, with an explicit go) would:

1. Check the export: `restore.mjs … --dry-run` with no mismatches.
2. Upload media first, then sheets, then documents (so the documents' images exist when they are
   previewed), each with `POST` to the DA source API as multipart `data`, as the showcase uploads
   its own documents today; into an empty site, or with a list of what would be overwritten.
3. Preview, then publish the pages (the admin service's bulk preview and publish), and re-index.
4. Compare: the site's query index, a crawl of the pages (the nightly content health check) and
   spot checks.

Code: `tools/export/da.mjs` (tests `test/export-da.test.mjs`, with a fake DA), `export.mjs`,
`restore.mjs`.

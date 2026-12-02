# news-feed

The latest items of a public news list (press releases, the IR announcement lists, Eurex circulars
and news, the feed import), from `/api/news` (docs/api/README.md). One option per row, `key | value`:

| Option | Values | What it does |
|---|---|---|
| `source` | `dbg-press`, `dbg-ad-hoc`, `dbg-voting-rights`, `dbg-regulatory`, `eurex-circulars`, `eurex-news`, `feeds`, `all` (default) | The list to show. |
| `limit` | 1–50 (default 5) | How many items; with `search`, how many per page. |
| `tag` | a tag, e.g. `Focus` | Only items with this tag. |
| `search` | `on` or `pages` | `on`: www's search field, the result count and pages, as on the ad-hoc announcements; `pages`: the count and pages without the field, as on voting rights and other regulatory announcements. Without it the list stays as it is. |

Variant `results` styles the list like www's list pages (grey cards, tag chips, an arrow).

## The search option

- Searches and pages over the items the feed returns, in the browser: up to 300 from the IR lists
  (dbg-ad-hoc, dbg-voting-rights, dbg-regulatory) and the press sources (dbg-press,
  eurex-circulars, eurex-news: the last 12 months), up to 50 from the others (docs/api/README.md).
- Without a search term the count shows www's total beside the items the list holds when the API
  gives one ("91 von 3.571 Ergebnissen" / "91 of 3,571 results"), so the last 12 months are not
  mistaken for the whole archive; with a search term it counts the matches.
- The search and the page are in the address (`?q=…&page=2`), so a filtered view can be shared and
  the browser's back button leaves it; use the option once per page.
- Labels follow the page language. The field has a label for screen readers; the result count is
  announced politely when it changes; the pages are buttons in a navigation named "Seiten" /
  "Pages", the current one marked; after a page change the focus moves to the count.
- Code: `news-feed.js` (the controls), `list.js` (filter, paging, labels; tests in
  `test/news-feed-list.test.mjs`).

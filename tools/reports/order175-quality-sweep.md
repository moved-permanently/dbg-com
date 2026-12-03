# Quality sweep of the group pages added since the comparison ledger (order 175, 3 Dec 2026)

Every group page in the dbg-com query index that is not in `group-comparison-ledger.md` (182
pages; plan 9600's announcement copies left out) and 20 announcement copies spread over the six
lists (DE and EN). Per page on aem.live, one at a time: Lighthouse 13.6.0 mobile (one run;
performance, accessibility, best practices) and axe-core 4.14.1 at 1280 and 390.

## Spread

| Category | 100 | 90-99 | below 90 |
|---|---|---|---|
| Performance, group pages (182) | 54 | 122 | 6 |
| Performance, announcement copies (20) | 3 | 17 | 0 |
| Accessibility (202) | 202 | 0 | 0 |
| Best practices (202) | 202 | 0 | 0 |

axe: no violation of any impact on any of the 202 pages at either width.

## Below 90, re-measured (3 runs, median, nothing else running)

| Page | Sweep | Median of 3 | Cause |
|---|---|---|---|
| /dbg-en/demo/status | 80 | 80 | layout shift 0.411: the status board's table filled when /api/status answered (fixed: the board keeps its filled height until then, CLS 0.004) |
| /dbg-en/about-us/deutsche-boerse-group/purpose | 89 | 88 | layout shift 0.185: the `small natural` lightbox picture was 0 px high until its file arrived (fixed for all 15 pages with the variant, CLS 0.002); the German page has the same cause |
| /dbg-en/market-data | 85 | 88 | largest paint is the showcase notice's text (shown 1.5 s after load, larger than the page's own early text) |
| /dbg-de/investor-relations/corporate-governance/cv-clara-christina-streit | 83 | 98 | none: the sweep ran while other work loaded the machine |
| /dbg-de/investor-relations/corporate-governance/cv-greenwood | 87 | 99 | none (as above) |
| /dbg-de/investor-relations/corporate-governance/cv-jean-pierre-mustier | 88 | 99 | none (as above) |

After the two fixes went live (main 410db0d, 3 Dec 11:30 UTC), Lighthouse mobile, median of 3:
/dbg-en/demo/status 99 (CLS 0.003), /dbg-en/about-us/deutsche-boerse-group/purpose 93 (CLS 0.002).

/dbg-en/market-data stays at 85-90: the showcase notice (a first-visit dialog every page of the
showcase shows) is started 1.5 s after load and its text (332 x 72 px at 390) is larger than the
page's own early text, so Lighthouse takes it as the largest paint at about 3.5-4 s. In a
throttled Chrome the page's intro paragraph (20,592 px², 0.33 s) stays the largest paint. Showing
the notice earlier would change every page of both brands: left as it is, a decision to make.

No finding needs the group importer or a document change.

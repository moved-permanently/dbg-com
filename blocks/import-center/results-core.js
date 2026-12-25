/**
 * import-center results core, no DOM: where an import's result shows, per target of its plan (the
 * "target" column of /import-plans, tools/workers/dbg-edge/src/import/plan-targets.js). Shown
 * after a file drop, after "Run now" and in the plans table.
 * Unit tests: test/import-center-results.test.mjs.
 */
import { HOST } from './import-core.js';

const DBG = `https://${HOST}`;
const EUREX = 'https://eurex.goeslive.today';
const VENDORS = { text: 'Vendor list', href: `${DBG}/dbg-en/markets-services/ps-market-data/vendorlist` };
const PRODUCTS = { text: 'Product search', href: `${DBG}/dbg-en/product-search` };
const SUSPENSIONS = { text: 'Suspension of price determination', href: `${DBG}/dbg-en/markets-services/trading/suspension-of-price-determination` };

const PLACES = {
  'md-products': VENDORS,
  'md-vendors': VENDORS,
  'md-vendor-master': VENDORS,
  suspensions: SUSPENSIONS,
  'file-as-is': SUSPENSIONS,
  'eurex-products': PRODUCTS,
  'xetra-instruments': PRODUCTS,
  'eurex-trading-volumes': { text: 'Daily trading volumes at Eurex', href: `${EUREX}/ex-en/data/statistics/trading-statistics/daily-trading-volumes` },
  'announcement-pages': { text: 'Ad-hoc announcements', href: `${DBG}/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements` },
  'circular-pages': { text: 'Eurex circulars', href: `${EUREX}/ex-en/find/circulars` },
};
/** targets whose run publishes a page of its own (its url comes first) */
const OWN_PAGE = ['suspensions', 'eurex-trading-volumes'];

export const NOTHING_PUBLISHED = 'This test plan only counts the rows. It publishes nothing.';
export const CACHE_NOTE = 'If a page was open before, reload it. The new state can take about a minute to show.';

/** [{ text, href }] for a run's answer or a plan ({ target, feed, url }); [] for a test plan */
export function resultLinks({ target, feed, url } = {}) {
  const place = PLACES[target || feed];
  if (!place) return [];
  const own = url && OWN_PAGE.includes(target) ? [{ text: 'The page this file published', href: url }] : [];
  return [...own, place];
}

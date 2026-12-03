/**
 * The news lists' first /api/news request, started by the page script as soon as the page has a
 * news-feed block (order 177). The block's own code loads later, with its modules one after the
 * other; on the IR lists the first item's title is the page's largest paint, and it waited for that
 * chain, then for the request. The block takes the answer from here (takeNews) and asks the API
 * itself when there is none (later refreshes, a failed early request).
 * Unit tests: test/news-prefetch.test.mjs.
 */
import { fetchApi } from './api.js';
import { requestPath } from '../blocks/news-feed/feed.js';

/** a news-feed block's key | value rows (as scripts/market.js readRows), the block unchanged */
export function feedRows(block) {
  const rows = {};
  [...((block && block.children) || [])].forEach((row) => {
    const [key, value] = [...(row.children || [])].map((c) => String(c.textContent || '').trim());
    if (key) rows[key.toLowerCase()] = value || '';
  });
  return rows;
}

const early = new Map();

/** start the first request of each list (the rows read from its blocks) */
export function prefetchNews(rowsList, lang) {
  rowsList.forEach((rows) => {
    const path = requestPath(rows, lang);
    if (early.has(path)) return;
    const answer = fetchApi(path);
    answer.catch(() => {});
    early.set(path, answer);
  });
}

/** the early answer for a path, once (later loads ask the API) */
export function takeNews(path) {
  const answer = early.get(path);
  early.delete(path);
  return answer;
}

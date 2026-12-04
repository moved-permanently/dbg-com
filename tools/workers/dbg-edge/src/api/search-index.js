/**
 * GET /api/search-index.json: the query indexes of all brand sites, merged, with brand and
 * host URL. Short cache times (30 s here, 60 s in the browser): a page the query index lists
 * (about 35 s after publishing) is searchable within about two minutes. An IR announcement copy
 * carries its own date (order 190).
 */
import { isDarksitePath } from '../darksite.js';
import { brands } from '../origins.js';
import { outbound } from '../outbound.js';

/**
 * order 190: an IR announcement copy of the group under its own date (www's date line, noon UTC),
 * not under the time the import plan copied it: search shows, sorts and filters by lastModified
 */
export function withAnnouncementDates(rows, dates, eurexDates = new Map()) {
  if (!dates?.size && !eurexDates?.size) return rows;
  return rows.map((row) => {
    // the dates are the import plans', so of their copies only (no path check: no cycle); the
    // Eurex circulars' since order 203
    const date = (row.brand === 'dbg' ? dates?.get(row.path) : null)
      || (row.brand === 'eurex' ? eurexDates?.get(row.path) : null);
    return date ? { ...row, lastModified: Date.parse(`${date}T12:00:00Z`) / 1000 } : row;
  });
}

/** the announcement copies' dates (the import plan's table): Map path -> ISO date; empty without */
async function announcementDates(env, table = 'announcement_pages') {
  if (!env.IMPORTS) return new Map();
  try {
    const { results } = await env.IMPORTS.prepare(`SELECT path, published FROM ${table}
      WHERE published IS NOT NULL`).bind().all();
    return new Map((results || []).map((r) => [r.path, r.published]));
  } catch {
    return new Map();
  }
}

/**
 * `dates: false` (order 203d, the news links' lookup): the rows without the plans' dates, so no
 * D1 query
 */
export default async function searchIndex(url, env, { dates: withDates = true } = {}) {
  const wanted = url.searchParams.get('brand');
  const sites = brands(env).filter((b) => !wanted || b.brand === wanted);
  const missing = [];
  const dates = withDates ? announcementDates(env) : new Map();
  const eurexDates = withDates ? announcementDates(env, 'circular_pages') : new Map();
  const lists = await Promise.all(sites.map(async ({ brand, host, origin }) => {
    try {
      const resp = await outbound(`https://${origin}/query-index.json?limit=10000`, {
        cf: { cacheTtlByStatus: { '200-299': 30, '300-599': 0 }, cacheEverything: true },
      });
      if (!resp.ok) throw new Error(String(resp.status));
      const { data = [] } = await resp.json();
      return data.filter((row) => !isDarksitePath(row.path)).map((row) => ({
        ...row,
        brand,
        url: `https://${host}${row.path}`,
        lastModified: Number(row.lastModified) || null,
      }));
    } catch {
      missing.push(brand);
      return [];
    }
  }));
  return {
    body: { items: withAnnouncementDates(lists.flat(), await dates, await eurexDates) },
    meta: {
      source: 'Query indexes of the brand sites',
      asOf: new Date().toISOString(),
      delayMinutes: null,
      mock: false,
      ...(missing.length ? { missing } : {}),
    },
    maxAge: 60,
  };
}

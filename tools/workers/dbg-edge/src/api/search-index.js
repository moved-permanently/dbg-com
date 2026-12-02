/**
 * GET /api/search-index.json: the query indexes of all brand sites, merged, with brand and
 * host URL. Short cache times (30 s here, 60 s in the browser): a page the query index lists
 * (about 35 s after publishing) is searchable within about two minutes.
 */
import { isDarksitePath } from '../darksite.js';
import { brands } from '../origins.js';
import { outbound } from '../outbound.js';

export default async function searchIndex(url, env) {
  const wanted = url.searchParams.get('brand');
  const sites = brands(env).filter((b) => !wanted || b.brand === wanted);
  const missing = [];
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
    body: { items: lists.flat() },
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

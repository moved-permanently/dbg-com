/**
 * The showcase's public API, read at build time (order 107): since order 111 GraphQL only (a
 * page's content too); pageJson (/api/content) stays as the other way. On the public brand host. Polite: one request at a time, at least 500 ms apart, one retry after
 * 2 s (or Retry-After) on a network error, 429 or 5xx. No token, nothing written.
 */
export const API = process.env.DBG_API || 'https://deutsche-boerse.goeslive.today';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let queue = Promise.resolve();
let last = 0;

async function politeFetch(url, init = {}) {
  const run = async () => {
    for (let attempt = 0; ; attempt += 1) {
      const wait = last + 500 - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      try {
        const res = await fetch(url, { ...init, headers: { 'user-agent': 'dbg-headless-example/1 (static build)', ...init.headers }, signal: AbortSignal.timeout(15000) });
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          await sleep((Number(res.headers.get('retry-after')) || 2) * 1000);
          continue; // eslint-disable-line no-continue
        }
        return res;
      } catch (e) {
        if (attempt > 0) throw e;
        await sleep(2000);
      }
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

/** a GraphQL query (POST), the answer as JSON (also 400 answers: they carry `errors`) */
export async function graphql(query, variables = {}) {
  const res = await politeFetch(`${API}/api/graphql`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

/** a published page as JSON (/api/content/<path>), e.g. "/dbg-en/about-us/deutsche-boerse-group" */
export async function pageJson(path) {
  const res = await politeFetch(`${API}/api/content${path}`);
  return res.json();
}

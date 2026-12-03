/**
 * What the Worker's catch-alls log (order 164), for Workers Logs (wrangler.toml [observability]):
 * one structured object per exception, so the dashboard can filter by its fields:
 *
 *   { message: '<where>: internal error', where: 'worker' | 'api', path,
 *     error: { name, message, stack } }
 *
 * The path is the request's without its query; no header, cookie or body is ever read here. The
 * exception's own text can name a URL or a credential (a failed fetch, an upstream's answer), so
 * any URL keeps its path and loses its query and fragment, and "Bearer …", token=, key=, sig=,
 * secret=, password= and cookie values are blanked. The stack keeps its first 12 lines.
 * Tests: test/error-log.test.mjs.
 */

const MAX_TEXT = 500;
const STACK_LINES = 12;

/** a text with URL queries and credential-like values blanked */
function redact(text) {
  return String(text)
    .replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, '$1?…')
    .replace(/\b(Bearer|Basic|token)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 …')
    .replace(/\b(token|access_token|id_token|key|sig|signature|secret|password|cookie)=([^\s;,&]+)/gi, '$1=…')
    .replace(/\b(dbg_gate)=([^\s;,&]+)/g, '$1=…');
}

// eslint-disable-next-line import/prefer-default-export
export function errorLog(where, url, e) {
  const isError = e instanceof Error;
  let name = isError ? e.name : typeof e;
  if (e === null) name = 'null';
  const message = redact(isError ? e.message : String(e ?? '')).slice(0, MAX_TEXT);
  const stack = isError && e.stack
    ? redact(e.stack).split('\n').slice(0, STACK_LINES).join('\n')
    : null;
  return {
    message: `${where}: internal error`,
    where,
    path: url.pathname,
    error: { name, message, stack },
  };
}

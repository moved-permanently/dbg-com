/**
 * The showcase's data APIs (/api/*, answered by the dbg-edge Worker; see docs/api/README.md).
 * On a brand host they are same-origin; previews (aem.page, aem.live) and localhost use the
 * brand host of their site, which allows cross-origin reads.
 */
import { brandFor } from './brand.js';
import { localSource } from './source-names.js';

const HOSTS = { Eurex: 'https://eurex.goeslive.today', 'Deutsche Börse Group': 'https://deutsche-boerse.goeslive.today' };

/** The URL of an /api path for pages on the given host (default: this page's host). */
export function apiUrl(path, hostname = window.location.hostname) {
  if (/\.goeslive\.today$/i.test(hostname)) return path;
  return `${HOSTS[brandFor(hostname)]}${path}`;
}

/**
 * GET an /api path as JSON; on a non-2xx answer throws an Error with the API's message, the HTTP
 * status (error.status) and the API's error code (error.code, e.g. 'too-broad').
 */
/** how long a data block waits for an /api answer (the Worker's upstream attempts end earlier) */
export const API_TIMEOUT_MS = 12000;

export async function fetchApi(path, options = {}) {
  // a data block never waits forever (order 65): the Worker gives up on a hanging upstream after
  // its own timeouts; this covers the network to the Worker (a meeting-room Wi-Fi)
  const { timeoutMs = API_TIMEOUT_MS, ...init } = options;
  const timeout = AbortSignal.timeout(timeoutMs);
  // a block's own signal (the product search cancels an older search) and the timeout together
  const signal = init.signal && AbortSignal.any
    ? AbortSignal.any([init.signal, timeout])
    : (init.signal || timeout);
  let resp;
  try {
    resp = await fetch(apiUrl(path), {
      ...init,
      signal,
      headers: { accept: 'application/json', ...init.headers },
    });
  } catch (e) {
    if (e?.name !== 'TimeoutError') throw e;
    const error = new Error(`no answer within ${timeoutMs} ms`);
    error.code = 'timeout';
    throw error;
  }
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const error = new Error(body.message || `${resp.status} ${resp.statusText}`);
    error.status = resp.status;
    if (body.error) error.code = body.error;
    throw error;
  }
  return body;
}

const UK = {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
};

/**
 * The time of an answer's data for its source line, in the visitor's time zone (timeZone for
 * tests): "30 Nov 2026, 16:30" on English pages (UK order, 24-hour), "30.11.26, 16:30" on German
 * pages as before; '' for no valid time.
 */
export function formatAsOf(iso, locale = 'en', timeZone = undefined) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  if (String(locale).toLowerCase().startsWith('de')) {
    return date.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short', timeZone });
  }
  return new Intl.DateTimeFormat('en-GB', { ...UK, timeZone }).format(date);
}

/** "Source: …, 15 min delayed, as of 30 Nov 2026, 17:03" line of a block, from its meta. */
export function sourceLine(meta = {}, locale = document.documentElement.lang || 'en') {
  const de = locale.startsWith('de');
  const parts = [`${de ? 'Quelle' : 'Source'}: ${localSource(meta.source, locale) || '-'}`];
  if (meta.mock) parts.push(de ? 'simulierte Daten für die Demo' : 'simulated data for the demo');
  if (meta.delayMinutes) parts.push(de ? `${meta.delayMinutes} Min. verzögert` : `${meta.delayMinutes} min delayed`);
  const time = meta.asOf ? formatAsOf(meta.asOf, locale) : '';
  // a stale answer (the Worker's last good one while the upstream is down) says so by its time
  if (meta.stale) {
    const words = de ? 'letzter bekannter Stand' : 'last known data';
    parts.push(time ? `${words}${de ? '' : ', as of'} ${time}` : words);
  } else if (time) {
    parts.push(de ? `Stand ${time}` : `as of ${time}`);
  }
  return parts.join(' · ');
}

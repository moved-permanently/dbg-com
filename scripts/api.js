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
export async function fetchApi(path, options = {}) {
  const resp = await fetch(apiUrl(path), { ...options, headers: { accept: 'application/json', ...options.headers } });
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const error = new Error(body.message || `${resp.status} ${resp.statusText}`);
    error.status = resp.status;
    if (body.error) error.code = body.error;
    throw error;
  }
  return body;
}

/** "Source: …, 15 min delayed, as of 17:03" line for a block, from an answer's meta. */
export function sourceLine(meta = {}, locale = document.documentElement.lang || 'en') {
  const de = locale.startsWith('de');
  const parts = [`${de ? 'Quelle' : 'Source'}: ${localSource(meta.source, locale) || '-'}`];
  if (meta.mock) parts.push(de ? 'simulierte Daten für die Demo' : 'simulated data for the demo');
  if (meta.delayMinutes) parts.push(de ? `${meta.delayMinutes} Min. verzögert` : `${meta.delayMinutes} min delayed`);
  if (meta.asOf) {
    const time = new Date(meta.asOf).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
    parts.push(de ? `Stand ${time}` : `as of ${time}`);
  }
  return parts.join(' · ');
}

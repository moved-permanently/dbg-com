/**
 * Security headers of the brand hosts (order 37), added to what Edge Delivery sends (its HSTS and
 * its nonce CSP stay as they are). Unit tests: test/dbg-edge-security.test.mjs.
 *
 * - every answer: X-Content-Type-Options: nosniff
 * - HTML: Referrer-Policy strict-origin-when-cross-origin; clickjacking protection as an extra
 *   CSP (frame-ancestors; browsers enforce both policies) plus X-Frame-Options SAMEORIGIN for old
 *   browsers (newer ones ignore it when frame-ancestors is set). Besides the host itself, the
 *   site's own main-- preview and live hosts may frame it: the page-archive block frames the
 *   brand host's archived and current pages, also when the demo page is previewed on aem.page.
 *   DA, the Sidekick and Experience Workspace frame aem.page, never the brand hosts.
 * - HTML: a Permissions-Policy turning off what the site never uses. Fullscreen, autoplay,
 *   clipboard-write, encrypted media and picture-in-picture stay allowed (videos, embeds, the
 *   copy button of the content API page).
 */

export const PERMISSIONS = [
  'accelerometer', 'camera', 'display-capture', 'geolocation', 'gyroscope',
  'hid', 'idle-detection', 'magnetometer', 'microphone', 'midi', 'payment', 'screen-wake-lock', 'serial',
  'usb', 'xr-spatial-tracking',
].map((feature) => `${feature}=()`).join(', ');

const previewOf = (origin) => origin.replace(/\.aem\.live$/, '.aem.page');

/**
 * The headers to add to an answer: [[name, value]] (append them; nothing already there is
 * replaced). `origin`: the Edge Delivery origin of the host (main--site--org.aem.live), or null.
 */
export function securityHeaders({ origin }, headers) {
  const add = [];
  const missing = (name) => !headers.has(name);
  if (missing('x-content-type-options')) add.push(['x-content-type-options', 'nosniff']);
  if (!/^text\/html\b/i.test(headers.get('content-type') || '')) return add;
  if (missing('referrer-policy')) add.push(['referrer-policy', 'strict-origin-when-cross-origin']);
  if (missing('x-frame-options')) add.push(['x-frame-options', 'SAMEORIGIN']);
  if (!/frame-ancestors/i.test(headers.get('content-security-policy') || '')) {
    const framers = origin ? ` https://${previewOf(origin)} https://${origin}` : '';
    add.push(['content-security-policy', `frame-ancestors 'self'${framers}`]);
  }
  if (missing('permissions-policy')) add.push(['permissions-policy', PERMISSIONS]);
  return add;
}

/** The HTTPS address of a plain HTTP request (same host, path and query), or null. */
export function httpsRedirect(url) {
  if (url.protocol !== 'http:') return null;
  const target = new URL(url);
  target.protocol = 'https:';
  target.port = '';
  return target.href;
}

/** The answer with the security headers added (a copy: fetched answers are immutable). */
export function secured(resp, origin) {
  const add = securityHeaders({ origin }, resp.headers);
  if (!add.length) return resp;
  const out = new Response(resp.body, resp);
  add.forEach(([name, value]) => out.headers.append(name, value));
  return out;
}

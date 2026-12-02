/**
 * The security headers of the static site (order 116), as on the brand hosts (HSTS, nosniff,
 * Referrer-Policy, Permissions-Policy, framing), plus a Content-Security-Policy that fits a
 * static Next.js export: a static file cannot carry a per-request nonce, so the inline scripts
 * Next writes into each page (the RSC payload, `self.__next_f.push(…)`) are allowed by their
 * SHA-256 hashes, computed from the built pages after `next build` (scripts/headers.mjs). The
 * press pages change with every build, so the hashes do too. One rule for every path: Cloudflare
 * joins the values of all matching rules with a comma, which would turn two CSPs into two policies.
 * Not set: require-trusted-types-for (the brand hosts have it): Next's chunk loader assigns script
 * URLs without a Trusted Types policy. Pure functions; tests: test/headers.test.mjs.
 */
import { createHash } from 'node:crypto';

/** Cloudflare's limit for a line of _headers */
export const MAX_LINE = 2000;

const PERMISSIONS = 'accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), idle-detection=(), magnetometer=(), microphone=(), midi=(), payment=(), screen-wake-lock=(), serial=(), usb=(), xr-spatial-tracking=()';
const IMAGE_HOSTS = ['https://deutsche-boerse.goeslive.today', 'https://eurex.goeslive.today'];
// Cloudflare Web Analytics: the zone injects its beacon into the pages of the custom domain (a
// zone setting, not this site's); its script and the reports it sends
const BEACON_SCRIPT = 'https://static.cloudflareinsights.com';
const BEACON_REPORTS = 'https://cloudflareinsights.com';

/** the CSP hashes ('sha256-…', without quotes) of a page's inline scripts, once each, in order */
export function inlineScriptHashes(html) {
  const out = [];
  [...String(html).matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].forEach(([, body]) => {
    const hash = `sha256-${createHash('sha256').update(body).digest('base64')}`;
    if (!out.includes(hash)) out.push(hash);
  });
  return out;
}

/** the CSP for the site: the given inline-script hashes (of all pages) */
export function contentSecurityPolicy(hashes) {
  return [
    "default-src 'self'",
    `script-src 'self' ${hashes.map((h) => `'${h}'`).join(' ')} ${BEACON_SCRIPT}`.replace(/\s+/g, ' '),
    // the layout's <style> and the 404 page's style attributes (hashes do not cover attributes)
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' ${IMAGE_HOSTS.join(' ')} data:`,
    // the search page asks /api/search from the browser (order 128)
    `connect-src 'self' ${IMAGE_HOSTS[0]} ${BEACON_REPORTS}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** the _headers file: one rule for every path */
export function headersFile(csp) {
  const lines = [
    '# Workers static assets (orders 108, 116): written by scripts/headers.mjs after next build',
    '/*',
    '  X-Robots-Tag: noindex, nofollow',
    '  Strict-Transport-Security: max-age=31557600',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    `  Permissions-Policy: ${PERMISSIONS}`,
    '  X-Frame-Options: DENY',
    `  Content-Security-Policy: ${csp}`,
    '',
  ];
  const long = lines.find((l) => l.length > MAX_LINE);
  if (long) throw new Error(`a _headers line is longer than ${MAX_LINE} characters (${long.length}): too many inline scripts`);
  return lines.join('\n');
}

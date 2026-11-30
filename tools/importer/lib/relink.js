/*
 * Links of the showcase's English DA documents. Unit tests: test/importer-relink.test.mjs.
 *
 * Order 20: links to https://www.deutsche-boerse.com/dbg-en/... whose page the showcase has in
 * English (column en of the DA sheet /language-map) go to the showcase path; every other link
 * stays as it is.
 */

const HOST = 'www.deutsche-boerse.com';
const trimPath = (p) => (p.length > 1 ? p.replace(/\/+$/, '') : p).toLowerCase();

/** the showcase path for a www /dbg-en link whose page has a row in the language map, else null */
export function showcaseHref(href, enPaths) {
  if (!/^https:\/\//i.test(String(href || ''))) return null;
  let url;
  try {
    url = new URL(href);
  } catch (e) {
    return null;
  }
  if (url.hostname !== HOST) return null;
  const path = trimPath(url.pathname);
  if (!/^\/dbg-en(\/|$)/.test(path)) return null;
  const mapped = [...enPaths].find((p) => trimPath(p) === path);
  return mapped ? `${mapped}${url.search}${url.hash}` : null;
}

/** rewrites the href attributes of DA HTML with showcaseHref; changed = number of links */
export function retargetLinks(html, enPaths) {
  let changed = 0;
  const out = String(html).replace(/href="([^"]*)"/g, (attr, value) => {
    const to = showcaseHref(value.replaceAll('&amp;', '&'), enPaths);
    if (!to) return attr;
    changed += 1;
    return `href="${to.replaceAll('&', '&amp;')}"`;
  });
  return { html: out, changed };
}

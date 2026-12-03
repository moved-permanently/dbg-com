/*
 * Links of the showcase's English DA documents. Unit tests: test/importer-relink.test.mjs.
 *
 * Order 20: links to https://www.deutsche-boerse.com/dbg-en/... whose page the showcase has in
 * English (column en of the DA sheet /language-map) go to the showcase path; every other link
 * stays as it is. Order 24: the same for /dbg-de links and the German pages of the query index.
 */

const HOST = 'www.deutsche-boerse.com';
const trimPath = (p) => (p.length > 1 ? p.replace(/\/+$/, '') : p).toLowerCase();

/** the showcase path of a www group-site link (/dbg-en, /dbg-de) to a page in the set, or null */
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
  if (!/^\/dbg-(en|de)(\/|$)/.test(path)) return null;
  // a segment's trailing hyphen is no part of our page's name (annual-report-2019-: order 178)
  const named = path.replace(/-+(?=\/|$)/g, '');
  const mapped = [...enPaths].find((p) => trimPath(p) === path || trimPath(p) === named);
  // a DA document named index (www's IMS Index, /ims/index) is served at its folder URL (/ims/)
  const served = mapped ? mapped.replace(/\/index$/i, '/') : null;
  return served ? `${served}${url.search}${url.hash}` : null;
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

/**
 * Content shared by both brands (order 85): a fragment authored once in one site (e.g. the group's
 * press contact in dbg-com) and shown on pages of both brands. A fragment of the page's own site
 * loads as usual (path.plain.html, same origin). A fragment of the other brand's site is read
 * through that brand host's content API (GET /api/content/{path} on the dbg-edge Worker: the
 * published page as JSON, CORS *), and its sections are rebuilt as authored markup, so blocks in
 * it decorate as on their own site. Only the showcase's own hosts are accepted.
 * Unit tests: test/shared-content.test.mjs.
 */

// the showcase's sites and their brand hosts (the Worker's ORIGINS in tools/workers/dbg-edge)
const SITES = {
  'dbg-com': 'deutsche-boerse.goeslive.today',
  'dbg-eurex': 'eurex.goeslive.today',
};

/** The site of a host: a brand host, or an Edge Delivery preview/live host of the site. */
function siteOf(hostname) {
  const host = String(hostname || '').toLowerCase();
  const brand = Object.entries(SITES).find(([, h]) => h === host);
  if (brand) return brand[0];
  const eds = /^[a-z0-9-]+--([a-z0-9-]+)--moved-permanently\.aem\.(page|live)$/.exec(host);
  return eds && SITES[eds[1]] ? eds[1] : null;
}

const pathOf = (p) => String(p).replace(/\.plain\.html$/, '');

/**
 * Where a fragment link reads from: { kind: 'local', path } (this site) or
 * { kind: 'api', url } (another brand's site, through its content API); null when refused.
 */
export function sharedSource(href, hostname) {
  const value = String(href || '').trim();
  if (value.startsWith('/') && !value.startsWith('//')) {
    const path = pathOf(value.split(/[?#]/)[0]);
    return path.length > 1 ? { kind: 'local', path } : null;
  }
  let url;
  try {
    url = new URL(value);
  } catch (e) {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const target = siteOf(url.hostname);
  const path = pathOf(url.pathname);
  if (!target || path.length <= 1) return null;
  if (target === siteOf(hostname)) return { kind: 'local', path };
  return { kind: 'api', url: `https://${SITES[target]}/api/content${path}` };
}

const word = (s) => String(s || '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const rowHtml = (row) => `<div>${row.map((cell) => `<div>${cell}</div>`).join('')}</div>`;

function blockHtml(item) {
  const classes = [word(item.name), ...(item.variants || []).map(word)].filter(Boolean).join(' ');
  return `<div class="${classes}">${(item.rows || []).map(rowHtml).join('')}</div>`;
}

function metadataHtml(entries) {
  const rows = entries.map(([k, v]) => `<div><div>${escape(k)}</div><div>${escape(v)}</div></div>`);
  return `<div class="section-metadata">${rows.join('')}</div>`;
}

/** The content API's sections as authored markup (default content, blocks, section metadata). */
export function sectionsToHtml(sections) {
  return (Array.isArray(sections) ? sections : []).map((section) => {
    const parts = (section.content || []).map((item) => (item.type === 'block' ? blockHtml(item) : item.html || ''));
    const meta = Object.entries(section.metadata || {});
    if (meta.length) parts.push(metadataHtml(meta));
    return parts.length ? `<div>${parts.join('')}</div>` : '';
  }).join('');
}

export default sharedSource;

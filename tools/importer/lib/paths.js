/*
 * Pure helpers of the dbg importer: site paths as the German import made them, links into the
 * imported set, and the DA media files of www images (resource/blob/<id>/<hash>/data/<name>).
 * Unit tests: test/importer-paths.test.mjs.
 */

export const WWW = 'https://www.deutsche-boerse.com';
const WWW_HOSTS = ['www.deutsche-boerse.com', 'deutsche-boerse.com'];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** /Dbg-EN/Some-Page--123.html -> /dbg-en/some-page-123 */
export function sanitizePath(pathname) {
  const parts = String(pathname || '/').replace(/\.html?$/i, '').split('/').map(slug)
    .filter(Boolean);
  return `/${parts.join('/')}`;
}

/** the site path of a www link when its page is in the imported set (hash kept), else null */
export function localPath(href, imported, base = WWW) {
  let url;
  try {
    url = new URL(href, base);
  } catch (e) {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || !WWW_HOSTS.includes(url.hostname)) return null;
  const path = sanitizePath(url.pathname);
  if (!imported.has(path)) return null;
  // a DA document named index (www's IMS Index, /ims/index) is served at its folder URL (/ims/)
  return `${path.replace(/\/index$/, '/')}${url.hash}`;
}

/** the blob id of a www image URL, or null */
export function blobId(src) {
  const m = /\/resource\/(?:blob|image)\/(\d+)\//.exec(String(src || ''));
  return m ? m[1] : null;
}

/** the DA media folder for new images of a page: landing pages, press releases, the rest */
export function mediaFolder(path) {
  const parts = String(path || '/').split('/').filter(Boolean);
  if (parts.length <= 2) return 'landing';
  if (parts.includes('press-releases') || parts.includes('media-releases')) return 'article';
  return 'static';
}

/** the local /media-da/ path of a www image: the known DA file of its blob, else a new name */
export function mediaPath(src, known, folder) {
  const id = blobId(src);
  if (!id) return null;
  if (known[id]) return known[id];
  const name = String(src).split(/[?#]/)[0].split('/').pop();
  const dot = name.lastIndexOf('.');
  const base = slug(decodeURIComponent(dot > 0 ? name.slice(0, dot) : name));
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : 'jpg';
  return `/media-da/media/${folder}/${id}-${base}.${ext}`;
}

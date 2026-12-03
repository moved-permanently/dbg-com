/*
 * The pictures and files a document references in the workspace (order 168): every /media-da/ path
 * in a src, srcset or href, as its DA path (/media-da/media/static/x.jpg -> /media/static/x.jpg),
 * query and fragment dropped, once each, sorted. The DA media check before an upload line looks up
 * every one of them (tools/importer/dev/da-missing-media.mjs): the check that looked only at the
 * pictures an import run had just downloaded missed three card pictures of the FWB "Weitere
 * Informationen" pages. Unit tests: test/importer-media-refs.test.mjs.
 */

/**
 * @param {string|null} html a document's HTML (content/<path>.plain.html)
 * @returns {string[]} DA paths
 */
export function mediaRefs(html) {
  const found = new Set();
  const s = String(html ?? '');
  [...s.matchAll(/\b(?:src|srcset|href)="([^"]*)"/g)].forEach(([, value]) => {
    value.split(',').forEach((part) => {
      const url = part.trim().split(/\s+/)[0] || '';
      const m = /^\/media-da(\/[^?#]+)/.exec(url);
      if (m) found.add(m[1]);
    });
  });
  return [...found].sort();
}

export default mediaRefs;

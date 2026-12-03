/*
 * The pictures and files a Eurex document references (order 183): every content.da.live address
 * of the dbg-eurex site in a src, srcset or href, as its DA path
 * (https://content.da.live/moved-permanently/dbg-eurex/ex-en/media/x.png -> /ex-en/media/x.png),
 * query and fragment dropped, once each, sorted. The Eurex twin of lib/media-refs.js, which reads
 * the group's /media-da/ paths; used by tools/importer/dev/da-missing-media-eurex.mjs.
 * Unit tests: test/eurex-media-refs.test.mjs.
 */

const PREFIX = 'https://content.da.live/moved-permanently/dbg-eurex/';

/**
 * @param {string|null} html a Eurex document's HTML (<path>.plain.html)
 * @returns {string[]} DA paths
 */
export function eurexMediaRefs(html) {
  const found = new Set();
  [...String(html ?? '').matchAll(/\b(?:src|srcset|href)="([^"]*)"/g)].forEach(([, value]) => {
    value.split(',').forEach((part) => {
      const url = (part.trim().split(/\s+/)[0] || '').replace(/&amp;/g, '&');
      if (!url.startsWith(PREFIX)) return;
      const p = url.slice(PREFIX.length - 1).split(/[?#]/)[0];
      if (p.length > 1) found.add(p);
    });
  });
  return [...found].sort();
}

export default eurexMediaRefs;

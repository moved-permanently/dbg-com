/**
 * One h1 a page (order 205): the page's title. www gives an article one h1 (h1.dbg-page-title);
 * a heading further down in the running text that repeats the title is dropped, and any other
 * h1 after it becomes an h2 (so the outline keeps it as a section heading). A heading in a block
 * (a tab panel, a video's title, a contact box, a stage) that repeats the title is the block's
 * own and stays (as an h2 when it was an h1). Headings before the first h1 and pages without an
 * h1 are left alone (lib/headings.js titleFirst gives those one).
 * Unit tests: test/importer-one-h1.test.mjs.
 */

const norm = (s) => String(s || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[\s\u00a0]+/g, ' ').trim()
  .toLowerCase();

/** whether a heading's text repeats the title (whitespace and case do not count) */
export function sameTitle(a, b) {
  const x = norm(a);
  return Boolean(x) && x === norm(b);
}

/**
 * per heading ({ level, text, inBlock } in page order): 'keep', 'drop' (repeats the title in the
 * running text) or the new level (2, for a further h1)
 */
export function oneH1(heads = []) {
  const first = heads.findIndex((h) => h.level === 1);
  if (first < 0) return heads.map(() => 'keep');
  const title = heads[first].text;
  return heads.map((h, i) => {
    if (i <= first) return 'keep';
    if (!h.inBlock && sameTitle(h.text, title)) return 'drop';
    return h.level === 1 ? 2 : 'keep';
  });
}

export default oneH1;

/*
 * What a www search list (m15) becomes on a page. Unit tests: test/importer-lists.test.mjs.
 *
 * The lists are fed from systems on www. Media releases and the IR announcement lists (ad-hoc
 * announcements, notifications of major holdings, other regulatory announcements): the showcase's
 * news-feed block with the live source of the list (the block reads the page language; identical
 * rows in German and English). Managers' transactions has no live source: a static page with
 * its year-by-year tables, as any other list, whose entries www shows today become static content.
 * A path listed in PENDING (none at the moment) keeps only its intro until its source exists.
 */

const DE = '/dbg-de/investor-relations/mitteilungen-und-services';
const EN = '/dbg-en/investor-relations/announcements-and-services';

const FEEDS = {
  '/dbg-de/media/news-stories/media-releases': 'dbg-press',
  '/dbg-en/media/news-stories/press-releases': 'dbg-press',
  [`${DE}/media-releases`]: 'dbg-press',
  [`${EN}/press-releases`]: 'dbg-press',
  [`${DE}/ad-hoc-meldungen`]: 'dbg-ad-hoc',
  [`${EN}/ad-hoc-announcements`]: 'dbg-ad-hoc',
  [`${DE}/stimmrechtsmitteilungen`]: 'dbg-voting-rights',
  [`${EN}/notifications-of-major-holdings`]: 'dbg-voting-rights',
  [`${DE}/sonstige-regulatorische-meldungen`]: 'dbg-regulatory',
  [`${EN}/other-regulatory-announcements`]: 'dbg-regulatory',
};

const PENDING = [];

/** the list's replacement for a page path: a block with its rows, nothing yet, or static */
export function listFor(path) {
  // the entries as www's result cards (grey card, date and tag chip, large title): variant results
  if (FEEDS[path]) return { block: 'news-feed', variants: ['results'], rows: [['source', FEEDS[path]], ['limit', '10']] };
  if (PENDING.includes(path)) return { block: null, pending: true };
  return { block: 'static' };
}

export default listFor;

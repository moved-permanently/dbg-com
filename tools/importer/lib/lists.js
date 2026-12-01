/*
 * What a www search list (m15) becomes on a page. Unit tests: test/importer-lists.test.mjs.
 *
 * The lists are fed from systems on www. Media releases: the showcase's news-feed block (source
 * dbg-press, in the page language). Ad-hoc announcements, voting rights notifications, managers'
 * transactions and other regulatory announcements: no entries yet; live sources for them are on
 * the way (order 57), so the page keeps its intro until their block rows exist. Any other list:
 * the entries www shows today, as static content.
 */

const MEDIA_RELEASES = [
  '/dbg-de/media/news-stories/media-releases',
  '/dbg-en/media/news-stories/press-releases',
  '/dbg-de/investor-relations/mitteilungen-und-services/media-releases',
  '/dbg-en/investor-relations/announcements-and-services/press-releases',
];

const PENDING = [
  '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen',
  '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen',
  '/dbg-de/investor-relations/mitteilungen-und-services/eigengeschaefte-von-fuehrungskraeften',
  '/dbg-de/investor-relations/mitteilungen-und-services/sonstige-regulatorische-meldungen',
  '/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements',
  '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings',
  '/dbg-en/investor-relations/announcements-and-services/managers-transactions',
  '/dbg-en/investor-relations/announcements-and-services/other-regulatory-announcements',
];

/** the list's replacement for a page path: a block with its rows, nothing yet, or static */
export function listFor(path) {
  if (MEDIA_RELEASES.includes(path)) return { block: 'news-feed', rows: [['source', 'dbg-press'], ['limit', '10']] };
  if (PENDING.includes(path)) return { block: null, pending: true };
  return { block: 'static' };
}

export default listFor;

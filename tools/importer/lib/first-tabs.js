/*
 * First tabs (order 159): www forwards a tab page's address to its first tab (/regulation-hd ->
 * /regulation-hd/siu), and the showcase keeps that first tab's content at the forwarding address.
 * The other tabs' rows and some texts link the first tab's own address, which the showcase does not
 * have: such a link goes to the showcase page that holds the tab. Built from the forwards of the
 * group pages on www (crawled 2 Dec 2026); first tabs the showcase has as pages of their own
 * (Vorstand, Geschäftsführung, Aktionärsstruktur …) are not here. Used by the page import
 * (import-dbg-page.js) and the relink of existing documents. Unit tests:
 * test/importer-first-tabs.test.mjs.
 */
import { WWW, sanitizePath } from './paths.js';

const HOSTS = ['www.deutsche-boerse.com', 'deutsche-boerse.com'];

/* lower-case www path of a first tab: the showcase path of the page that holds it */
export const FIRST_TABS = {
  '/dbg-de/ueber-uns/deutsche-boerse-group/organisation/fuehrungsstruktur': '/dbg-de/ueber-uns/deutsche-boerse-group/organisation',
  '/dbg-de/ueber-uns/engagement/bildung/oekonomische-bildung': '/dbg-de/ueber-uns/engagement/bildung',
  '/dbg-de/ueber-uns/engagement/kultur/photography-foundation': '/dbg-de/ueber-uns/engagement/kultur',
  '/dbg-de/ueber-uns/nachhaltigkeit/nachhaltigkeitsstrategie/klima': '/dbg-de/ueber-uns/nachhaltigkeit/nachhaltigkeitsstrategie',
  '/dbg-de/ueber-uns/regulierung/publikationen/stellungnahmen-positionspapiere': '/dbg-de/ueber-uns/regulierung/publikationen',
  '/dbg-de/ueber-uns/regulierung/regulation-df/mica': '/dbg-de/ueber-uns/regulierung/regulation-df',
  '/dbg-de/ueber-uns/regulierung/regulation-hd/siu': '/dbg-de/ueber-uns/regulierung/regulation-hd',
  '/dbg-de/ueber-uns/regulierung/regulation-indices-esg/benchmark-verordnung': '/dbg-de/ueber-uns/regulierung/regulation-indices-esg',
  '/dbg-de/ueber-uns/regulierung/regulation-post-trading/csdr': '/dbg-de/ueber-uns/regulierung/regulation-post-trading',
  '/dbg-de/ueber-uns/regulierung/regulation-trading-clearing-data/tc-emir': '/dbg-de/ueber-uns/regulierung/regulation-trading-clearing-data',
  '/dbg-de/ueber-uns/regulierung/regulierung-nachhaltiger-finanzen/csddd': '/dbg-de/ueber-uns/regulierung/regulierung-nachhaltiger-finanzen',
  '/dbg-en/about-us/deutsche-boerse-group/organisation/leadership-structure': '/dbg-en/about-us/deutsche-boerse-group/organisation',
  '/dbg-en/about-us/engagement/culture/photography-foundation': '/dbg-en/about-us/engagement/culture',
  '/dbg-en/about-us/regulation/publications/statements-and-position-papers': '/dbg-en/about-us/regulation/publications',
  '/dbg-en/about-us/regulation/regulation-df/mica': '/dbg-en/about-us/regulation/regulation-df',
  '/dbg-en/about-us/regulation/regulation-hd/siu': '/dbg-en/about-us/regulation/regulation-hd',
  '/dbg-en/about-us/regulation/regulation-indices-esg/benchmark': '/dbg-en/about-us/regulation/regulation-indices-esg',
  '/dbg-en/about-us/regulation/regulation-post-trading/csdr': '/dbg-en/about-us/regulation/regulation-post-trading',
  '/dbg-en/about-us/regulation/regulation-sustainable-finance/csddd': '/dbg-en/about-us/regulation/regulation-sustainable-finance',
  '/dbg-en/about-us/regulation/regulation-tcd/emir': '/dbg-en/about-us/regulation/regulation-tcd',
  '/dbg-en/about-us/sustainability/sustainability-strategy/climate': '/dbg-en/about-us/sustainability/sustainability-strategy',
};

/** the showcase path (hash kept) of a www link to a first tab, else null */
export function firstTabPath(href, base = WWW) {
  if (!href) return null;
  let url;
  try {
    url = new URL(String(href), base);
  } catch (e) {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || !HOSTS.includes(url.hostname)) return null;
  const page = FIRST_TABS[sanitizePath(url.pathname)];
  return page ? `${page}${url.hash}` : null;
}

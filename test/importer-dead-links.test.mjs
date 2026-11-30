import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixDeadLink, fixDeadLinks } from '../tools/importer/lib/dead-links.js';

const WWW = 'https://www.deutsche-boerse.com/dbg-de/ueber-uns/kontakt';

test('the supplier portal and its tabs go to the live pages (the path is case-sensitive there)', () => {
  assert.equal(fixDeadLink(`${WWW}/lieferantenportal`), `${WWW}/Lieferantenportal`);
  assert.equal(fixDeadLink(`${WWW}/lieferantenportal/`), `${WWW}/Lieferantenportal`);
  assert.equal(fixDeadLink(`${WWW}/lieferantenportal/allgemeine-einkaufsbedingungen`), `${WWW}/Lieferantenportal/Allgemeine-Einkaufsbedingungen`);
  assert.equal(fixDeadLink(`${WWW}/lieferantenportal/elektronische-rechnungsstellung`), `${WWW}/Lieferantenportal/Elektronische-Rechnungsstellung`);
  assert.equal(fixDeadLink(`${WWW}/lieferantenportal/nachhaltigkeit`), `${WWW}/Lieferantenportal/Nachhaltigkeit`);
  assert.equal(fixDeadLink(`${WWW}/Lieferantenportal`), null, 'the live address stays');
});

test('history page links: moved pages to their new address, gone ones unlinked', () => {
  assert.equal(fixDeadLink('https://www.eurex.com/ec-en/services/margining/eurex-clearing-prisma/Eurex-Clearing-Prisma-26898'), 'https://www.eurex.com/ec-en/services/margining/eurex-clearing-prisma');
  assert.equal(fixDeadLink('https://qontigo.com/products/dax-50-esg-de/'), 'https://stoxx.com/index/daxesg/');
  assert.equal(fixDeadLink('https://qontigo.com/products/dax-50-esg-en/'), 'https://stoxx.com/index/daxesg/');
  assert.equal(
    fixDeadLink('https://qontigo.com/qontigo-launches-modern-stoxx-multifactor-indices-to-underlie-ishares-etfs-managed-by-blackrock/'),
    'https://stoxx.com/qontigo-launches-modern-stoxx-multifactor-indices-to-underlie-ishares-etfs-managed-by-blackrock/',
  );
  assert.equal(
    fixDeadLink('https://qontigo.com/qontigo-launches-stoxx-usa-etf-industry-index-and-licenses-it-to-kiwoom/'),
    'https://stoxx.com/qontigo-launches-stoxx-usa-etf-industry-index-and-licenses-it-to-kiwoom/',
  );
  assert.equal(fixDeadLink('https://www.clearstream.com/clearstream-en/securities-services/connectivity-1-/cascade'), '');
  assert.equal(fixDeadLink('https://www.dax-indices.com/discovery-search?searchTerm=daxglobal'), '');
});

test('every other link, and no link, stays as it is', () => {
  assert.equal(fixDeadLink('https://www.deutsche-boerse.com/dbg-de/media'), null);
  assert.equal(fixDeadLink('/dbg-de/ueber-uns/kontakt/lieferantenportal/onboarding'), null);
  assert.equal(fixDeadLink('mailto:x@y.z'), null);
  assert.equal(fixDeadLink(''), null);
  assert.equal(fixDeadLink(undefined), null);
});

test('in DA HTML: links retargeted, dead ones unwrapped with their text, counts reported', () => {
  const html = '<p><a href="https://www.deutsche-boerse.com/dbg-de/ueber-uns/kontakt/lieferantenportal">Lieferantenportal</a></p>'
    + '<li>2006: <a href="https://www.clearstream.com/clearstream-en/securities-services/connectivity-1-/cascade">CASCADE</a> neu</li>'
    + '<li><a href="https://qontigo.com/products/dax-50-esg-de/">DAX<sup>&reg;</sup> 50 ESG Index</a></li>'
    + '<li><a href="https://www.deutsche-boerse.com/dbg-de/media">Media</a></li>';
  const r = fixDeadLinks(html);
  assert.equal(r.html, '<p><a href="https://www.deutsche-boerse.com/dbg-de/ueber-uns/kontakt/Lieferantenportal">Lieferantenportal</a></p>'
    + '<li>2006: CASCADE neu</li>'
    + '<li><a href="https://stoxx.com/index/daxesg/">DAX<sup>&reg;</sup> 50 ESG Index</a></li>'
    + '<li><a href="https://www.deutsche-boerse.com/dbg-de/media">Media</a></li>');
  assert.deepEqual(r.changes, [
    { from: 'https://www.deutsche-boerse.com/dbg-de/ueber-uns/kontakt/lieferantenportal', to: 'https://www.deutsche-boerse.com/dbg-de/ueber-uns/kontakt/Lieferantenportal', text: 'Lieferantenportal' },
    { from: 'https://www.clearstream.com/clearstream-en/securities-services/connectivity-1-/cascade', to: '', text: 'CASCADE' },
    { from: 'https://qontigo.com/products/dax-50-esg-de/', to: 'https://stoxx.com/index/daxesg/', text: 'DAX® 50 ESG Index' },
  ]);
  assert.deepEqual(fixDeadLinks('<p>no links</p>'), { html: '<p>no links</p>', changes: [] });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref, removedOnWww, IMPORTED } from '../tools/importer/transformers/eurex-cleanup.js';
import { pairEntry, germanOnlyNav } from '../tools/eurex-de/pairs-core.mjs';
import { mapNav } from '../tools/eurex-de/nav-core.mjs';
import { keptPaths } from '../tools/smoke/kept-on-www.mjs';

const W = 'https://www.eurex.com';

// order 201: seven Eurex pages www.eurex.com now answers 404 for are gone with us too: each has a
// redirect to its parent (dbg-eurex /redirects). A later import must not bring them back: they are
// no longer imported, and a link to one (in our spelling or www's) goes to its parent, as the
// redirect does; the German pair and nav tools skip them; the smoke check no longer keeps
// T7 Release 14.0 on www
const REMOVED = [
  [`${W}/ex-en/support/initiatives/archive/Next-Generation-ETD-Contracts`, '/ex-en/support/initiatives/archive'],
  [`${W}/ex-en/support/initiatives/archive/transaction-size-limits-tsl-enhancements-`, '/ex-en/support/initiatives/archive'],
  [`${W}/ex-en/support/initiatives/archive/Mandatory-Interface-Encryption`, '/ex-en/support/initiatives/archive'],
  [`${W}/ex-en/support/initiatives/archive/Regulatory-Reporting-Solution-RRS-1.1-for-non-MiFIR-firms`, '/ex-en/support/initiatives/archive'],
  [`${W}/ex-en/support/initiatives/T7-Release-14.0`, '/ex-en/support/initiatives'],
  [`${W}/ex-en/markets/idx/micro-product-suite/Educational-video-series-by-Tariq-Dennison`, '/ex-en/markets/idx/micro-product-suite'],
  [`${W}/ex-de/ressourcen/Media`, '/ex-de/ressourcen'],
];

test('removedOnWww: the seven pages, in www\'s spelling or ours, give their parent', () => {
  REMOVED.forEach(([u, parent]) => assert.equal(removedOnWww(u), parent, u));
  assert.equal(removedOnWww('/ex-en/support/initiatives/t7-release-14-0'), '/ex-en/support/initiatives');
  assert.equal(removedOnWww('/ex-de/ressourcen/media/'), '/ex-de/ressourcen');
  assert.equal(removedOnWww('/ex-en/support/initiatives/t7release14-1'), '');
  assert.equal(removedOnWww('/ex-en/find/news-center/media'), '');
  assert.equal(removedOnWww(''), '');
});

test('rewriteHref: a link to one of the seven goes to its parent, and none of them is imported', () => {
  REMOVED.forEach(([u, parent]) => assert.equal(rewriteHref(u), parent, u));
  assert.equal(rewriteHref(`${W}/ex-de/ressourcen/Media#videos`), '/ex-de/ressourcen#videos');
  const imported = new Set(IMPORTED.map((p) => p.toLowerCase()));
  REMOVED.forEach(([, parent]) => assert.ok(imported.has(parent), `${parent} stays ours`));
  ['/ex-de/ressourcen/media', '/ex-en/support/initiatives/t7-release-14-0', '/ex-en/support/initiatives/archive/mandatory-interface-encryption']
    .forEach((p) => assert.ok(!imported.has(p), `${p} is not imported`));
});

test('German pairs and nav: a removed page is no twin and no nav entry', () => {
  const e = pairEntry('/ex-en/find/news-center/media', `${W}/ex-en/find/news-center/media`, { url: `${W}/ex-de/ressourcen/Media`, via: 'hreflang' });
  assert.equal(e.wwwDe, null);
  assert.equal(e.exDe, null);
  assert.deepEqual(germanOnlyNav([`${W}/ex-de/ressourcen/Media`, `${W}/ex-de/ressourcen/news`], []).map((x) => x.exDe), ['/ex-de/ressourcen/news']);
  const nav = mapNav([{ label: 'Ressourcen', href: `${W}/ex-de/ressourcen`, children: [
    { label: 'News', href: `${W}/ex-de/ressourcen/news`, children: [] },
    { label: 'Webcasts & Videos', href: `${W}/ex-de/ressourcen/Media`, children: [] },
  ] }], []);
  assert.deepEqual(nav[0].children.map((c) => c.label), ['News']);
});

test('the smoke check keeps no removed page on www', () => {
  assert.ok(!keptPaths().has('/ex-en/support/initiatives/t7-release-14-0'));
});

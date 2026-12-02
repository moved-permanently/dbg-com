/* order 142: www.eurex.com's German main navigation as a tree, each link mapped to our /ex-de path (the twin of an /ex-en page from pairs.json, or by the same slug rule for the German-only pages) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { germanNavTree, mapNav, navCounts } from '../tools/eurex-de/nav-core.mjs';
import { eurexSitePath } from '../tools/eurex-de/pairs-core.mjs';

const W = 'https://www.eurex.com';
const html = readFileSync(new URL('./fixtures/eurex-de/www-ex-de-home-nav.html', import.meta.url), 'utf8');
const pairs = JSON.parse(readFileSync(new URL('../tools/eurex-de/pairs.json', import.meta.url), 'utf8'));

test('germanNavTree: the seven top entries in www\'s order, each fly-out with its sections and their links', () => {
  const tree = germanNavTree(html);
  assert.deepEqual(tree.map((t) => t.label), ['Märkte', 'Handel', 'Clear', 'Daten', 'Support', 'Rules & Regs', 'Find']);
  assert.deepEqual(tree.map((t) => t.children.length), [11, 11, 0, 7, 0, 10, 13]);
  assert.deepEqual(tree.map((t) => t.children.reduce((n, c) => n + c.children.length, 0)), [30, 29, 0, 22, 0, 4, 7]);
  assert.equal(tree[0].href, null, 'a top entry that opens a fly-out has no page of its own');
  assert.equal(tree[2].href, `${W}/ex-en/clear`, 'Clear goes to the English page, as on www');
  assert.equal(tree[4].href, `${W}/ex-de/support`);
  const zins = tree[0].children[1];
  assert.deepEqual([zins.label, zins.href], ['Zinsderivate', `${W}/ex-de/maerkte/int`]);
  assert.deepEqual(zins.children.slice(0, 2).map((c) => [c.label, c.href]), [['Fixed Income Futures', `${W}/ex-de/maerkte/int/fix`], ['Fixed Income-Optionen', `${W}/ex-de/maerkte/int/fix-opt`]]);
  assert.deepEqual(zins.children[0].children, [], 'three levels, no more');
  assert.equal(germanNavTree('<html><body>no navigation</body></html>').length, 0);
});

const PAIRS = [
  { exEn: '/ex-en/markets/int', wwwDe: `${W}/ex-de/maerkte/int`, exDe: '/ex-de/maerkte/int' },
  { exEn: '/ex-en/markets/int/fix', wwwDe: `${W}/ex-de/maerkte/int/FIX`, exDe: '/ex-de/maerkte/int/fix' },
  { exEn: '/ex-en/find/x', wwwDe: null, exDe: null },
];
const TREE = [
  { label: 'Märkte', href: null, children: [{ label: 'Zinsderivate', href: `${W}/ex-de/maerkte/int`, children: [{ label: 'Fix', href: `${W}/ex-de/maerkte/int/fix`, children: [] }, { label: 'Neu', href: `${W}/ex-de/maerkte/int/Neu-Produkt`, children: [] }] }] },
  { label: 'Clear', href: `${W}/ex-en/clear`, children: [] },
];

test('mapNav: a twin\'s /ex-de and /ex-en paths from pairs.json (www\'s own path case-insensitively), a German-only page by the slug rule with its www URL and the flag, a link outside /ex-de as it is', () => {
  const [markets, clear] = mapNav(TREE, PAIRS);
  assert.deepEqual(markets, {
    label: 'Märkte', wwwDe: null, exDe: null, exEn: null, englishTwin: null, children: markets.children,
  });
  const [zins] = markets.children;
  assert.deepEqual([zins.wwwDe, zins.exDe, zins.exEn, zins.englishTwin], [`${W}/ex-de/maerkte/int`, '/ex-de/maerkte/int', '/ex-en/markets/int', true]);
  assert.deepEqual([zins.children[0].exDe, zins.children[0].exEn, zins.children[0].englishTwin], ['/ex-de/maerkte/int/fix', '/ex-en/markets/int/fix', true]);
  assert.deepEqual(zins.children[1], {
    label: 'Neu', wwwDe: `${W}/ex-de/maerkte/int/Neu-Produkt`, exDe: '/ex-de/maerkte/int/neu-produkt', exEn: null, englishTwin: false, children: [],
  });
  assert.deepEqual(clear, {
    label: 'Clear', wwwDe: null, exDe: null, exEn: null, englishTwin: null, link: `${W}/ex-en/clear`, children: [],
  });
  assert.deepEqual(navCounts(mapNav(TREE, PAIRS)), {
    top: 2, links: 3, mappedToTwins: 2, germanOnly: 1, otherLinks: 1,
  });
});

test('nav-de.json: the navigation of www.eurex.com/ex-de/ mapped with pairs.json; its German-only pages are exactly the 70 of order 141', () => {
  const file = new URL('../tools/eurex-de/nav-de.json', import.meta.url);
  assert.ok(existsSync(file), 'node tools/eurex-de/nav-de.mjs writes it');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(data.nav, mapNav(germanNavTree(html), pairs.pages));
  assert.deepEqual(data.counts, navCounts(data.nav));
  const only = [];
  const walk = (nodes) => nodes.forEach((n) => { if (n.englishTwin === false) only.push(n); walk(n.children); });
  walk(data.nav);
  assert.deepEqual(only.map((n) => n.wwwDe).sort(), pairs.germanOnlyNav.map((g) => g.wwwDe).sort());
  only.forEach((n) => assert.equal(n.exDe, eurexSitePath(n.wwwDe)));
});

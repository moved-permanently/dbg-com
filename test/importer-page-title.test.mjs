import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageTitle } from '../tools/importer/lib/page-title.js';

// order 171b: www titles the board CVs with their section's name (og:title "Aufsichtsrat" on
// /cv-kozmiensky, h1 "Sigrid Kozmiensky"): the site search listed 14 hits called "Aufsichtsrat".
// When the title is the name of the page the CV hangs under (a breadcrumb ancestor, or the
// navigation's entry for another page beside it) and the h1 names something else, the title is
// the h1.
const CG = '/dbg-de/investor-relations/corporate-governance';
const nav = [
  { label: 'Corporate Governance', href: CG },
  { label: 'Vorstand', href: `${CG}/vorstand-overview` },
  { label: 'Aufsichtsrat', href: `${CG}/aufsichtsrat` },
  { label: 'Compliance', href: `${CG}/compliance` },
  { label: 'Kontakt', href: '/dbg-de/ueber-uns/kontakt' },
];
const crumbs = [
  { label: 'Deutsche Börse Group', href: '/dbg-de' },
  { label: 'Investor Relations', href: '/dbg-de/investor-relations' },
  { label: 'Corporate Governance', href: CG },
];

test('pageTitle: a CV titled with its section name takes its h1', () => {
  assert.equal(pageTitle({
    title: 'Aufsichtsrat', h1: 'Sigrid Kozmiensky', path: `${CG}/cv-kozmiensky`, crumbs, nav,
  }), 'Sigrid Kozmiensky');
  // the English twin; the nav address may be absolute and carry .html
  assert.equal(pageTitle({
    title: 'Supervisory Board',
    h1: ' Dr. Markus  Beck ',
    path: '/dbg-en/investor-relations/corporate-governance/cv-markus-beck',
    nav: [{ label: 'Supervisory Board', href: 'https://www.deutsche-boerse.com/dbg-en/investor-relations/corporate-governance/supervisory-board.html' }],
  }), 'Dr. Markus Beck');
});

test('pageTitle: a title naming a breadcrumb ancestor takes the h1', () => {
  assert.equal(pageTitle({
    title: 'Corporate Governance', h1: 'Satzung', path: `${CG}/satzung`, crumbs,
  }), 'Satzung');
});

test('pageTitle: a CV that carries its own name keeps it', () => {
  assert.equal(pageTitle({
    title: 'Christian Kromann', h1: 'Christian Kromann', path: `${CG}/cv-kromann`, crumbs, nav,
  }), 'Christian Kromann');
  assert.equal(pageTitle({
    title: 'Jens Schulte', h1: 'Dr. Jens Schulte', path: `${CG}/cv-j-schulte`, crumbs, nav,
  }), 'Jens Schulte');
});

test('pageTitle: a section page titled with its own name keeps it', () => {
  // its own nav entry is no other page
  assert.equal(pageTitle({
    title: 'Aufsichtsrat', h1: 'Aufsichtsrat der Deutsche Börse AG', path: `${CG}/aufsichtsrat`, crumbs, nav,
  }), 'Aufsichtsrat');
  assert.equal(pageTitle({
    title: 'Compliance', h1: 'Compliance Richtlinien', path: `${CG}/compliance/`, crumbs, nav,
  }), 'Compliance');
  // the same section under a second address beside it: the h1 names the section too
  assert.equal(pageTitle({
    title: 'Executive Board',
    h1: 'Executive Board of Deutsche Börse AG',
    path: '/dbg-en/investor-relations/corporate-governance/executive-board-overview/executive-board',
    crumbs: [{ label: 'Executive Board', href: '/dbg-en/investor-relations/corporate-governance/executive-board-overview' }],
  }), 'Executive Board');
});

test('pageTitle: a nav entry outside the page\'s own folder is no section of it', () => {
  // the meta nav's Kontakt (/dbg-de/ueber-uns/kontakt) is not the sustainability contact's section
  assert.equal(pageTitle({
    title: 'Kontakt',
    h1: 'Ansprechpartner*innen',
    path: '/dbg-de/ueber-uns/nachhaltigkeit/nachhaltigkeit-kontakt',
    crumbs: [{ label: 'Über uns', href: '/dbg-de/ueber-uns' }, { label: 'Nachhaltigkeit', href: '/dbg-de/ueber-uns/nachhaltigkeit' }],
    nav,
  }), 'Kontakt');
});

// order 192: www titles the three Brexit pages "brexit" and three explainers with their address
// ("exchange-markets", "targeting-share-investments") or a phrase in lower case ("financial
// education"). A title without a single capital letter is a keyword, not a title: the page is
// titled with its h1 (which here contains the keyword, so the rule above did not fire).
test('pageTitle: a title in lower case only (a keyword or an address) takes the h1', () => {
  assert.equal(pageTitle({
    title: 'brexit',
    h1: 'Deutsche Börse Group reaches milestone in Brexit preparations',
    path: '/dbg-en/about-us/regulation/regulation-hd/reg-topics-brexit/brexit-milestone',
  }), 'Deutsche Börse Group reaches milestone in Brexit preparations');
  assert.equal(pageTitle({
    title: 'brexit', h1: 'Gruppe Deutsche Börse ist gut auf den Brexit vorbereitet', path: '/dbg-de/x',
  }), 'Gruppe Deutsche Börse ist gut auf den Brexit vorbereitet');
  assert.equal(pageTitle({ title: 'exchange-markets', h1: 'Exchanges Make for Organized Markets', path: '/dbg-en/y' }), 'Exchanges Make for Organized Markets');
  assert.equal(pageTitle({ title: 'financial education', h1: ' Education Promotes  Equal Opportunities ', path: '/dbg-en/z' }), 'Education Promotes Equal Opportunities');
});

test('pageTitle: a title with a capital letter, or an h1 in lower case too, stays', () => {
  assert.equal(pageTitle({ title: 'Brexit', h1: 'Deutsche Börse Group reaches milestone in Brexit preparations', path: '/dbg-en/x' }), 'Brexit');
  assert.equal(pageTitle({ title: 'eTrading', h1: 'eTrading at Xetra', path: '/dbg-en/x' }), 'eTrading');
  assert.equal(pageTitle({ title: 'brexit', h1: 'brexit', path: '/dbg-en/x' }), 'brexit');
  assert.equal(pageTitle({ title: 'brexit', h1: 'brexit news', path: '/dbg-en/x' }), 'brexit');
  assert.equal(pageTitle({ title: '360t', h1: '', path: '/dbg-en/x' }), '360t');
  assert.equal(pageTitle({ title: '2025', h1: 'Annual Report 2025', path: '/dbg-en/x' }), '2025');
});

test('pageTitle: no h1, no title or no sections leave the title as it is', () => {
  assert.equal(pageTitle({
    title: 'Aufsichtsrat', h1: '', path: `${CG}/cv-x`, nav,
  }), 'Aufsichtsrat');
  assert.equal(pageTitle({ title: 'Aufsichtsrat', h1: 'Sigrid Kozmiensky', path: `${CG}/cv-x` }), 'Aufsichtsrat');
  assert.equal(pageTitle({
    title: '', h1: 'Sigrid Kozmiensky', path: `${CG}/cv-x`, nav,
  }), '');
  assert.equal(pageTitle({}), '');
});

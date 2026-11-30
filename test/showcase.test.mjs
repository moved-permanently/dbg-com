import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandFor, noticeTexts, noticeApplies } from '../scripts/showcase-notice.js';
import { badgeText, placement } from '../scripts/demo-badge.js';

test('brandFor names the brand of each host', () => {
  assert.equal(brandFor('deutsche-boerse.goeslive.today'), 'Deutsche Börse Group');
  assert.equal(brandFor('main--dbg-com--moved-permanently.aem.page'), 'Deutsche Börse Group');
  assert.equal(brandFor('eurex.goeslive.today'), 'Eurex');
  assert.equal(brandFor('main--dbg-eurex--moved-permanently.aem.live'), 'Eurex');
  assert.equal(brandFor('localhost'), 'Deutsche Börse Group');
});

test('noticeTexts speaks German on German pages, English otherwise', () => {
  const de = noticeTexts('Eurex', 'de');
  assert.equal(de.lang, 'de');
  assert.equal(de.title, 'Technische Demo');
  assert.equal(de.text, 'Diese Seite ist eine technische Demo, keine offizielle Website von Eurex. Sie dient nur zu Demonstrationszwecken.');
  assert.equal(de.button, 'Verstanden');
  const en = noticeTexts('Deutsche Börse Group', 'en-GB');
  assert.equal(en.lang, 'en');
  assert.equal(en.text, 'This page is a technical showcase, not an official Deutsche Börse Group website. It is for demonstration purposes only.');
  assert.equal(noticeTexts('Eurex', '').lang, 'en');
  assert.equal(noticeTexts('Deutsche Börse Group', 'de').text, 'Diese Seite ist eine technische Demo, keine offizielle Website der Deutsche Börse Group. Sie dient nur zu Demonstrationszwecken.');
});

test('noticeApplies: never framed (DA, Experience Workspace) or under /tools/', () => {
  assert.equal(noticeApplies({ framed: false, pathname: '/dbg-de' }), true);
  assert.equal(noticeApplies({ framed: true, pathname: '/dbg-de' }), false);
  assert.equal(noticeApplies({ framed: false, pathname: '/tools/sidekick/x' }), false);
});

test('badgeText says it in the page language', () => {
  assert.equal(badgeText('Eurex', 'en'), 'Not a Eurex website');
  assert.equal(badgeText('Deutsche Börse Group', 'de'), 'Keine Website der Deutsche Börse Group');
  assert.equal(badgeText('Eurex', 'de'), 'Keine Website von Eurex');
});

test('placement lifts the badge above a corner obstacle and hides under an overlay', () => {
  assert.deepEqual(placement({ top: 760, bottom: 788 }, 800, []), { lift: 0, hidden: false });
  assert.deepEqual(placement({ top: 760, bottom: 788 }, 800, [{ top: 700 }]), { lift: 96, hidden: false });
  assert.deepEqual(placement({ top: 760, bottom: 788 }, 800, [{ top: 100 }]), { lift: 0, hidden: true });
});

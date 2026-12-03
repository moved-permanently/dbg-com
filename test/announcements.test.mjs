/* order 167: IR announcement details copied from www by an import plan: the kind of a path, www's detail page read (title, date line, summary, text with tables), the generated page (IR breadcrumb, date line, tables as table blocks, the source line in the page language, metadata), and which items a run takes. Every text here is invented ("Testdaten") in www's markup. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  announcementKind, parseAnnouncement, announcementPage, firstSentence, announcementTodo, ANNOUNCEMENT_LISTS,
} from '../tools/workers/dbg-edge/src/import/announcements.js';

const WWW_DE = 'https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/Testdaten-Inc.-Wilmington-5634286';
const DETAIL = `<html><body><section class="dbg-main-section"><h1 class="dbg-page-title">Testdaten Inc., Wilmington</h1>
<div class="eurex-document-teaser-container"><div class="topline"><p class="date">Erschienen am: 15.10.2026</p></div>
<div class="row-with-description"><div class="text-highlight"><p>Testdaten AG: Veröffentlichung gemäß § 40 WpHG</p></div></div>
<div class="row-with-picture"><div class="detailText"><div class="paragraph"><p>Testdaten AG. Die Stimmrechte wurden mitgeteilt.</p>
<p>Zweiter Absatz mit <a href="/dbg-de/x.pdf">Anhang (PDF)</a> und <a href="https://nwr.eqs-cockpit.com/a?b=c">EQS News</a>.</p>
<div class="tableWrapper"><table class="imported-announcement"><tbody><tr><td>Name:</td><td>Testdaten AG</td></tr><tr><td>Ort:</td><td>Frankfurt<br>Deutschland</td></tr></tbody></table></div>
<script>alert(1)</script></div></div></div></div></section></body></html>`;

test('ANNOUNCEMENT_LISTS and announcementKind: the three lists in both languages; a detail path names its kind, list and language', () => {
  assert.equal(ANNOUNCEMENT_LISTS.length, 6);
  const k = announcementKind('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-inc-wilmington-5634286');
  assert.deepEqual([k.source, k.lang, k.list.title], ['dbg-voting-rights', 'de', 'Stimmrechtsmitteilungen']);
  assert.equal(announcementKind('/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements/x-5552672').list.title, 'Ad-hoc Announcements');
  assert.equal(announcementKind('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen'), null, 'the list itself');
  assert.equal(announcementKind('/dbg-de/investor-relations/mitteilungen-und-services/media-releases/x-1'), null, 'another list');
  assert.equal(announcementKind('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/../x-1'), null);
});

test('parseAnnouncement: the title, www\'s date line, the summary and the text; scripts left out; null when the page is not a detail', () => {
  const p = parseAnnouncement(DETAIL);
  assert.equal(p.title, 'Testdaten Inc., Wilmington');
  assert.equal(p.topline, 'Erschienen am: 15.10.2026');
  assert.equal(p.highlight, 'Testdaten AG: Veröffentlichung gemäß § 40 WpHG');
  assert.match(p.detail, /Die Stimmrechte wurden mitgeteilt/);
  assert.doesNotMatch(p.detail, /alert/);
  assert.equal(parseAnnouncement('<html><h1>Other</h1></html>'), null);
});

test('firstSentence: up to the first full stop after a few words, at most 200 characters', () => {
  assert.equal(firstSentence('Testdaten AG. Die Stimmrechte wurden mitgeteilt. Mehr.'), 'Testdaten AG. Die Stimmrechte wurden mitgeteilt.');
  assert.equal(firstSentence('Ohne Punkt'), 'Ohne Punkt');
  assert.ok(firstSentence('wort '.repeat(100)).length <= 200);
  // www's EQS texts: abbreviations and amounts do not end a sentence, the issuer line repeated by
  // the disclosure service is said once
  assert.equal(
    firstSentence('Testdaten AG: Ausgabe von Anleihen über EUR 600 Mio. und einer Laufzeit bis 2031. Weiter.'),
    'Testdaten AG: Ausgabe von Anleihen über EUR 600 Mio. und einer Laufzeit bis 2031.',
  );
  assert.equal(
    firstSentence('Bekanntmachung nach Art. 5 Abs. 1 lit. b) der Verordnung (EU) Nr. 596/2014 über Testdaten. Weiter.'),
    'Bekanntmachung nach Art. 5 Abs. 1 lit. b) der Verordnung (EU) Nr. 596/2014 über Testdaten.',
  );
  assert.equal(firstSentence('Testdaten AG Testdaten AG Testdaten AG: Die Testdaten AG gibt etwas bekannt. Weiter.'), 'Testdaten AG: Die Testdaten AG gibt etwas bekannt.');
});

test('announcementPage: a one-cell layout table around the text (www\'s voting rights notices) is unwrapped, the tables in it become table blocks', () => {
  const nested = DETAIL.replace('<div class="tableWrapper">', '<table class="noRichtextTable noDataTable"><tbody><tr><td>Testdaten AG<br><strong>1. Angaben zum Emittenten</strong><div class="tableWrapper">')
    .replace('</table></div>', '</table></div></td></tr></tbody></table>');
  const h = announcementPage({ item: { url: WWW_DE }, html: nested, now: new Date('2026-12-03T08:00:00Z') }).html;
  assert.doesNotMatch(h, /<table|<td/);
  // inside www's 728 px layout table (voting rights) a data table keeps that width on phones
  assert.match(h, /Testdaten AG<br><strong>1\. Angaben zum Emittenten<\/strong>\s*<div class="table spaced wide auto"><div><div>Name:<\/div>/);
  assert.equal((h.match(/class="table /g) || []).length, 1);
  // a data table of one cell (www's box around a date) stays a table block
  const box = DETAIL.replace('<div class="tableWrapper">', '<div class="tableWrapper"><table class="imported-announcement richtextTable dataTable"><tbody><tr><td>08.10.2026</td></tr></tbody></table></div><div class="tableWrapper">');
  assert.match(announcementPage({ item: { url: WWW_DE }, html: box }).html, /<div class="table spaced"><div><div>08\.10\.2026<\/div><\/div><\/div>/);
});

test('announcementPage: the description is the first sentence of the first line that says something (www\'s EQS texts are lines without full stops: the issuer, the heading, the date)', () => {
  const eqs = DETAIL.replace(
    '<p>Testdaten AG. Die Stimmrechte wurden mitgeteilt.</p>',
    '<p>Testdaten Inc., Wilmington<br>Testdaten AG<br>Testdaten AG Testdaten AG: Veröffentlichung von Testdaten mit dem Ziel der europaweiten Verbreitung<br>15.10.2026 / 11:57 CET/CEST</p>',
  );
  const page = announcementPage({ item: { url: WWW_DE }, html: eqs });
  assert.equal(page.description, 'Testdaten AG: Veröffentlichung von Testdaten mit dem Ziel der europaweiten Verbreitung');
});

test('announcementPage: the IR breadcrumb, h1, date line, summary, text with tables as table blocks, links absolute to www, the German source line, metadata', () => {
  const page = announcementPage({
    item: { url: WWW_DE, source: 'dbg-voting-rights', title: 'Testdaten Inc., Wilmington' }, html: DETAIL, now: new Date('2026-12-03T08:00:00Z'),
  });
  assert.equal(page.path, '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-inc-wilmington-5634286');
  assert.equal(page.title, 'Testdaten Inc., Wilmington');
  const h = page.html;
  assert.match(h, /<div class="breadcrumb">[\s\S]*href="\/dbg-de"[\s\S]*Investor Relations[\s\S]*Mitteilungen &amp; Services[\s\S]*href="\/dbg-de\/investor-relations\/mitteilungen-und-services\/stimmrechtsmitteilungen">Stimmrechtsmitteilungen/);
  assert.match(h, /<h1>Testdaten Inc\., Wilmington<\/h1>/);
  assert.match(h, /<div class="topline"><div><div>Erschienen am: 15\.10\.2026<\/div><\/div><\/div>/);
  assert.match(h, /<div class="text-highlight"><div><div>Testdaten AG: Veröffentlichung gemäß § 40 WpHG<\/div><\/div><\/div>/);
  // a data table on its own (ad-hoc, other regulatory) fits the column on phones, as on www
  assert.match(h, /<div class="table spaced"><div><div>Name:<\/div><div>Testdaten AG<\/div><\/div><div><div>Ort:<\/div><div>Frankfurt<br>Deutschland<\/div><\/div><\/div>/);
  assert.match(h, /href="https:\/\/www\.deutsche-boerse\.com\/dbg-de\/x\.pdf"/, 'attachments stay www\'s files');
  assert.doesNotMatch(h, /<script|alert/);
  assert.match(h, /Quelle: <a href="https:\/\/www\.deutsche-boerse\.com\/dbg-de\/[^"]+5634286">www\.deutsche-boerse\.com<\/a> \(Originalmeldung\), automatisch übernommen am 03\.12\.2026/);
  assert.match(h, /<div class="metadata">[\s\S]*<div>Template<\/div><div>announcement<\/div>[\s\S]*<div>lang<\/div><div>de<\/div>[\s\S]*<div>Description<\/div><div>Testdaten AG\. Die Stimmrechte wurden mitgeteilt\.<\/div>[\s\S]*<div>sidebar-contact<\/div><div>\/fragments\/sidebar-contact-ir<\/div>/);
  assert.equal(page.description, 'Testdaten AG. Die Stimmrechte wurden mitgeteilt.');
  const en = announcementPage({
    item: { url: WWW_DE.replace('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/', '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings/'), source: 'dbg-voting-rights' },
    html: DETAIL.replace('Erschienen am: 15.10.2026', 'Release date: Oct 15, 2026'),
    now: new Date('2026-12-03T08:00:00Z'),
  });
  assert.match(en.html, /Source: <a [^>]+>www\.deutsche-boerse\.com<\/a> \(original announcement\), copied automatically on 3 Dec 2026/);
  assert.match(en.html, /Announcements &amp; Services[\s\S]*Notifications of Major Holdings/);
  assert.match(en.html, /<div>lang<\/div><div>en<\/div>/);
  assert.throws(() => announcementPage({ item: { url: 'https://www.deutsche-boerse.com/dbg-de/other/x-1' }, html: DETAIL }), /not an IR announcement/);
  assert.throws(() => announcementPage({ item: { url: WWW_DE }, html: '<html></html>' }), (e) => e.status === 502 && /no announcement/.test(e.message));
});

test('announcementTodo: the items without a page yet, newest first per list, at most perRun; the pilot caps each list', () => {
  const items = (source, lang, n) => Array.from({ length: n }, (_, i) => ({ source, lang, url: `https://www.deutsche-boerse.com/${lang === 'de' ? 'dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen' : 'dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings'}/T-${1000 + i}`, date: `2026-11-${String(28 - i).padStart(2, '0')}` }));
  const all = [...items('dbg-voting-rights', 'de', 10), ...items('dbg-voting-rights', 'en', 10)];
  const done = new Map([[`/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/t-1000`, 'copied'], [`/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/t-1001`, 'exists']]);
  const t = announcementTodo(all, done, { perRun: 6 });
  assert.equal(t.take.length, 6);
  assert.equal(t.take[0].path, '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/t-1002');
  assert.equal(t.take[1].path, '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings/t-1000', 'the lists in turn, newest first');
  assert.deepEqual([t.total, t.copied, t.exists, t.left], [20, 1, 1, 18]);
  const pilot = announcementTodo(all, done, { perRun: 25, perList: 5 });
  assert.equal(pilot.take.length, 3 + 5, 'DE: 5 minus the two done; EN: 5');
});

test('announcementPathOf (order 167b): what an editor pastes (the showcase URL, the www URL, aem.page or aem.live, the path) gives the copy\'s path; anything else null', async () => {
  const { announcementPathOf } = await import('../tools/workers/dbg-edge/src/import/announcements.js');
  const PATH = '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/testdaten-inc-wilmington-5634286';
  assert.equal(announcementPathOf(`https://deutsche-boerse.goeslive.today${PATH}`), PATH);
  assert.equal(announcementPathOf(`  https://deutsche-boerse.goeslive.today${PATH}?x=1#top `), PATH);
  assert.equal(announcementPathOf(WWW_DE), PATH, 'www\'s mixed-case URL, lower-cased as showcaseUrl');
  assert.equal(announcementPathOf(`https://main--dbg-com--moved-permanently.aem.page${PATH}`), PATH);
  assert.equal(announcementPathOf(`https://main--dbg-com--moved-permanently.aem.live${PATH}.html`), PATH);
  assert.equal(announcementPathOf(PATH), PATH);
  assert.equal(announcementPathOf('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/Testdaten-Inc.-Wilmington-5634286'), PATH, 'www\'s path');
  assert.equal(announcementPathOf('/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen'), null, 'the list');
  assert.equal(announcementPathOf('https://example.com/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen/x-1'), null, 'another host');
  assert.equal(announcementPathOf('/dbg-de/media/x-1'), null);
  assert.equal(announcementPathOf(''), null);
});

test('announcementTodo (order 167b): a path handed back to editors (released) is never taken again and counts as released, not as left', () => {
  const items = [0, 1, 2].map((i) => ({ source: 'dbg-ad-hoc', lang: 'de', url: `https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen/T-${i}`, date: `2026-11-0${i + 1}` }));
  const released = new Map([['/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen/t-1', 'released']]);
  const t = announcementTodo(items, released, { perRun: 25 });
  assert.deepEqual(t.take.map((x) => x.path.split('/').pop()), ['t-2', 't-0']);
  assert.deepEqual([t.total, t.copied, t.exists, t.released, t.left], [3, 0, 0, 1, 2]);
});

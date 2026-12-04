/* order 203: Eurex circulars become our pages (an import plan next to plan 9600). The kind of a
   path (one segment under our two circulars lists, EN and DE, as www has them), www's URL as our
   path, the circular's number (its German twin has the same) and date, www's detail page read
   (title, date line, teaser, text with its tables, the attachments, the footer teaser), the
   generated page (the blocks the first Eurex batch has: breadcrumb, sub-navigation, topline, the
   text, the contact table, further-information with the PDFs as links to www, the teaser; the
   source line and the default share image as plan 9600's copies), and which items a run takes.
   Every text here is invented ("Testdaten") in www's markup. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CIRCULAR_LISTS, circularKind, circularPathOf, circularNumber, circularDate, parseCircular,
  circularPage, circularTodo,
} from '../tools/workers/dbg-edge/src/import/circulars.js';

const WWW_EN = 'https://www.eurex.com/ex-en/find/circulars/circular-5799418';
const WWW_DE = 'https://www.eurex.com/ex-de/ressourcen/rundschreiben/circular-5799388';
const DETAIL = (date = 'Dec 01, 2026', lang = 'en') => `<html><body>
<div class="topline"><div class="dbx-tagline-date "><div class="dbx-tagline-date__topline"> <span id="">${date}</span>
<p class="dbx-tagline-date__items"> Eurex </p> </div> </div></div>
<div class="dbx-article-header"><h1 class="dbx-heading dbx-heading--large dbx-article-header__heading">Testdaten Derivatives: Introduction of Testdaten Options</h1>
<div class="dbx-article-header__teaser-text"> Eurex Circular 083/26 Testdaten Derivatives: Introduction of Testdaten Options </div> </div>
<div class="dbx-container dbx-richtext"><div class="dbx-row"><div class="dbx-col-sm-12"><div>
<p><strong>1. Introduction</strong><br/><br/>Eurex Frankfurt AG will introduce Testdaten Options.<br/><br/><strong>2. Required action</strong><br/>None.</p>
<ul dir="ltr" class="rte--list"><li>Testdaten one,</li><li>Testdaten two.</li></ul>
<p>See Eurex Circular <a href="/ex-en/find/circulars/circular-5582814" target="_blank" rel="noopener"><span class="underline">063/26</span></a>.</p>
<p><strong>Further information</strong></p>
<div class="tableWrapper"><table class="richtextTable dataTable"><tbody>
<tr><td class="table-width-033"><p>Recipients: </p></td><td class="table-width-033"></td><td class="table-width-033"><p>All Testdaten Participants </p></td></tr>
<tr><td><p>Web: </p></td><td></td><td><a href="https://www.eurex.com/ex-en/trade/testdaten" target="_blank" rel="noopener"><span class="underline">Testdaten</span></a></td></tr>
<tr><td><p>Authorized by: </p></td><td></td><td><p>Testdaten Person</p></td></tr></tbody></table></div>
<p><br/></p></div></div></div></div>
<script>alert(1)</script>
<aside class="dbx-linklist dbx-col-12 dbx-linklist--aside"><h2 class="dbx-linklist__heading">${lang === 'de' ? 'Weitere Informationen' : 'Further information'}</h2>
<ul class="dbx-linklist__items"><li class="dbx-linklist__item "><a href="/resource/blob/1/aa/data/Testdaten_Attach1.pdf" class="dbx-link dbx-linklist__link "> <i class="dbx-icon icon-download"></i> Attachment 1 to Eurex circular 083/26 </a></li></ul></aside>
<div class="dbx-footer-teaser"><div class="dbx-card__main "><div class="dbx-tagline dbx-tagline--medium"><span class="dbx-tagline__text">Stay ahead of the curve</span></div>
<a href="/ex-en/find/newsletter-subscription" class="dbx-card__heading dbx-link"><h2 class="dbx-card__heading dbx-heading dbx-heading--ml"> Market &amp; Product Updates </h2></a>
<div class="dbx-card__short-text" > Subscribe for Testdaten insights. </div>
<div ><div class="space-cta"><a href="/ex-en/find/newsletter-subscription" class="dbx-link dbx-link--cta-btn "> Go to Newsletter Subscription </a></div></div></div></div>
<div class="dbx-toolbar">Trading calendar</div>
</body></html>`;

test('CIRCULAR_LISTS and circularKind: our two lists (EN, DE) under www\'s own paths; a detail is one segment under one', () => {
  assert.deepEqual(CIRCULAR_LISTS.map((l) => [l.lang, l.path]), [['en', '/ex-en/find/circulars'], ['de', '/ex-de/ressourcen/rundschreiben']]);
  assert.equal(circularKind('/ex-en/find/circulars/circular-5799418').lang, 'en');
  assert.equal(circularKind('/ex-en/find/circulars/eurex-readiness-newsflash-updates-december-2026-5745620').lang, 'en', 'a newsflash');
  assert.equal(circularKind('/ex-de/ressourcen/rundschreiben/circular-5799388').lang, 'de');
  assert.equal(circularKind('/ex-en/find/circulars'), null, 'the list itself');
  assert.equal(circularKind('/ex-en/find/circulars/a/b-1'), null);
  assert.equal(circularKind('/ex-en/find/circulars/../x-1'), null);
  assert.equal(circularKind('/dbg-en/find/circulars/circular-1'), null);
});

test('circularPathOf: www\'s URL as our path (lower-cased, as showcaseUrl has it); anything else null', () => {
  assert.equal(circularPathOf(WWW_EN), '/ex-en/find/circulars/circular-5799418');
  assert.equal(circularPathOf('https://www.eurex.com/ex-en/find/circulars/Eurex-Readiness-Newsflash-Updates-December-2026-5745620'), '/ex-en/find/circulars/eurex-readiness-newsflash-updates-december-2026-5745620');
  assert.equal(circularPathOf(WWW_DE), '/ex-de/ressourcen/rundschreiben/circular-5799388');
  assert.equal(circularPathOf('https://www.eurex.com/ex-en/find/news-center/x-1'), null);
  assert.equal(circularPathOf('https://www.deutsche-boerse.com/ex-en/find/circulars/circular-1'), null, 'not www.eurex.com');
});

test('circularNumber: "083/2026: …" of the list and "Eurex Circular 083/26 …" of the page give 083/2026; a newsflash has none', () => {
  assert.equal(circularNumber('083/2026: Testdaten Derivatives'), '083/2026');
  assert.equal(circularNumber('Eurex Circular 083/26 Testdaten Derivatives'), '083/2026');
  assert.equal(circularNumber('Eurex-Rundschreiben 083/26 Testdaten'), '083/2026');
  assert.equal(circularNumber('Eurex Readiness Newsflash | Updates December 2026'), null);
});

test('circularDate: www\'s date line, EN "Dec 01, 2026" and DE "01. Dez. 2026" as an ISO date; else null', () => {
  assert.equal(circularDate('Dec 01, 2026'), '2026-12-01');
  assert.equal(circularDate('30. Nov. 2026'), '2026-11-30');
  assert.equal(circularDate('01. Dez. 2026'), '2026-12-01');
  assert.equal(circularDate('Testdaten'), null);
});

test('parseCircular: the title, date, teaser, text (tables in it), the attachments (absolute to www) and the footer teaser; scripts out; null when the page is no circular', () => {
  const p = parseCircular(DETAIL());
  assert.equal(p.title, 'Testdaten Derivatives: Introduction of Testdaten Options');
  assert.equal(p.date, '2026-12-01');
  assert.equal(p.teaser, 'Eurex Circular 083/26 Testdaten Derivatives: Introduction of Testdaten Options');
  assert.match(p.body, /Eurex Frankfurt AG will introduce Testdaten Options/);
  assert.match(p.body, /<table/);
  assert.doesNotMatch(p.body, /alert|Trading calendar|Stay ahead/);
  assert.deepEqual(p.attachments, [{ href: 'https://www.eurex.com/resource/blob/1/aa/data/Testdaten_Attach1.pdf', text: 'Attachment 1 to Eurex circular 083/26' }]);
  assert.equal(p.attachmentsHeading, 'Further information');
  assert.deepEqual(p.footer, {
    tagline: 'Stay ahead of the curve', heading: 'Market & Product Updates', text: 'Subscribe for Testdaten insights.', href: 'https://www.eurex.com/ex-en/find/newsletter-subscription', cta: 'Go to Newsletter Subscription',
  });
  assert.equal(parseCircular('<html><h1>Other</h1></html>'), null);
});

test('circularPage: the blocks of the first Eurex batch\'s circular page, the source line, the default share image, the date and the attachments; DE in German', () => {
  const page = circularPage({ item: { url: WWW_EN, title: '083/2026: Testdaten Derivatives' }, html: DETAIL(), now: new Date('2026-12-04T08:00:00Z') });
  assert.equal(page.path, '/ex-en/find/circulars/circular-5799418');
  assert.equal(page.title, 'Testdaten Derivatives: Introduction of Testdaten Options');
  assert.equal(page.published, '2026-12-01');
  assert.equal(page.number, '083/2026');
  assert.deepEqual(page.attachments, ['https://www.eurex.com/resource/blob/1/aa/data/Testdaten_Attach1.pdf']);
  const h = page.html;
  assert.match(h, /<div class="breadcrumb"><div><div><ul><li><a href="\/ex-en">Eurex<\/a><\/li><li><a href="\/ex-en\/find">Find<\/a><\/li><li><a href="\/ex-en\/find\/circulars">Circulars &amp; Newsflashes<\/a><\/li><li>Testdaten Derivatives: Introduction of Testdaten Options<\/li><\/ul><\/div><\/div><\/div>/);
  assert.match(h, /<div class="sub-navigation">[\s\S]*href="\/ex-en\/find\/circulars">Circulars &amp; Newsflashes<\/a>/);
  assert.match(h, /<div class="topline"><div><div><p>Dec 01, 2026<\/p><p>Eurex<\/p><\/div><\/div><\/div>/);
  assert.match(h, /<h1>Testdaten Derivatives: Introduction of Testdaten Options<\/h1>\s*<p>Eurex Circular 083\/26 Testdaten Derivatives: Introduction of Testdaten Options<\/p>/);
  assert.match(h, /<p><strong>1\. Introduction<\/strong><\/p>\s*<p>Eurex Frankfurt AG will introduce Testdaten Options\.<\/p>/, 'paragraphs split at www\'s double line breaks');
  assert.match(h, /href="https:\/\/www\.eurex\.com\/ex-en\/find\/circulars\/circular-5582814"/, 'links absolute to www');
  assert.match(h, /<div class="table"><div><div>Recipients:<\/div><div><\/div><div>All Testdaten Participants<\/div><\/div>/);
  assert.match(h, /<div class="further-information"><div><div><h2>Further information<\/h2><ul><li><a href="https:\/\/www\.eurex\.com\/resource\/blob\/1\/aa\/data\/Testdaten_Attach1\.pdf">Attachment 1 to Eurex circular 083\/26<\/a><\/li><\/ul><\/div><\/div><\/div>/);
  assert.match(h, /<div class="teaser shapes"><div><div><p>Stay ahead of the curve<\/p><h2>Market &amp; Product Updates<\/h2><p>Subscribe for Testdaten insights\.<\/p><p><strong><a href="https:\/\/www\.eurex\.com\/ex-en\/find\/newsletter-subscription">Go to Newsletter Subscription<\/a><\/strong><\/p><\/div><\/div><\/div>/);
  assert.match(h, /Source: <a href="https:\/\/www\.eurex\.com\/ex-en\/find\/circulars\/circular-5799418">www\.eurex\.com<\/a> \(original circular\), copied automatically on 4 Dec 2026/);
  assert.match(h, /<div class="metadata"><div><div>Image<\/div><div>\/default-meta-image\.png<\/div><\/div><div><div>Theme<\/div><div>eurex<\/div><\/div><div><div>Title<\/div><div>Testdaten Derivatives: Introduction of Testdaten Options<\/div><\/div><div><div>Description<\/div><div>Eurex Circular 083\/26 Testdaten Derivatives: Introduction of Testdaten Options<\/div><\/div>/);
  assert.doesNotMatch(h, /<script|alert/);
  const de = circularPage({ item: { url: WWW_DE }, html: DETAIL('01. Dez. 2026', 'de'), now: new Date('2026-12-04T08:00:00Z') });
  assert.equal(de.path, '/ex-de/ressourcen/rundschreiben/circular-5799388');
  assert.equal(de.published, '2026-12-01');
  assert.match(de.html, /<li><a href="\/ex-de">Eurex<\/a><\/li><li><a href="\/ex-de\/ressourcen">Find<\/a><\/li><li><a href="\/ex-de\/ressourcen\/rundschreiben">Rundschreiben &amp; Mailings<\/a><\/li>/);
  assert.match(de.html, /<h2>Weitere Informationen<\/h2>/);
  assert.match(de.html, /Quelle: <a href="[^"]+circular-5799388">www\.eurex\.com<\/a> \(Original-Rundschreiben\), automatisch übernommen am 04\.12\.2026/);
  assert.throws(() => circularPage({ item: { url: 'https://www.eurex.com/ex-en/find/news-center/x-1' }, html: DETAIL() }), /not a Eurex circular/);
  assert.throws(() => circularPage({ item: { url: WWW_EN }, html: '<html></html>' }), (e) => e.status === 502);
  // a circular without attachments: no further-information block
  const none = DETAIL().replace(/<aside[\s\S]*?<\/aside>/, '');
  assert.doesNotMatch(circularPage({ item: { url: WWW_EN }, html: none }).html, /further-information/);
});

test('circularTodo: the items without a page, newest first by date over both lists, at most perRun; the pilot cap counts every item ever taken; exists, copied and failed count apart', () => {
  const it = (lang, id, date) => ({
    url: lang === 'en' ? `https://www.eurex.com/ex-en/find/circulars/circular-${id}` : `https://www.eurex.com/ex-de/ressourcen/rundschreiben/circular-${id}`, lang, date, title: `T ${id}`,
  });
  const items = [it('en', 1, '2026-12-01'), it('de', 2, '2026-12-01'), it('en', 3, '2026-11-30'), it('en', 4, '2026-12-03'), it('de', 5, '2026-10-01')];
  const t = circularTodo(items, new Map(), { perRun: 3 });
  assert.deepEqual(t.take.map((x) => x.path.split('-').pop()), ['4', '1', '2']);
  assert.deepEqual([t.total, t.copied, t.left], [5, 0, 5]);
  const done = new Map([['/ex-en/find/circulars/circular-4', 'copied'], ['/ex-en/find/circulars/circular-1', 'exists'], ['/ex-de/ressourcen/rundschreiben/circular-5', 'failed']]);
  const t2 = circularTodo(items, done, { perRun: 25 });
  assert.deepEqual(t2.take.map((x) => x.path.split('-').pop()), ['2', '3']);
  assert.deepEqual([t2.total, t2.copied, t2.exists, t2.failed, t2.left], [5, 1, 1, 1, 2]);
  assert.deepEqual(circularTodo(items, done, { perRun: 25, cap: 4 }).take.map((x) => x.path.split('-').pop()), ['2'], 'the pilot: 3 taken before, 1 more');
  assert.deepEqual(circularTodo(items, done, { perRun: 25, cap: 3 }).take, []);
  assert.equal(circularTodo([{ ...it('en', 9, '2026-12-01'), url: 'https://www.eurex.com/ex-en/find/news-center/x-9' }], new Map()).total, 0, 'not a circular');
  // a circular that failed is tried again first; it was taken already, so the cap is not used up
  const retry = new Map([['/ex-en/find/circulars/circular-4', 'copied'], ['/ex-en/find/circulars/circular-3', 'retry']]);
  const t3 = circularTodo(items, retry, { perRun: 25, cap: 3 });
  assert.deepEqual(t3.take.map((x) => x.path.split('-').pop()), ['3', '1'], 'the retry, then one new: 2 taken, cap 3');
  assert.deepEqual([t3.failed, t3.left], [1, 4], 'a retry is failed and still left, as plan 9600 counts it');
  assert.deepEqual(circularTodo(items, retry, { perRun: 1 }).take.map((x) => x.path.split('-').pop()), ['3']);
});

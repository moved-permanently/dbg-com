// The pure parts of the digest: the sections from the API answers, the CSV, the static HTML and
// the command line. Against recorded answers only (test/fixtures).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pressSection, irSection, instrumentSection, buildDigest, toCsv, toHtml, parseArgs, safeHref, escapeHtml, csvCell, IR_SOURCES,
} from '../lib/digest.mjs';

const BASE = 'https://deutsche-boerse.goeslive.today';
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')).body;

test('pressSection: newest first as the API answers, each linked to the showcase copy where there is one, else www', () => {
  const s = pressSection(fixture('press-en'), 'en');
  assert.equal(s.title, 'Press releases');
  assert.equal(s.rows.length, 5);
  assert.deepEqual(s.rows.map((r) => r.showcase), [false, true, false, true, false]);
  assert.ok(s.rows[1].href.startsWith(`${BASE}/dbg-en/media/news-stories/press-releases/`));
  assert.ok(s.rows[0].href.startsWith('https://www.deutsche-boerse.com/dbg-en/'));
  assert.equal(s.total, fixture('press-en').total);
  assert.equal(pressSection(fixture('press-de'), 'de').title, 'Pressemitteilungen');
});

test('irSection: the list with its total, whether there is more, the topic as detail', () => {
  const body = fixture('ir-voting-rights-en');
  const s = irSection(body, 'dbg-voting-rights', 'en');
  assert.deepEqual([s.title, s.total, s.more, s.rows.length], ['Notifications of major holdings', body.total, true, 5]);
  assert.equal(s.rows[0].detail, body.items[0].topic);
  assert.deepEqual(Object.keys(IR_SOURCES), ['dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory']);
  assert.equal(irSection(body, 'dbg-voting-rights', 'de').title, 'Stimmrechtsmitteilungen');
});

test('instrumentSection: name, ISIN, type and venue; a link to the showcase\'s product search for the ISIN', () => {
  const body = fixture('instruments-sap');
  const s = instrumentSection(body, 'SAP', 'en', BASE);
  assert.equal(s.title, 'Instrument search: SAP');
  assert.deepEqual([s.total, s.estimated], [body.total, body.estimated ?? false]);
  assert.equal(s.rows[0].title, `${body.items[0].name} (${body.items[0].isin})`);
  assert.equal(s.rows[0].href, `${BASE}/dbg-en/product-search?q=${body.items[0].isin}`);
  assert.match(s.rows[0].detail, /Share · Xetra/);
  assert.equal(instrumentSection(body, 'SAP', 'de', BASE).rows[0].href, `${BASE}/dbg-de/produktsuche?q=${body.items[0].isin}`);
  assert.equal(instrumentSection(body, 'SAP', 'de', BASE).title, 'Produktsuche: SAP');
});

test('safeHref, escapeHtml, csvCell', () => {
  assert.equal(safeHref('https://x.example/a?b=1'), 'https://x.example/a?b=1');
  ['javascript:alert(1)', 'data:text/html,x', '//evil.example', '', null, 'ftp://x'].forEach((h) => assert.equal(safeHref(h), null, String(h)));
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a, "b"\nc'), '"a, ""b""\nc"');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"', 'no formula in a spreadsheet');
  assert.equal(csvCell('-1'), "'-1");
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(true), 'yes');
});

const digest = () => buildDigest({
  generatedAt: new Date('2026-12-02T06:40:00Z'),
  lang: 'en',
  base: BASE,
  sections: [pressSection(fixture('press-en'), 'en'), irSection(fixture('ir-voting-rights-en'), 'dbg-voting-rights', 'en'), instrumentSection(fixture('instruments-sap'), 'SAP', 'en', BASE)],
  requests: [{ path: '/api/news?source=dbg-press&lang=en&limit=5', status: 304, fromCache: true, attempts: 1 }],
});

test('toCsv: one header, one row per entry with its section, CRLF line ends', () => {
  const csv = toCsv(digest());
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'section,date,title,detail,url,on_showcase');
  assert.equal(lines.length, 1 + 15 + 1, 'three sections of 5, and the final line end');
  assert.equal(lines.at(-1), '');
  assert.match(lines[2], /^Press releases,2026-11-27,Deutsche Börse Group Receives Unconditional Clearance[^,]*,,https:\/\/deutsche-boerse\.goeslive\.today\/dbg-en\/media\/news-stories\/press-releases\/[^,]+,yes$/);
  assert.match(lines[11], /^Instrument search: SAP,,SAP SE O\.N\. \(DE0007164600\),Share · Xetra · EUR,https:\/\/deutsche-boerse\.goeslive\.today\/dbg-en\/product-search\?q=DE0007164600,yes$/);
});

test('toHtml: a self-contained page without scripts, escaped text, http(s) links only, the totals and the 304s', () => {
  const d = digest();
  d.sections[0].rows[0] = { ...d.sections[0].rows[0], title: '<script>alert(1)</script> & "x"', href: 'javascript:alert(1)' };
  const html = toHtml(d);
  assert.match(html, /^<!doctype html>\n<html lang="en">/);
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;x&quot;/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /<link\b|src="http|@import|url\(/, 'nothing loaded from elsewhere');
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">/);
  assert.match(html, /<h2>Notifications of major holdings<\/h2>\s*<p class="note">5 of 285, newest first/);
  assert.match(html, /<h2>Instrument search: SAP<\/h2>\s*<p class="note">5 of about 15,866/);
  assert.match(html, /304 \(from the cache\)/);
  assert.match(html, /2 Dec 2026, 07:40 CET/);
  assert.match(html, /<a href="https:\/\/deutsche-boerse\.goeslive\.today\/dbg-en\/media\/news-stories\/press-releases\/[^"]+">Deutsche Börse Group Receives/);
  assert.match(html, /on the showcase/);
});

test('parseArgs: defaults, flags, and refusals with a reason', () => {
  assert.deepEqual(parseArgs([]), {
    lang: 'en', ir: 'dbg-voting-rights', q: 'SAP', limit: 5, out: 'out', cache: '.digest-cache.json', base: 'https://deutsche-boerse.goeslive.today', help: false,
  });
  assert.deepEqual(parseArgs(['--lang', 'de', '--ir', 'dbg-ad-hoc', '--q', 'Siemens', '--limit', '3', '--out', '/tmp/d', '--no-cache']).cache, null);
  assert.equal(parseArgs(['--lang', 'de']).lang, 'de');
  assert.equal(parseArgs(['--help']).help, true);
  assert.throws(() => parseArgs(['--lang', 'fr']), /--lang must be de or en/);
  assert.throws(() => parseArgs(['--ir', 'x']), /--ir must be dbg-ad-hoc, dbg-voting-rights or dbg-regulatory/);
  assert.throws(() => parseArgs(['--limit', '50']), /--limit must be 1 to 20/);
  assert.throws(() => parseArgs(['--q', '']), /--q must be 1 to 80 characters/);
  assert.throws(() => parseArgs(['--base', 'http://example.com']), /--base must be https:\/\/ or http:\/\/127\.0\.0\.1/);
  assert.equal(parseArgs(['--base', 'http://127.0.0.1:4100']).base, 'http://127.0.0.1:4100', 'a local server, for the tests');
  assert.throws(() => parseArgs(['--what']), /unknown option --what/);
});

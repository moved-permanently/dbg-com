/* order 100: the onboarding kit for new feeds: a declarative mapping turns a sample into our records */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  parseCsv, parseXml, getPath, convert, mapRecords, validate, importPreview, dryRun,
} from '../tools/feeds/adapter.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/feeds/${name}`, import.meta.url), 'utf8');
const mapping = (name) => JSON.parse(readFileSync(new URL(`../tools/feeds/mappings/${name}`, import.meta.url), 'utf8'));

test('parseCsv: a delimiter, quotes, "" inside quotes and line breaks in quoted cells', () => {
  assert.deepEqual(parseCsv('a;b;c\n1;"x;y";"say ""hi"""\n2;"two\nlines";\n', ';'), [
    { a: '1', b: 'x;y', c: 'say "hi"' },
    { a: '2', b: 'two\nlines', c: '' },
  ]);
  assert.deepEqual(parseCsv('﻿a,b\r\n1,2\r\n'), [{ a: '1', b: '2' }], 'a BOM and CRLF');
});

test('parseXml: elements, attributes as @name, text, CDATA, entities, repeated elements as lists', () => {
  const doc = parseXml('<?xml version="1.0"?><!-- c --><r a="1 &amp; 2"><i n="x">one</i><i><![CDATA[<b>two</b>]]></i><e/></r>');
  assert.deepEqual(doc, { r: { '@a': '1 & 2', i: [{ '@n': 'x', '#text': 'one' }, '<b>two</b>'], e: '' } });
  assert.throws(() => parseXml('<a><b></a>'), /XML/);
});

test('getPath and convert: dot paths with @attributes, fallbacks; text, paragraphs, numbers, dates, days, ISINs, maps', () => {
  const rec = { a: { b: [{ c: 'x' }, { c: 'y' }] }, t: { '@type': 'html', '#text': 'T' }, l: { '@href': 'h' } };
  assert.equal(getPath(rec, 'a.b.1.c'), 'y');
  assert.equal(getPath(rec, 'a.b.c'), 'x', 'the first of a list');
  assert.equal(getPath(rec, 'l.@href'), 'h');
  assert.equal(getPath(rec, ['nope', 't']), rec.t);
  assert.equal(convert(rec.t, {}).value, 'T', 'an element with attributes gives its text');
  assert.deepEqual(convert('<p>One &amp; two.</p><p>Three</p>', { type: 'paragraphs' }).value, ['One & two.', 'Three']);
  assert.deepEqual(convert('One.\n\nTwo.', { type: 'paragraphs' }).value, ['One.', 'Two.']);
  assert.equal(convert('24.000,50', { type: 'number', decimal: ',' }).value, 24000.5);
  assert.equal(convert('1,234.5', { type: 'number' }).value, 1234.5);
  assert.match(convert('abc', { type: 'number' }).error, /not a number/);
  assert.equal(convert('Mon, 30 Nov 2026 16:45:00 +0100', { type: 'date' }).value, '2026-11-30T15:45:00.000Z');
  assert.equal(convert('2026-12-01T08:30:00+01:00', { type: 'date' }).value, '2026-12-01T07:30:00.000Z');
  assert.equal(convert('01.12.2026 09:30', { type: 'date' }).value, '2026-12-01T08:30:00.000Z', 'German time, Frankfurt');
  assert.equal(convert('18.06.2027', { type: 'day' }).value, '2027-06-18');
  assert.equal(convert('2027-03-19', { type: 'day' }).value, '2027-03-19');
  assert.match(convert('31.13.2027', { type: 'day' }).error, /not a date/);
  assert.equal(convert('open end', { type: 'day', nulls: ['open end'] }).value, null);
  assert.equal(convert(' qzfeeda00011 ', { type: 'isin' }).value, 'QZFEEDA00011');
  assert.equal(convert('AdHoc', { type: 'map', map: { AdHoc: 'ad-hoc' } }).value, 'ad-hoc');
  assert.match(convert('Other', { type: 'map', map: { AdHoc: 'ad-hoc' } }).error, /no mapping/);
  assert.equal(convert(undefined, { type: 'map', map: {}, default: 'press' }).value, 'press');
});

test('CSV: an issuer\'s German instrument list becomes our instrument rows', () => {
  const { records, issues } = mapRecords(mapping('issuer-instruments-csv.json'), fixture('issuer-instruments.csv'));
  assert.deepEqual(issues, []);
  assert.equal(records.length, 3);
  assert.deepEqual(records[0], {
    isin: 'QZFEEDA00011', wkn: 'QZFEA1', name: 'Turbo Long DAX 24.000', type: 'Knock-out', issuer: 'Mainufer Bank', underlying: 'DAX', currency: 'EUR', maturity: '2027-06-18', strike: 24000, venue: 'Frankfurt',
  });
  assert.equal(records[2].maturity, undefined, 'empty cells stay out');
});

test('JSON: newsroom announcements become our news items (EQS shape)', () => {
  const { records, issues } = mapRecords(mapping('newsroom-json.json'), fixture('newsroom.json'));
  assert.deepEqual(issues, []);
  assert.deepEqual(records[0], {
    type: 'ad-hoc', headline: 'Mainufer Solar AG raises its 2026 guidance', date: '2026-12-01T07:30:00.000Z', issuer: 'Mainufer Solar AG', isin: 'DE000A0D6554', wkn: 'A0D655', paragraphs: ['Mainufer Solar AG raises its revenue guidance for 2026.', 'The board expects EBIT of EUR 42 million.'],
  });
  assert.deepEqual(records[1].paragraphs, ['Taunus Capital opens its new office.', 'The team starts with 25 people.']);
});

test('XML: exchange reference data with attributes and CDATA', () => {
  const { records, issues } = mapRecords(mapping('exchange-instruments-xml.json'), fixture('exchange-instruments.xml'));
  assert.deepEqual(issues, []);
  assert.deepEqual(records.map((r) => [r.isin, r.name, r.maturity, r.strike, r.segment]), [
    ['QZFEEDX00013', 'Faktor-Zertifikat DAX 5x Long', undefined, undefined, 'Zertifikate & Hebelprodukte'],
    ['QZFEEDX00021', 'Optionsschein Call Allianz 300', '2027-03-19', 300, 'Zertifikate & Hebelprodukte'],
  ]);
});

test('RSS 2.0 and Atom 1.0: one mapping for both', () => {
  const m = mapping('newsroom-feed.json');
  const rss = mapRecords(m, fixture('newsroom.rss'));
  assert.deepEqual(rss.issues, []);
  assert.deepEqual(rss.records.map((r) => [r.type, r.headline, r.date]), [
    ['press', 'Bornheim Invest completes its share buyback', '2026-11-30T15:45:00.000Z'],
    ['ad-hoc', 'Gallus Securities: ad-hoc notice on a merger', '2026-12-01T06:05:00.000Z'],
  ]);
  assert.deepEqual(rss.records[0].paragraphs, ['Bornheim Invest has completed the buyback announced in June.', '2.1 million shares were bought back.']);
  const atom = mapRecords(m, fixture('newsroom.atom'));
  assert.deepEqual(atom.issues, []);
  assert.deepEqual([atom.records[0].type, atom.records[0].issuer, atom.records[0].date, atom.records[0].paragraphs], ['press', 'Bornheim Invest', '2026-11-30T15:45:00.000Z', ['Bornheim Invest has completed the buyback announced in June.']]);
});

test('validate: missing required fields, bad dates and numbers, bad ISINs, duplicates; by record', () => {
  const m = mapping('issuer-instruments-csv.json');
  const mapped = mapRecords(m, fixture('issuer-instruments-faulty.csv'));
  const report = validate(m, mapped);
  assert.equal(report.records, 5);
  assert.equal(report.valid, 1);
  assert.deepEqual(report.issues.map((i) => [i.record, i.field, i.kind]), [
    [2, 'name', 'missing'],
    [3, 'maturity', 'bad-date'],
    [4, 'isin', 'duplicate'],
    [5, 'strike', 'bad-number'],
    [5, 'isin', 'bad-isin'],
  ]);
  assert.deepEqual(report.byKind, {
    missing: 1, 'bad-date': 1, duplicate: 1, 'bad-number': 1, 'bad-isin': 1,
  });
  const news = validate(mapping('newsroom-feed.json'), mapRecords(mapping('newsroom-feed.json'), fixture('newsroom.rss').replace('<pubDate>Tue, 01 Dec 2026 07:05:00 +0100</pubDate>', '')));
  assert.deepEqual(news.issues.map((i) => [i.record, i.field, i.kind]), [[2, 'date', 'missing']]);
});

test('importPreview: the file the instrument import would get, accepted by its own parser; the pages the news import would create', () => {
  const inst = mapRecords(mapping('issuer-instruments-csv.json'), fixture('issuer-instruments.csv'));
  const p = importPreview('instruments', inst.records);
  assert.equal(p.accepted, true);
  assert.equal(p.files, 1);
  assert.match(p.body.split('\n')[0], /^isin,name,type,venue,wkn/);
  assert.equal(p.rows, 3);
  const news = mapRecords(mapping('newsroom-json.json'), fixture('newsroom.json'));
  const n = importPreview('news', news.records);
  assert.equal(n.accepted, true);
  assert.deepEqual(n.pages.map((x) => x.path), [
    '/dbg-de/feeds/eqs/20261201-073000-mainufer-solar-ag-raises-its-2026-guidance',
    '/dbg-de/feeds/eqs/20261130-140000-taunus-capital-opens-an-office-in-frankfurt',
    '/dbg-de/feeds/eqs/20261129-101500-westhafen-invest-names-a-new-cfo',
  ]);
  const bad = importPreview('instruments', [{ isin: 'QZFEEDA00012', name: 'x', type: 't', venue: 'v' }]);
  assert.equal(bad.accepted, false);
  assert.match(bad.error, /check digit/);
});

test('dryRun: records, report and what the import would change, from a lookup; nothing is written', async () => {
  const lookups = [];
  const lookup = async (kind, key) => {
    lookups.push([kind, key]);
    return key === 'QZFEEDA00011' ? { isin: key, name: 'Turbo Long DAX 24.000', strike: 23000, maturity: '2027-06-18' } : null;
  };
  const out = await dryRun(mapping('issuer-instruments-csv.json'), fixture('issuer-instruments.csv'), { lookup, first: 2 });
  assert.equal(out.first.length, 2);
  assert.equal(out.report.valid, 3);
  assert.deepEqual(out.changes.map((c) => [c.key, c.change]), [['QZFEEDA00011', 'update'], ['QZFEEDA00029', 'new'], ['QZFEEDA00037', 'new']]);
  assert.deepEqual(out.changes[0].fields, [{ field: 'strike', from: 23000, to: 24000 }], 'only the fields that differ (of those the live answer has)');
  assert.deepEqual(lookups.map(([k]) => k), ['instrument', 'instrument', 'instrument']);
});

test('the CLI: node tools/feeds/try.mjs <mapping> <file> --offline prints records, report and import preview; exit 1 on issues', async () => {
  const run = promisify(execFile);
  const ok = await run('node', ['tools/feeds/try.mjs', 'tools/feeds/mappings/newsroom-feed.json', 'test/fixtures/feeds/newsroom.rss', '--offline']);
  assert.match(ok.stdout, /2 records, 2 valid/);
  assert.match(ok.stdout, /First 2 records/);
  assert.match(ok.stdout, /\/dbg-de\/feeds\/eqs\/20261130-154500-bornheim-invest-completes-its-share-buyback/);
  assert.match(ok.stdout, /Nothing was written/);
  const bad = await run('node', ['tools/feeds/try.mjs', 'tools/feeds/mappings/issuer-instruments-csv.json', 'test/fixtures/feeds/issuer-instruments-faulty.csv', '--offline'])
    .then(() => null, (e) => e);
  assert.equal(bad.code, 1);
  assert.match(bad.stdout, /record 3, maturity: bad-date/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DROP_LIMITS, dropSizeAnswer, partCheck, partsCheck, dropKey, isDropKey, retention, wholeReadRefusal,
} from '../tools/workers/dbg-edge/src/import/drop-store.js';

// order 202: dropped files are stored in R2 (bucket dbg-import-drops, EU jurisdiction) and read from
// there. One request carries at most the zone's request-body limit (100 MB on Cloudflare's Free
// plan); a larger file goes part-wise (R2 multipart: every part but the last at least 5 MiB, all
// but the last of one size). A drop whose import finished ok is deleted; any other is kept for a
// retry until the bucket's lifecycle rule removes it after 7 days.
const MiB = 1024 * 1024;

test('DROP_LIMITS: 100 MB a request, parts of at least 5 MiB, 10,000 parts, Excel and PDF read whole up to 10 MB, 7 days kept', () => {
  assert.equal(DROP_LIMITS.request, 100_000_000);
  assert.equal(DROP_LIMITS.partMin, 5 * MiB);
  assert.equal(DROP_LIMITS.parts, 10000);
  assert.equal(DROP_LIMITS.whole, 10 * MiB);
  assert.equal(DROP_LIMITS.keptDays, 7);
});

test('dropSizeAnswer: a size within the limit passes; none, nothing or too much is answered', () => {
  assert.equal(dropSizeAnswer('1'), null);
  assert.equal(dropSizeAnswer(String(DROP_LIMITS.request)), null);
  const none = dropSizeAnswer(null);
  assert.equal(none.status, 411);
  assert.equal(none.body.error, 'length-required');
  assert.match(none.body.message, /content-length/);
  assert.equal(dropSizeAnswer('').status, 411);
  assert.equal(dropSizeAnswer('12abc').status, 400);
  const empty = dropSizeAnswer('0');
  assert.deepEqual([empty.status, empty.body.error], [400, 'empty']);
});

test('dropSizeAnswer: over 100 MB is 413, naming the part-wise route with its rules', () => {
  const big = dropSizeAnswer(String(DROP_LIMITS.request + 1));
  assert.equal(big.status, 413);
  assert.equal(big.body.error, 'too-large');
  assert.match(big.body.message, /at most 100 MB \(100,000,000 bytes\) in one request/);
  assert.match(big.body.message, /in parts: POST \/api\/import\/drop\/start/);
  assert.deepEqual(big.body.limit, DROP_LIMITS.request);
  assert.deepEqual(big.body.size, DROP_LIMITS.request + 1);
  assert.deepEqual(big.body.parts, {
    start: 'POST /api/import/drop/start',
    part: 'PUT /api/import/drop/part?key=<key>&upload=<uploadId>&part=<n>',
    complete: 'POST /api/import/drop/complete?key=<key>&upload=<uploadId>',
    abort: 'POST /api/import/drop/abort?key=<key>&upload=<uploadId>',
    partMin: 5 * MiB,
    partMax: 100_000_000,
    parts: 10000,
  });
});

test('partCheck: part numbers 1 to 10,000, a part within one request', () => {
  assert.equal(partCheck('1', String(5 * MiB)), null);
  assert.equal(partCheck('10000', '1'), null, 'a small part may be the last; the sizes are checked at complete');
  for (const n of ['0', '10001', '1.5', 'x', '', null]) {
    const a = partCheck(n, '10');
    assert.equal(a.status, 400, `part ${n}`);
    assert.equal(a.body.error, 'bad-part');
    assert.match(a.body.message, /part number from 1 to 10,000/);
  }
  const big = partCheck('2', String(DROP_LIMITS.request + 1));
  assert.equal(big.status, 413);
  assert.match(big.body.message, /a part is at most 100 MB \(100,000,000 bytes\)/);
  assert.equal(partCheck('2', null).status, 411);
  assert.equal(partCheck('2', '0').status, 400);
});

test('partsCheck: parts 1 to n, every part but the last of one size of at least 5 MiB, the last not larger', () => {
  const ok = partsCheck([
    { part: 2, size: 6 * MiB, etag: 'b' }, { part: 1, size: 6 * MiB, etag: 'a' }, { part: 3, size: 100, etag: 'c' },
  ]);
  assert.deepEqual(ok, {
    parts: [{ part: 1, size: 6 * MiB, etag: 'a' }, { part: 2, size: 6 * MiB, etag: 'b' }, { part: 3, size: 100, etag: 'c' }],
    count: 3,
    size: 12 * MiB + 100,
  });
  assert.equal(partsCheck([{ part: 1, size: 10, etag: 'a' }]).size, 10, 'one part may be small');
  const refused = (parts, re) => assert.throws(() => partsCheck(parts), (e) => e.status === 400 && e.code === 'bad-parts' && re.test(e.message));
  refused([], /no part was sent/);
  refused([{ part: 1, size: 6 * MiB, etag: 'a' }, { part: 3, size: 10, etag: 'c' }], /part 2 is missing \(parts 1 to 3 were sent\)/);
  refused([{ part: 1, size: 1000, etag: 'a' }, { part: 2, size: 10, etag: 'b' }], /part 1 has 1,000 bytes; every part but the last needs at least 5 MiB \(5,242,880 bytes\)/);
  refused([{ part: 1, size: 6 * MiB, etag: 'a' }, { part: 2, size: 7 * MiB, etag: 'b' }, { part: 3, size: 10, etag: 'c' }], /part 2 has 7,340,032 bytes, part 1 has 6,291,456: every part but the last has the same size/);
  refused([{ part: 1, size: 6 * MiB, etag: 'a' }, { part: 2, size: 7 * MiB, etag: 'b' }], /the last part \(7,340,032 bytes\) is larger than the others \(6,291,456\)/);
});

test('dropKey: drops/<day>/<time>-<plan>-<id>/<file name>, the name kept to safe characters', () => {
  const at = new Date('2026-12-04T09:15:12.345Z');
  assert.equal(dropKey({
    number: 9901, name: '091512_9901_testdaten.zip', at, id: 'ab12cd',
  }), 'drops/2026-12-04/091512-9901-ab12cd/091512_9901_testdaten.zip');
  assert.equal(dropKey({
    number: 367, name: '072122_367_Testdaten Liste (Kopie)ä.csv', at, id: 'zz00zz',
  }), 'drops/2026-12-04/091512-367-zz00zz/072122_367_Testdaten_Liste__Kopie__.csv');
  const random = dropKey({ number: 1, name: '000000_1_a.csv', at });
  assert.match(random, /^drops\/2026-12-04\/091512-1-[a-z0-9]{6}\/000000_1_a\.csv$/);
  assert.notEqual(random, dropKey({ number: 1, name: '000000_1_a.csv', at }), 'two drops of one name in a second get two keys');
});

test('isDropKey: only keys dropKey makes (the routes take no other)', () => {
  assert.equal(isDropKey('drops/2026-12-04/091512-9901-ab12cd/091512_9901_testdaten.zip'), true);
  for (const k of ['', 'drops/../x', 'other/2026-12-04/091512-9901-ab12cd/a.zip', 'drops/2026-12-04/091512-9901-ab12cd/a/b.zip', 'drops/2026-12-04/091512-9901-AB12CD/a.zip', null]) {
    assert.equal(isDropKey(k), false, String(k));
  }
});

test('retention: deleted when the import finished ok; otherwise kept 7 days for a retry', () => {
  const at = '2026-12-04T09:15:12.000Z';
  assert.deepEqual(retention({ ok: true, at }), { keep: false, state: 'deleted', keptUntil: null });
  assert.deepEqual(retention({ ok: false, at }), { keep: true, state: 'kept', keptUntil: '2026-12-11T09:15:12.000Z' });
  assert.deepEqual(retention({ ok: undefined, at }), { keep: true, state: 'kept', keptUntil: '2026-12-11T09:15:12.000Z' }, 'a run that did not answer ok is kept');
  assert.equal(retention({ ok: false, at, days: 1 }).keptUntil, '2026-12-05T09:15:12.000Z');
});

test('wholeReadRefusal: Excel and PDF are read whole, so at most 10 MB; CSV and ZIP are read in parts', () => {
  assert.notEqual(wholeReadRefusal('xls', 50 * MiB), null);
  assert.match(wholeReadRefusal('xls', 10 * MiB + 1), /the connector xls reads a file whole: at most 10 MB \(10,485,760 bytes\), this one has 10,485,761/);
  assert.equal(wholeReadRefusal('xls', 10 * MiB), null);
  assert.equal(wholeReadRefusal('pdf-as-is', 10 * MiB + 1) !== null, true);
  assert.equal(wholeReadRefusal('csv', 90 * MiB), null);
  assert.equal(wholeReadRefusal('zip-csv', 900 * MiB), null);
});

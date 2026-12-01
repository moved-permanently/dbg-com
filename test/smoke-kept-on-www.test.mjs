import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keptOnWww, showcasePath } from '../tools/smoke/checks.mjs';
import { KEPT_ON_WWW, keptPaths } from '../tools/smoke/kept-on-www.mjs';

// order 76: nav and footer links to www pages the showcase keeps on www on purpose are OK

test('keptOnWww: the www links not on the showcase, split into kept on www on purpose and unknown', () => {
  const kept = new Set(['/ex-en/imprint', '/dbg-de/media/reg']);
  assert.deepEqual(keptOnWww(['/ex-en/imprint', '/ex-en/new-page', '/dbg-de/media/reg'], kept), {
    kept: ['/ex-en/imprint', '/dbg-de/media/reg'],
    unknown: ['/ex-en/new-page'],
  });
  assert.deepEqual(keptOnWww([], kept), { kept: [], unknown: [] });
  assert.deepEqual(keptOnWww(['/ex-en/imprint'], new Set()), { kept: [], unknown: ['/ex-en/imprint'] });
});

test('KEPT_ON_WWW: grouped by brand, every group has a reason, every path in showcase form and listed once', () => {
  assert.deepEqual(Object.keys(KEPT_ON_WWW).sort(), ['eurex', 'group']);
  const all = [];
  Object.entries(KEPT_ON_WWW).forEach(([brand, groups]) => groups.forEach(({ reason, paths }) => {
    assert.ok(reason && reason.length > 10, `${brand}: a reason`);
    assert.ok(paths.length, `${brand} "${reason}": paths`);
    paths.forEach((p) => {
      assert.equal(showcasePath(p), p, `${p} in showcase form`);
      assert.match(p, brand === 'group' ? /^\/dbg-(de|en)\// : /^\/ex-en(\/|$)/, `${p} belongs to ${brand}`);
    });
    all.push(...paths);
  }));
  assert.equal(new Set(all).size, all.length, 'no path twice');
  assert.equal(keptPaths().size, all.length);
  assert.ok(keptPaths().has('/dbg-en/media/reg') && keptPaths().has('/ex-en/privacy-notice'));
});

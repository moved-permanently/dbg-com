/* order 158: the site search block asks /api/search for one shown page at a time (20, not 50), the next when the visitor asks for more; the same order, the same total and the same reach (up to result 550: at offset 500, the API's last, it asks for 50) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiPageSize, nextApiPage, API_MAX_OFFSET } from '../blocks/site-search/search.js';

test('apiPageSize: one shown page (20 to 50); at the last offset the most the API answers', () => {
  assert.equal(apiPageSize(20, 0), 20);
  assert.equal(apiPageSize(10, 0), 20, 'an authored step under 20 still asks for 20');
  assert.equal(apiPageSize(30, 60), 30);
  assert.equal(apiPageSize(80, 0), 50, 'never more than the API answers');
  assert.equal(apiPageSize(20, API_MAX_OFFSET), 50);
  assert.equal(API_MAX_OFFSET, 500);
});

test('nextApiPage: the next request when the shown page needs more than is loaded; null when nothing more is needed or reachable', () => {
  assert.deepEqual(nextApiPage({
    loaded: 20, total: 47, shown: 20, step: 20,
  }), { offset: 20, limit: 20 });
  assert.equal(nextApiPage({
    loaded: 40, total: 47, shown: 20, step: 20,
  }), null, 'enough loaded for the next page');
  assert.equal(nextApiPage({
    loaded: 47, total: 47, shown: 40, step: 20,
  }), null, 'all loaded');
  assert.equal(nextApiPage({
    loaded: 550, total: 694, shown: 540, step: 20,
  }), null, 'past the last offset');
});

/** the block until order 158: 50 at once, the next 50 once all loaded are shown */
const before = ({ loaded, total, shown }) => (shown >= loaded && loaded < total ? { offset: loaded, limit: 50 } : null);

/** a visitor clicking "more" until the button goes: what is shown, and the requests */
function visit(total, step, plan) {
  const all = Array.from({ length: total }, (_, i) => i);
  const answer = (offset, limit) => (offset <= API_MAX_OFFSET ? all.slice(offset, offset + Math.min(limit, 50)) : []);
  const first = plan === before ? 50 : apiPageSize(step, 0);
  const items = answer(0, first);
  const requests = [[0, first]];
  let shown = Math.min(step, items.length);
  for (let guard = 0; guard < 100 && shown < total; guard += 1) {
    for (let next = plan({
      loaded: items.length, total, shown, step,
    }); next; next = plan({
      loaded: items.length, total, shown, step,
    })) {
      requests.push([next.offset, next.limit]);
      const got = answer(next.offset, next.limit);
      if (!got.length) break;
      items.push(...got);
    }
    const add = Math.min(step, items.length - shown);
    if (add <= 0) break;
    shown += add;
  }
  return { shown: items.slice(0, shown), requests };
}

test('paging by 20 reaches what paging by 50 reached, in the same order: 47, 158 and 694 results', () => {
  [47, 158, 694].forEach((total) => {
    const by20 = visit(total, 20, nextApiPage);
    const by50 = visit(total, 20, before);
    assert.deepEqual(by20.shown, by50.shown, `${total}: the same results in the same order`);
    assert.equal(by20.shown.length, Math.min(total, API_MAX_OFFSET + 50), `${total}: reach`);
    assert.ok(by20.requests.every(([, limit]) => limit === 20 || limit === 50));
  });
  assert.deepEqual(visit(47, 20, nextApiPage).requests, [[0, 20], [20, 20], [40, 20]]);
  assert.deepEqual(visit(47, 20, before).requests, [[0, 50]]);
});

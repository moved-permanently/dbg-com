import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudiences, VISIT_KEY } from '../scripts/audiences.js';

const memory = (init = {}) => {
  const data = { ...init };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
};

test('audiences: first visit vs returning visitor from a visit mark that the first check sets', async () => {
  const storage = memory();
  const a = createAudiences({ storage, width: () => 1280 });
  assert.equal(await a.erstbesuch(), true);
  assert.equal(await a.wiederkehrend(), false, 'the same page view stays a first visit');
  assert.ok(storage.data[VISIT_KEY], 'the visit is marked');
  const next = createAudiences({ storage, width: () => 1280 });
  assert.equal(await next.wiederkehrend(), true, 'the next page view is a returning visit');
  assert.equal(await next.erstbesuch(), false);
});

test('audiences: phone below the 769 px breakpoint, desktop from it', async () => {
  const phone = createAudiences({ storage: memory(), width: () => 390 });
  assert.equal(await phone.smartphone(), true);
  assert.equal(await phone.desktop(), false);
  const desk = createAudiences({ storage: memory(), width: () => 769 });
  assert.equal(await desk.smartphone(), false);
  assert.equal(await desk.desktop(), true);
});

test('audiences: no storage (private mode) counts as a first visit', async () => {
  const deny = () => { throw new Error('denied'); };
  const broken = { getItem: deny, setItem: deny };
  const a = createAudiences({ storage: broken, width: () => 1280 });
  assert.equal(await a.erstbesuch(), true);
  assert.equal(await a.wiederkehrend(), false);
});

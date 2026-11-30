import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deferFrame, pageSettled } from '../scripts/deferred-frame.js';

const tick = () => new Promise((r) => { setTimeout(r, 0); });

/** a fake observer: near(el) / far(el) report intersection changes */
function fakeObserve() {
  const watched = new Map();
  const observe = (el, margin, onNear) => {
    watched.set(el, { margin, onNear });
    return () => watched.delete(el);
  };
  return {
    observe,
    watched,
    near: (el) => watched.get(el)?.onNear(),
  };
}

const frame = () => {
  const classes = new Set();
  return {
    src: '',
    dataset: {},
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c), has: (c) => classes.has(c),
    },
  };
};
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

test('the frame stays empty, marked pending, until the page has settled', async () => {
  const iframe = frame();
  const settled = deferred();
  const obs = fakeObserve();
  deferFrame(iframe, 'https://charts3.equitystory.com/teaser/x/', { settled: settled.promise, observe: obs.observe });
  assert.equal(iframe.src, '');
  assert.ok(iframe.classList.has('frame-pending'));
  assert.equal(iframe.dataset.src, 'https://charts3.equitystory.com/teaser/x/');
  assert.equal(obs.watched.size, 0, 'not observed before the page settled');
  settled.resolve();
  await tick();
  assert.equal(obs.watched.size, 1);
  assert.equal(iframe.src, '', 'settled but not near: still empty');
});

test('it loads once it comes near the viewport, then stops watching', async () => {
  const iframe = frame();
  const obs = fakeObserve();
  deferFrame(iframe, 'https://example.com/w', { settled: Promise.resolve(), observe: obs.observe, margin: '400px' });
  await tick();
  assert.equal(obs.watched.get(iframe).margin, '400px');
  obs.near(iframe);
  assert.equal(iframe.src, 'https://example.com/w');
  assert.ok(!iframe.classList.has('frame-pending'));
  assert.equal(obs.watched.size, 0);
});

test('the returned cancel stops a frame that has not loaded yet', async () => {
  const iframe = frame();
  const obs = fakeObserve();
  const cancel = deferFrame(iframe, 'https://example.com/w', { settled: Promise.resolve(), observe: obs.observe });
  cancel();
  await tick();
  assert.equal(obs.watched.size, 0);
  assert.equal(iframe.src, '');
});

/* pageSettled: load event and an LCP entry, with fakes for window, document and the observer */
function fakePage({ complete = false, lcpSupported = true } = {}) {
  const listeners = {};
  const timers = [];
  let lcpCallback;
  const win = {
    addEventListener: (type, cb) => { listeners[type] = cb; },
    setTimeout: (cb, ms) => { timers.push({ cb, ms }); return timers.length; },
    PerformanceObserver: Object.assign(function PO(cb) {
      lcpCallback = cb;
      this.observe = (opts) => { this.opts = opts; };
      this.disconnect = () => { lcpCallback = null; };
    }, { supportedEntryTypes: lcpSupported ? ['largest-contentful-paint'] : [] }),
  };
  const doc = { readyState: complete ? 'complete' : 'loading' };
  return {
    win,
    doc,
    timers,
    load: () => listeners.load?.(),
    lcp: () => lcpCallback?.({ getEntries: () => [{ startTime: 1234 }] }),
  };
}

const state = (promise) => {
  let done = false;
  promise.then(() => { done = true; });
  return () => done;
};

test('pageSettled waits for the load event and the LCP entry', async () => {
  const page = fakePage();
  const done = state(pageSettled({ win: page.win, doc: page.doc }));
  page.lcp();
  await tick();
  assert.equal(done(), false, 'LCP alone is not enough');
  page.load();
  await tick();
  assert.equal(done(), true);
});

test('pageSettled: LCP after load also settles; without LCP support the load event does', async () => {
  const page = fakePage();
  const done = state(pageSettled({ win: page.win, doc: page.doc }));
  page.load();
  await tick();
  assert.equal(done(), false);
  page.lcp();
  await tick();
  assert.equal(done(), true);

  const safari = fakePage({ lcpSupported: false, complete: true });
  const done2 = state(pageSettled({ win: safari.win, doc: safari.doc }));
  await tick();
  assert.equal(done2(), true);
});

test('pageSettled gives up waiting for LCP a while after load, never before load', async () => {
  const page = fakePage();
  const done = state(pageSettled({ win: page.win, doc: page.doc, maxWait: 3000 }));
  assert.equal(page.timers.length, 0, 'no timer before load');
  page.load();
  await tick();
  assert.equal(page.timers.length, 1);
  assert.equal(page.timers[0].ms, 3000);
  page.timers[0].cb();
  await tick();
  assert.equal(done(), true);
});

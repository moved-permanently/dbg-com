/**
 * Third-party frames (EQS market-data teasers on the homepage) without a cost to first paint:
 * a frame gets its src only after the page has loaded and painted its LCP, and only once it comes
 * near the viewport. Until then the empty iframe holds its final size (set by the block's CSS), so
 * nothing shifts; it carries .frame-pending for a placeholder background, then .frame-loading
 * (hidden) until a second after its own page has loaded.
 * Unit tests: test/deferred-frame.test.mjs.
 */

/**
 * Resolves after the load event and the first LCP entry; if the browser reports no LCP
 * (Safari, Firefox) at the load event, and at the latest maxWait ms after load.
 */
export function pageSettled({ win = window, doc = document, maxWait = 3000 } = {}) {
  const loaded = doc.readyState === 'complete'
    ? Promise.resolve()
    : new Promise((resolve) => { win.addEventListener('load', resolve, { once: true }); });
  const PO = win.PerformanceObserver;
  if (!PO || !(PO.supportedEntryTypes || []).includes('largest-contentful-paint')) return loaded;
  const painted = new Promise((resolve) => {
    const po = new PO((list) => {
      if (list.getEntries().length) {
        po.disconnect();
        resolve();
      }
    });
    po.observe({ type: 'largest-contentful-paint', buffered: true });
  });
  return loaded.then(() => Promise.race([
    painted,
    new Promise((resolve) => { win.setTimeout(resolve, maxWait); }),
  ]));
}

let settledOnce;
const settledPage = () => {
  settledOnce ||= pageSettled();
  return settledOnce;
};

/** IntersectionObserver for one element; calls onNear once it is within margin. Returns stop(). */
function observeNear(el, margin, onNear) {
  if (!('IntersectionObserver' in window)) {
    onNear();
    return () => {};
  }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) onNear();
  }, { rootMargin: `${margin} 0px` });
  io.observe(el);
  return () => io.disconnect();
}

/**
 * Keeps the frame .frame-loading (hidden by the block's CSS) until revealDelay ms after its load
 * event, at the latest maxHidden ms after its src was set: a frame page that lays itself out late
 * (the xms share chart grows from 16 to 1276 px after its scripts ran) then shifts nothing the
 * visitor sees (CLS 0.25 on /dbg-de/investor-relations/aktie-und-anleihen).
 */
function hideWhileLoading(iframe, { timers, revealDelay, maxHidden }) {
  iframe.classList.add('frame-loading');
  let fallback;
  const reveal = () => {
    timers.clearTimeout(fallback);
    iframe.classList.remove('frame-loading');
  };
  fallback = timers.setTimeout(reveal, maxHidden);
  iframe.addEventListener('load', () => timers.setTimeout(reveal, revealDelay), { once: true });
}

const windowTimers = {
  setTimeout: (cb, ms) => setTimeout(cb, ms),
  clearTimeout: (id) => clearTimeout(id),
};

/**
 * Gives the iframe its src once the page has settled and the frame is near the viewport, and
 * hides it while its page loads. Returns cancel().
 */
export function deferFrame(iframe, src, {
  settled = settledPage(), observe = observeNear, margin = '300px',
  timers = windowTimers, revealDelay = 1000, maxHidden = 6000,
} = {}) {
  let stop = () => {};
  let cancelled = false;
  iframe.classList.add('frame-pending');
  iframe.dataset.src = src;
  settled.then(() => {
    if (cancelled) return;
    stop = observe(iframe, margin, () => {
      stop();
      hideWhileLoading(iframe, { timers, revealDelay, maxHidden });
      iframe.src = src;
      iframe.classList.remove('frame-pending');
    });
  });
  return () => {
    cancelled = true;
    stop();
  };
}

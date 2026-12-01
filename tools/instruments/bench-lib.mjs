/** Helpers of bench-search.mjs (order 31). Unit tests: test/instruments-bench.test.mjs. */

/** "count;dur=812.4, items;dur=40" -> { count: 812.4, items: 40 }; a part without dur is null */
export function serverTiming(header) {
  return Object.fromEntries(String(header || '').split(',').map((part) => {
    const [name, ...params] = part.trim().split(';');
    const dur = params.map((p) => p.trim()).find((p) => p.startsWith('dur='));
    return [name.trim(), dur ? Number(dur.slice(4)) : null];
  }).filter(([name]) => name));
}

/** the p-th percentile (0..100) of a list of numbers, nearest rank; null for none */
export function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

/**
 * The searches a debounced field sends while `word` is typed, key by key, with `gaps` ms between
 * keys: [{ q, at }] (at: ms after the first key). A key starts a timer of debounceMs; a key
 * before it fires cancels it. Prefixes shorter than minChars and repeats are not sent.
 */
export function typedSends(word, gaps, { debounceMs = 400, minChars = 1 } = {}) {
  const sends = [];
  let at = 0;
  for (let i = 0; i < word.length; i += 1) {
    if (i > 0) at += gaps[i - 1];
    const next = i < word.length - 1 ? gaps[i] : Infinity;
    const q = word.slice(0, i + 1).trim();
    const last = sends.at(-1)?.q;
    if (next > debounceMs && q.length >= minChars && q !== last) sends.push({ q, at: at + debounceMs });
  }
  return sends;
}

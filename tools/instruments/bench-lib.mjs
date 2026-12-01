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

/**
 * The tabs' keyboard pattern (order 72, WAI-ARIA tabs): the arrow keys move to the next or previous
 * tab and wrap, Home and End to the first and last. Unit tests: test/keyboard.test.mjs.
 */
const NEXT = ['ArrowRight', 'ArrowDown'];
const PREVIOUS = ['ArrowLeft', 'ArrowUp'];

/** the index of the tab `key` moves to from `index` of `count` tabs; null for other keys */
// eslint-disable-next-line import/prefer-default-export
export function tabTarget(key, index, count) {
  if (!count) return null;
  if (NEXT.includes(key)) return (index + 1) % count;
  if (PREVIOUS.includes(key)) return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

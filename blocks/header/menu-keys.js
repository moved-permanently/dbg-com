/**
 * Leaving an open megamenu panel by keyboard (order 72): the panel sits after all top items in
 * the header's markup, so Tab past its last link would skip the following top items. Unit tests:
 * test/keyboard.test.mjs.
 */

/**
 * where a Tab from a panel link goes: 'next' (the next top item) past the last link, 'trigger'
 * (the panel's top item) on Shift+Tab before the first; null to let Tab move on inside the panel
 */
// eslint-disable-next-line import/prefer-default-export
export function menuExit({ shift, first, last }) {
  if (!shift && last) return 'next';
  if (shift && first) return 'trigger';
  return null;
}

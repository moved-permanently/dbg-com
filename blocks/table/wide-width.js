/**
 * The shared width of a voting rights notice's tables below 769 px (order 194). www nests the
 * notice's tables in one outer table, which shrinks to the widest of them: on BlackRock 5634284
 * at 390 px all 16 run 536 px wide, with taller rows, where ours kept a fixed 728 px. The tables
 * (variant wide auto) share the narrowest width the widest of them can take (its min-content
 * width), never more than the 728 px they had; none measured yet keeps 728 px.
 * @param {number[]} widths each table's narrowest width in px (0: not measured)
 * @returns {number} the shared width in px
 */
export const MAX_WIDE = 728;

export function sharedWidth(widths) {
  const widest = Math.max(0, ...widths.filter((w) => w > 0));
  return widest ? Math.min(MAX_WIDE, Math.ceil(widest)) : MAX_WIDE;
}

export default sharedWidth;

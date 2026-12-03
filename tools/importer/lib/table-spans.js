/**
 * Column spans of a www table (order 176). The table block has one cell per column and no spans:
 * a www cell spanning n columns (colspan="2": the segment labels Fund Services and Securities
 * Services on Sustainability-related Business) is followed by n - 1 empty cells, so the cells
 * after it stay in their columns (without them the segment text landed in the second column,
 * 419 px instead of www's 121). rows: per row, each cell's colspan; returns per row the source
 * cell index of each block cell, null for an empty one. A missing or odd span counts as 1; a
 * span is capped at 20 columns.
 */
const MAX = 20;
const span = (n) => (Number.isInteger(n) && n > 1 ? Math.min(n, MAX) : 1);

export function spanCells(rows = []) {
  return rows.map((row) => row.flatMap((n, i) => [i, ...Array(span(n) - 1).fill(null)]));
}

export default spanCells;

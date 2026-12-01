/**
 * Data table (source richtextTable dataTable, table-styling-1): zebra rows.
 *
 * Authored: one block row per table row, one cell per column, exactly as the source table —
 * an empty first row stays an empty row (the source's hidden-headline row keeps its height),
 * a bold first row is a bold row. Nothing is moved or rebuilt: the authored rows and cells get
 * table semantics through ARIA roles and CSS table layout, so every cell stays editable (EW1).
 * Columns get equal percentage widths (source table-width-0NN) under auto layout.
 * Rows are stamped `table-row-even` / `table-row-odd` for the zebra ground.
 * A `w-<n>-<n>…` variant carries the source's unequal column widths in percent
 * (table-width-020 / -080 → `table (w-20-80)`).
 * A `col-blue-<n>` variant paints column n light blue (source td.dbagRefreshTableCellLightBlue,
 * the monthly-figures tables; added by cluster-article).
 * @variants block: (none) — table-styling-1 look; w-<n>-<n>… column widths; col-blue-<n>
 */
/** stub */
export const stacksLinks = () => false;

export default function decorate(block) {
  block.setAttribute('role', 'table');
  const rows = [...block.children];
  const cols = Math.max(1, ...rows.map((r) => r.children.length));
  block.style.setProperty('--table-cols', cols);
  const wClass = [...block.classList].find((c) => /^w(-\d+)+$/.test(c));
  const widths = wClass ? wClass.split('-').slice(1).map(Number) : [];
  const blueCols = [...block.classList].filter((c) => /^col-blue-\d+$/.test(c))
    .map((c) => Number(c.split('-')[2]) - 1);
  rows.forEach((row, i) => {
    row.setAttribute('role', 'row');
    row.classList.add('table-row', i % 2 ? 'table-row-even' : 'table-row-odd');
    [...row.children].forEach((cell, c) => {
      cell.setAttribute('role', 'cell');
      cell.classList.add('table-cell');
      if (widths[c]) cell.style.width = `${widths[c]}%`;
      if (blueCols.includes(c)) cell.classList.add('table-cell-blue');
    });
  });
}

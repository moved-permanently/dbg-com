/**
 * topline — the article's publication line (source .eurex-document-teaser-container .topline):
 * "Erschienen am: 02.11.2026 | Eurex Clearing".
 *
 * Authored: one cell holding one paragraph per item, date first, then the source (optional):
 *   <p>Erschienen am: 02.11.2026</p><p>Eurex Clearing</p>
 * A single-item cell may arrive unwrapped (bare text in the cell); several cells are read in
 * order too. Each item is MOVED (EW1) into one flex row; the " | " separator between items is
 * presentational (EW4: inserted by the block, never authored) and carries the source's
 * `.space` class. Re-entrant (EW9).
 */
function separator() {
  const span = document.createElement('span');
  span.className = 'space';
  span.textContent = ' | ';
  return span;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .topline-row')) return;
  const items = [];
  block.querySelectorAll(':scope > div > div').forEach((cell) => {
    const paras = [...cell.children].filter((n) => n.tagName === 'P');
    if (paras.length) {
      items.push(...paras);
    } else if (cell.textContent.trim()) {
      cell.className = 'topline-item';
      items.push(cell);
    }
  });
  const row = document.createElement('div');
  row.className = 'topline-row';
  items.forEach((item, i) => {
    if (i) row.append(separator());
    row.append(item);
  });
  block.replaceChildren(row);
}

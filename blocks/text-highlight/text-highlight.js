/**
 * text-highlight — the article's highlighted lead (source .row-with-description .text-highlight):
 * a bullet list of key points, or (Stimmrechtsmitteilungen) a lead paragraph.
 *
 * Authored: one cell holding the list and/or paragraphs:
 *   <ul><li>Eurex Clearing becomes the first hybrid central counterparty …</li> …</ul>
 * Every authored element is MOVED (EW1) into one `.text-highlight-body` wrapper (the source's
 * inner div), in order; bare text in a single-paragraph cell is wrapped by moving its nodes.
 * Re-entrant (EW9).
 */
export default function decorate(block) {
  if (block.querySelector(':scope > .text-highlight-body')) return;
  const body = document.createElement('div');
  body.className = 'text-highlight-body';
  block.querySelectorAll(':scope > div > div').forEach((cell) => {
    if (cell.children.length) {
      body.append(...cell.children);
    } else if (cell.textContent.trim()) {
      const p = document.createElement('p');
      p.append(...cell.childNodes);
      body.append(p);
    }
  });
  block.replaceChildren(body);
}

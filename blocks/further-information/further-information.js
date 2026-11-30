/**
 * "Weitere Informationen" link box (source teaserBox furtherInformation).
 *
 * Authored: one cell — a heading, then a list of links (one link per item):
 *   <h2>Weitere Informationen</h2><ul><li><a href="…">Angaben zur Erstnotierung</a></li></ul>
 * Heading and list are MOVED into the box (EW1); the arrow before each link is CSS only.
 * Any other authored element (an intro paragraph, a second list) is kept in order.
 */
export default function decorate(block) {
  const inner = document.createElement('div');
  inner.className = 'further-information-inner';
  block.querySelectorAll(':scope > div > div').forEach((cell) => {
    if (cell.children.length) {
      inner.append(...cell.children);
    } else if (cell.textContent.trim()) {
      // HARNESS-ONLY fallback (EW5): bare text is wrapped by moving its nodes.
      const p = document.createElement('p');
      p.append(...cell.childNodes);
      inner.append(p);
    }
  });
  block.replaceChildren(inner);
}

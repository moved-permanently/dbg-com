/**
 * info-box — the article's grey text box (source .teaser-content.teaserSpecial, light-gray):
 * an optional heading, then paragraphs / lists / images, on #F5F5F5 with 30 px padding.
 * Variant `embedded` = the source's embeddedTeaser (same box inside the text column).
 *
 * Authored: one cell — heading + content:
 *   <h2>Zentralverwahrer</h2><p>Die meisten Länder betreiben …</p>
 * Every authored element is MOVED (EW1) into `.info-box-body`. Re-entrant (EW9).
 * Variant `event` = www's event box (xetra-event-info): a heading, then date, time and place lines.
 */
import { eventLine } from './event.js';

export default function decorate(block) {
  if (block.querySelector(':scope > .info-box-body')) return;
  const body = document.createElement('div');
  body.className = 'info-box-body';
  block.querySelectorAll(':scope > div > div').forEach((cell) => {
    if (cell.children.length) body.append(...cell.children);
    else if (cell.textContent.trim()) {
      const p = document.createElement('p');
      p.append(...cell.childNodes);
      body.append(p);
    }
  });
  block.replaceChildren(body);
  // variant event (order 146): www's event box, each line with its icon (date, time, place)
  if (block.classList.contains('event')) {
    body.querySelectorAll(':scope > p').forEach((p) => {
      const kind = eventLine(p.textContent);
      if (kind) p.classList.add('info-box-line', `info-box-${kind}`);
    });
  }
}

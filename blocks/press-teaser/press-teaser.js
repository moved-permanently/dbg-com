import { deferFrame } from '../../scripts/deferred-frame.js';

/**
 * press-teaser — half/half band: a visual with an embedded share-price frame on the
 * left, the latest press releases on the right (source cube teaser + media releases).
 *
 * Authoring rows (classified by content, any order):
 *   visual row: a <picture> (background visual) and a link to the embed URL
 *               (the white box frame; its text becomes the frame's accessible title)
 *   title row:  the list heading (h2)
 *   item rows:  cell 1 = the date as a link, cell 2 = the release title as a linked heading
 *   CTA row:    a bold link to all releases (decorated .button)
 *
 * The frame loads after the page's LCP and only near the viewport (scripts/deferred-frame.js).
 *
 * @ew-exempt embed link — read as the iframe source, never displayed
 */

const text = (el) => (el ? el.textContent.trim() : '');
const HEADINGS = 'h1, h2, h3, h4, h5, h6';

function wrapNode(node, className) {
  const w = document.createElement('div');
  w.className = className;
  if (node) w.append(node);
  return w;
}

function classify(row) {
  const cells = [...row.children];
  const pic = row.querySelector('picture, img');
  const heading = row.querySelector(HEADINGS);
  const strong = row.querySelector('strong a, em a, a.button');
  if (pic) return { kind: 'visual', pic, link: row.querySelector('a[href]') };
  if (heading && cells.length > 1) return { kind: 'item', cells };
  if (heading && !heading.querySelector('a')) return { kind: 'title', heading };
  if (heading) return { kind: 'item', cells };
  if (strong) return { kind: 'cta', node: strong.closest('p') || strong };
  return { kind: 'other', cells };
}

export default function decorate(block) {
  if (block.querySelector(':scope > .slot')) return;
  const rows = [...block.children].map(classify);

  const visualSlot = wrapNode(null, 'slot slot-visual');
  const listSlot = wrapNode(null, 'slot slot-blue-2');
  const listInner = wrapNode(null, 'inner');
  const list = document.createElement('ul');
  list.className = 'press-list';
  const ctas = [];

  rows.forEach((r) => {
    if (r.kind === 'visual') {
      visualSlot.append(wrapNode(r.pic.closest('picture') || r.pic, 'cube-bg'));
      if (r.link) {
        const iframe = document.createElement('iframe');
        iframe.loading = 'lazy';
        iframe.title = /^https?:/i.test(text(r.link)) ? '' : text(r.link);
        const box = wrapNode(iframe, 'cube-box');
        visualSlot.append(wrapNode(box, 'inner'));
        deferFrame(iframe, r.link.href);
      }
    } else if (r.kind === 'title') {
      listInner.append(wrapNode(r.heading, 'slot-title'));
    } else if (r.kind === 'item') {
      const li = document.createElement('li');
      r.cells.forEach((cell) => {
        const heading = cell.querySelector(HEADINGS);
        if (heading) {
          li.append(wrapNode(heading, 'press-title'));
        } else {
          const date = wrapNode(null, 'date');
          date.append(...cell.childNodes);
          if (text(date)) li.append(date);
        }
      });
      list.append(li);
    } else if (r.kind === 'cta') {
      // a lone-paragraph cell arrives without its <p>, so decorateButtons skipped it
      const a = r.node.matches('a') ? r.node : r.node.querySelector('a');
      if (a && !a.classList.contains('button')) a.classList.add('button', 'primary');
      ctas.push(r.node);
    } else {
      r.cells.forEach((cell) => {
        if (text(cell)) listInner.append(wrapNode(cell, 'press-extra'));
      });
    }
  });

  if (list.children.length) listInner.append(list);
  if (ctas.length) {
    const actions = wrapNode(null, 'press-actions');
    actions.append(...ctas);
    listInner.append(actions);
  }
  listSlot.append(listInner);
  block.replaceChildren(visualSlot, listSlot);
}

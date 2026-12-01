import { controlLabels } from '../../scripts/a11y-labels.js';

/**
 * career-search — full-bleed career visual with an overlaid job search (source career
 * teaser with the careers-portal search form).
 *
 * Authoring rows (classified by content):
 *   a <picture>: the background visual
 *   a heading, then text paragraphs (the first is the claim, the next the sub line)
 *   a plain link to the job search: its URL is the form action (a query key, e.g.
 *     `?search=`, names the input; default `search`), its text the field placeholder;
 *     a form on another host opens a new window, one on the page host stays (Eurex search)
 *   the CTA(s) as bold links (decorated .button)
 *
 * @ew-exempt search link — becomes the job-search form (action + placeholder), not text
 */

const text = (el) => (el ? el.textContent.trim() : '');

/** a form whose action is on another host (the careers portal) opens a new window */
export function opensNewWindow(action, pageHref) {
  try {
    return new URL(action, pageHref).host !== new URL(pageHref).host;
  } catch (e) {
    return true;
  }
}

function wrapNode(node, className) {
  const w = document.createElement('div');
  w.className = className;
  if (node) w.append(node);
  return w;
}

function buildForm(link) {
  const url = new URL(link.href, window.location.href);
  const name = [...url.searchParams.keys()][0] || 'search';
  const form = document.createElement('form');
  form.className = 'job-search';
  form.action = `${url.origin}${url.pathname}`;
  if (opensNewWindow(form.action, window.location.href)) form.target = '_blank';
  form.setAttribute('role', 'search');
  const input = document.createElement('input');
  input.type = 'text';
  input.name = name;
  input.placeholder = text(link);
  input.setAttribute('aria-label', text(link));
  const button = document.createElement('button');
  button.type = 'submit';
  button.setAttribute('aria-label', controlLabels(document.documentElement.lang).submitSearch);
  const icon = document.createElement('i');
  icon.className = 'icon icon-search';
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon);
  form.append(input, button);
  return form;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .overlay')) return;
  const pic = block.querySelector('picture') || block.querySelector('img');
  const nodes = [...block.querySelectorAll('h1, h2, h3, h4, h5, h6, p')]
    .filter((n) => !n.parentElement.closest('h1, h2, h3, h4, h5, h6, p'))
    .filter((n) => !n.querySelector('picture, img'));
  const inner = wrapNode(null, 'inner');
  let actions = null;
  let form = null;
  let plain = 0;
  const singleLinkCell = [...block.querySelectorAll(':scope > div > div')]
    .find((c) => !c.querySelector('p, h1, h2, h3, h4, h5, h6') && c.querySelector('a[href]'));
  nodes.forEach((n) => {
    const a = n.querySelector('a[href]');
    if (/^H\d$/.test(n.tagName)) {
      inner.append(wrapNode(n, 'career-headline'));
    } else if (a && a.classList.contains('button')) {
      if (!actions) actions = wrapNode(null, 'btn-row');
      actions.append(n);
    } else if (a && text(a) === text(n)) {
      if (!form) form = buildForm(a);
      inner.append(form);
    } else if (text(n)) {
      inner.append(wrapNode(n, plain === 0 ? 'claim' : 'sub'));
      plain += 1;
    }
  });
  if (!form && singleLinkCell) inner.append(buildForm(singleLinkCell.querySelector('a[href]')));
  if (actions) inner.append(actions);
  const overlay = wrapNode(inner, 'overlay');
  block.replaceChildren(...(pic ? [wrapNode(pic.closest('picture') || pic, 'career-media')] : []));
  block.append(overlay);
}

/* eslint-disable */
/* shared helpers of the dbg parsers */
export const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');

/** a clean <img> for a www image (lazy images carry the real URL in data-src) */
export function image(img, document) {
  if (!img) return null;
  const src = [img.getAttribute('data-src'), img.getAttribute('src')].find((s) => s && !s.startsWith('data:'));
  if (!src) return null;
  const out = document.createElement('img');
  out.src = src;
  out.alt = img.getAttribute('alt') || '';
  return out;
}

export function link(a, document, label) {
  const l = document.createElement('a');
  l.href = a.getAttribute('href');
  l.textContent = label ?? text(a);
  return l;
}

/** <p><strong><a>CTA</a></strong></p> as the German pages author buttons */
export function cta(a, document) {
  const p = document.createElement('p');
  const s = document.createElement('strong');
  s.append(link(a, document));
  p.append(s);
  return p;
}

/** the rich text of a www .detailText / .paragraph area as clean default content */
export function richText(root, document) {
  if (!root) return [];
  const out = [];
  const clean = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('[class], [style], [id]').forEach((n) => { n.removeAttribute('class'); n.removeAttribute('style'); n.removeAttribute('id'); });
    c.removeAttribute('class'); c.removeAttribute('style'); c.removeAttribute('id');
    return c;
  };
  root.querySelectorAll(':scope p, :scope h2, :scope h3, :scope h4, :scope ul, :scope ol, :scope table').forEach((el) => {
    if (el.parentElement.closest('ul, ol, table, p')) return;
    if (!text(el) && !el.querySelector('img')) return;
    out.push(clean(el));
  });
  return out;
}

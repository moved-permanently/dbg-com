/**
 * news-slider — grey "Aktuelles" band: a horizontally scrolling row of dated news cards
 * (source m11 slider of slider-item-container cards: title, date, arrow link).
 *
 * Authoring: an optional first row with the band title (h2); then one row per card:
 *   the linked title (h3), a paragraph with the date.
 * Cells are classified by content; authored elements are MOVED, never rebuilt.
 */
function icon(name) {
  const i = document.createElement('i');
  i.className = `icon icon-${name}`;
  i.setAttribute('aria-hidden', 'true');
  return i;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .news-slider-frame')) return;
  const title = document.createElement('div');
  title.className = 'news-slider-title';
  const track = document.createElement('ul');
  track.className = 'news-slider-track';
  [...block.children].forEach((row) => {
    // the band title row: an h2 alone (card titles are h3 + a date paragraph)
    const heading = row.querySelector('h1, h2');
    if (heading && !row.querySelector('p, h3')) {
      title.append(...[...row.children].flatMap((c) => [...c.children]));
      return;
    }
    const els = [...row.children].flatMap((c) => [...c.children]);
    if (!els.length) return;
    const li = document.createElement('li');
    li.className = 'news-slider-card';
    const link = row.querySelector('a[href]');
    els.forEach((el, i) => {
      el.classList.add(i === 0 ? 'news-slider-headline' : 'news-slider-date');
      li.append(el);
    });
    if (link) {
      const arrow = document.createElement('a');
      arrow.href = link.href;
      arrow.className = 'news-slider-arrow';
      arrow.tabIndex = -1;
      arrow.setAttribute('aria-hidden', 'true');
      arrow.append(icon('arrow-right'));
      li.append(arrow);
    }
    track.append(li);
  });

  const viewport = document.createElement('div');
  viewport.className = 'news-slider-viewport';
  viewport.append(track);
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'news-slider-prev';
  prev.setAttribute('aria-label', 'Zurück');
  prev.append(icon('chevron-left'));
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'news-slider-next';
  next.setAttribute('aria-label', 'Weiter');
  next.append(icon('chevron-right'));
  const dots = document.createElement('div');
  dots.className = 'news-slider-dots';

  const perPage = () => {
    const card = track.firstElementChild;
    if (!card) return 1;
    return Math.max(1, Math.round(viewport.clientWidth / card.getBoundingClientRect().width));
  };
  const pages = () => Math.ceil(track.children.length / perPage());
  const page = () => Math.round(viewport.scrollLeft / Math.max(viewport.clientWidth, 1));
  const go = (p) => {
    const n = pages();
    const t = ((p % n) + n) % n;
    viewport.scrollTo({ left: t * viewport.clientWidth, behavior: 'smooth' });
  };
  const renderDots = () => {
    const n = pages();
    if (dots.children.length !== n) {
      dots.replaceChildren(...Array.from({ length: n }, (_, k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'news-slider-dot';
        b.setAttribute('aria-label', `${k + 1} / ${n}`);
        b.addEventListener('click', () => go(k));
        return b;
      }));
    }
    const cur = page();
    [...dots.children].forEach((b, k) => b.classList.toggle('active', k === cur));
  };
  prev.addEventListener('click', () => go(page() - 1));
  next.addEventListener('click', () => go(page() + 1));
  viewport.addEventListener('scroll', renderDots, { passive: true });
  window.addEventListener('resize', renderDots);

  const parts = [];
  if (title.children.length) parts.push(title);
  const frame = document.createElement('div');
  frame.className = 'news-slider-frame';
  frame.append(prev, viewport, next, dots);
  parts.push(frame);
  block.replaceChildren(...parts);
  renderDots();
  requestAnimationFrame(renderDots);
}

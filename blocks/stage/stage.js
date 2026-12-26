/**
 * stage — full-bleed hero carousel (source .stage-module, prototype .stage).
 *
 * Authoring rows — one per slide, in display order:
 *   cell 1: the slide visual — a <picture>, or a link to an .mp4 (video slide:
 *           muted, looped, plays while its slide is in view; a picture beside the
 *           link is the video's poster)
 *   cell 2: the slide heading (the first slide's is the page <h1>, the others <h2>),
 *           an optional text paragraph, the CTA as a bold link (decorated .button)
 *   cell 3 (optional): options — `blue` (light ground, blue copy; default `white`:
 *           white copy over the visual), `right` (copy on the right; default left)
 * Block variant: a number in the block name, e.g. `stage (8)`, sets the autoplay
 *   interval in seconds (default 6; `stage (0)` stops autoplay).
 *
 * @ew-exempt metadata — the options cell is never displayed
 * @ew-exempt video link — read as the <video> source, never displayed
 */

import { pageLabel } from '../../scripts/labels.js';
import { addLinkContext } from '../../scripts/link-context.js';
import {
  sizeFromAttributes, tallestRatio, copyMarginTop, slideIndexAt,
} from './stage-core.js';

function wrapNode(node, className) {
  const w = document.createElement('div');
  w.className = className;
  if (node) w.append(node);
  return w;
}

const text = (node) => (node ? node.textContent.trim() : '');

function el(tag, attrs = {}) {
  const n = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
  return n;
}

function icon(name) {
  return el('i', { class: `icon icon-${name}`, 'aria-hidden': 'true' });
}

function readInterval(block) {
  const token = [...block.classList].find((c) => /^\d+$/.test(c));
  return token ? Number(token) : 6;
}

function buildVisual(cells) {
  const media = document.createElement('div');
  media.className = 'stage-media';
  let picture = null;
  let videoLink = null;
  cells.forEach((cell) => {
    if (!picture) picture = cell.querySelector('picture') || cell.querySelector('img');
    if (!videoLink) {
      videoLink = [...cell.querySelectorAll('a[href]')]
        .find((a) => /\.mp4(\?|#|$)/i.test(a.getAttribute('href')));
    }
  });
  if (videoLink) {
    const video = el('video', {
      muted: '', loop: '', playsinline: '', preload: 'none',
    });
    video.muted = true;
    video.dataset.autoplay = '';
    // an image authored beside the video link is its poster (source video[poster]: the frame
    // shown until the video plays); added by residual-b
    const posterImg = picture && (picture.querySelector('img') || picture);
    if (posterImg && posterImg.src) {
      video.setAttribute('poster', posterImg.src.replace(/([?&]width=)\d+/, (m, p) => `${p}2000`));
    }
    video.append(el('source', { src: videoLink.getAttribute('href'), type: 'video/mp4' }));
    media.append(video);
    media.classList.add('is-video');
  } else if (picture) {
    media.append(picture);
  }
  return media;
}

function buildCopy(cells) {
  const copy = document.createElement('div');
  copy.className = 'stage-copy';
  let heading = null;
  const texts = [];
  const ctas = [];
  cells.forEach((cell) => {
    [...cell.querySelectorAll('h1, h2, h3, h4, h5, h6, p')].forEach((node) => {
      if (/^H\d$/.test(node.tagName)) {
        if (!heading) heading = node;
        return;
      }
      if (node.closest('h1, h2, h3, h4, h5, h6')) return;
      const link = node.querySelector('a[href]');
      if (link && /\.mp4(\?|#|$)/i.test(link.getAttribute('href'))) return;
      if (node.querySelector('picture, img')) return;
      if (link) ctas.push(node);
      else if (text(node)) texts.push(node);
    });
  });
  copy.append(wrapNode(heading, 'stage-headline'));
  const body = wrapNode(null, 'stage-text');
  texts.forEach((p) => body.append(p));
  copy.append(body);
  if (ctas.length) {
    const row = wrapNode(null, 'btn-row');
    ctas.forEach((p) => row.append(p));
    copy.append(row);
  }
  return copy;
}

function readOptions(cells) {
  const words = cells
    .filter((cell) => !cell.querySelector('picture, img, a, h1, h2, h3, h4, h5, h6'))
    .map((cell) => text(cell).toLowerCase())
    .filter((t) => t && t.split(/[\s,]+/).every((w) => /^(blue|white|left|right)$/.test(w)));
  const all = words.join(' ');
  return {
    tone: /\bblue\b/.test(all) ? 'blue' : 'white',
    side: /\bright\b/.test(all) ? 'right' : 'left',
    cells: cells.filter((cell) => words.includes(text(cell).toLowerCase())),
  };
}

/* stage copy fit (source chunk 11): when a slide's copy laid over the picture does not fit
   below the default top margin, the top margin becomes max(slideH - copyH - marginBottom, 10px).
   Order 211: it follows the sizes of the slide and of the copy (a ResizeObserver: the copy's
   margin changes neither the copy's box nor the absolutely placed content box, so no loop),
   not only decoration, fonts and window resizes; a hidden section (height 0) is not measured.
   The plain stage does the same in CSS from 769 px; this fits the variants and Eurex. */
function fitCopy(copy) {
  const box = copy.closest('.stage-content');
  const before = copy.style.marginTop;
  copy.style.marginTop = '';
  const cs = getComputedStyle(copy);
  // the plain stage fits its copy in CSS from 769 (stage.css: a shrinking spacer, no shift)
  if (cs.getPropertyValue('--stage-fit').trim() === 'css') return;
  const value = copyMarginTop({
    overlay: getComputedStyle(box).position === 'absolute',
    boxHeight: box.clientHeight,
    copyHeight: copy.offsetHeight,
    marginTop: parseFloat(cs.marginTop),
    marginBottom: parseFloat(cs.marginBottom),
  });
  copy.style.marginTop = value || (box.clientHeight > 0 ? '' : before);
}

function watchCopyFit(block) {
  const copies = [...block.querySelectorAll('.stage-copy')];
  const fitAll = () => copies.forEach(fitCopy);
  fitAll();
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(fitAll);
    copies.forEach((c) => {
      ro.observe(c);
      ro.observe(c.closest('.stage-content'));
    });
  } else {
    window.addEventListener('resize', fitAll);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);
}

/* order 211: from 769 the plain stage is as high as its tallest slide's picture at its own ratio
   (a video 16:9), capped at 100vh - 190px in the CSS (--stage-ratio). The ratio comes from the
   pictures' width and height attributes, so nothing shifts while they load; a picture without
   them counts once it has loaded (and is named in the console). */
function setStageRatio(block, slides) {
  const visual = (slide) => {
    const media = slide.querySelector('.stage-media');
    if (media.classList.contains('is-video')) return 'video';
    const img = media.querySelector('img');
    if (!img) return null;
    const loaded = img.complete && img.naturalWidth;
    return sizeFromAttributes(img.getAttribute('width'), img.getAttribute('height'))
      || (loaded ? sizeFromAttributes(img.naturalWidth, img.naturalHeight) : null);
  };
  const apply = () => {
    const size = tallestRatio(slides.map(visual));
    if (size) block.style.setProperty('--stage-ratio', `${size.width} / ${size.height}`);
  };
  apply();
  slides.forEach((slide) => {
    const img = slide.querySelector('.stage-media:not(.is-video) img');
    if (img && !sizeFromAttributes(img.getAttribute('width'), img.getAttribute('height'))) {
      // eslint-disable-next-line no-console
      console.warn('stage: a picture without width and height sets the height once loaded', img.currentSrc || img.src);
      img.addEventListener('load', apply, { once: true });
    }
  });
}

function setupCarousel(block, track, slideCount) {
  const interval = readInterval(block);
  let idx = 0;
  let timer;
  const bullets = [];
  // variant inline (cluster-listing): the source slider rotates its slides in the DOM, so
  // every slide stays at or right of the current one — never scrolled out to the left
  const rotate = block.classList.contains('inline');
  const originals = [...track.children];
  const go = (i) => {
    idx = (i + slideCount) % slideCount;
    if (rotate) {
      track.append(...originals.slice(idx), ...originals.slice(0, idx));
      track.scrollLeft = 0;
    } else {
      track.scrollTo({ left: idx * track.clientWidth, behavior: 'smooth' });
    }
    bullets.forEach((b, j) => b.classList.toggle('active', j === idx));
  };
  // order 211: when the width changes, the slide in view stays aligned with the left edge (the
  // old scroll offset would show part of two slides); the slide in view is the one the last
  // width showed (also after a swipe)
  if (!rotate && slideCount > 1 && 'ResizeObserver' in window) {
    let width = track.clientWidth;
    new ResizeObserver(() => {
      if (track.clientWidth === width || !track.clientWidth) return;
      const shown = width ? slideIndexAt(track.scrollLeft, width, slideCount) : idx;
      width = track.clientWidth;
      track.scrollTo({ left: shown * width, behavior: 'instant' });
    }).observe(track);
  }
  if (slideCount > 1) {
    const arrows = wrapNode(null, 'stage-arrows');
    const prev = el('button', { type: 'button', class: 'prev', 'aria-label': pageLabel('previous') });
    const next = el('button', { type: 'button', class: 'next', 'aria-label': pageLabel('next') });
    prev.append(icon('chevron-left'));
    next.append(icon('chevron-right'));
    prev.addEventListener('click', () => go(idx - 1));
    next.addEventListener('click', () => go(idx + 1));
    arrows.append(prev, next);
    const dots = wrapNode(null, 'stage-bullets');
    for (let j = 0; j < slideCount; j += 1) {
      const b = el('button', { type: 'button', 'aria-label': `${pageLabel('slide')} ${j + 1}` });
      if (j === 0) b.classList.add('active');
      b.addEventListener('click', () => go(j));
      bullets.push(b);
      dots.append(b);
    }
    block.append(arrows, dots);
    if (interval > 0) {
      timer = setInterval(() => go(idx + 1), interval * 1000);
      ['wheel', 'touchmove'].forEach((ev) => {
        track.addEventListener(ev, () => clearInterval(timer), { passive: true });
      });
    }
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const v = e.target;
        if (e.isIntersecting) {
          v.preload = 'auto';
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
        } else {
          v.pause();
        }
      });
    }, { root: track, threshold: 0.5 });
    block.querySelectorAll('video[data-autoplay]').forEach((v) => io.observe(v));
  }
}

/**
 * variant `headline` (cluster-landing): the page-title stage holds the page h1, which the
 * breadcrumb block (decorated first) wraps in `.page-headline` with the site functions. The
 * h1 stays in the stage copy; the site functions move to a bar under the stage (source
 * .dbg-site-functions-container below the title stage).
 */
function liftSiteFunctions(block) {
  const headline = block.querySelector('.page-headline');
  if (!headline) return null;
  const sf = headline.querySelector('.site-functions');
  const h1 = headline.querySelector('h1');
  if (h1) headline.replaceWith(h1);
  else headline.remove();
  return sf;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .stage-track')) return;
  const siteFunctions = block.classList.contains('headline') ? liftSiteFunctions(block) : null;
  const rows = [...block.children];
  if (!rows.length) return;
  const track = wrapNode(null, 'stage-track');
  rows.forEach((row, i) => {
    const cells = [...row.children];
    const opts = readOptions(cells);
    const content = cells.filter((c) => !opts.cells.includes(c));
    const slide = wrapNode(null, `stage-slide ${opts.tone}`);
    const media = buildVisual(content);
    media.classList.add(opts.side);
    const copy = buildCopy(content);
    const inner = wrapNode(copy, 'inner');
    const box = wrapNode(inner, 'stage-content');
    if (opts.side === 'right') box.classList.add('right');
    slide.append(media, box);
    // "MEHR ERFAHREN" / "READ MORE" buttons: the slide's heading as hidden context
    const heading = slide.querySelector('h1, h2, h3, h4, h5, h6')?.textContent;
    slide.querySelectorAll('a').forEach((a) => addLinkContext(a, heading));
    const img = media.querySelector('img');
    if (img) img.loading = i === 0 ? 'eager' : 'lazy';
    track.append(slide);
  });
  block.replaceChildren(track);
  if (siteFunctions) block.append(wrapNode(wrapNode(siteFunctions, 'inner page-header'), 'stage-site-functions'));
  setStageRatio(block, [...track.children]);
  setupCarousel(block, track, rows.length);
  watchCopyFit(block);
}

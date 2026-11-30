/* eslint-disable */
/* global WebImporter */
/*
 * stage: www .stage-module (headline area) and [data-module=m01-stage] further down -> one row per
 * slide: visual (picture, or a link to the .mp4) | heading (first slide of the top stage <h1>,
 * else <h2>), text, bold CTA | options "<blue|white> <left|right>".
 * Variants: headline (one slide at the top), tall (80x21 visual), inline (below the top),
 * natural (visual without a ratio class), the autoplay seconds when not 6 and several slides.
 */
import { image } from './utils.js';
import { videoLink } from './video.js';

const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');

export function visual(slide, document) {
  const video = slide.querySelector('video[src], video source[src]');
  if (video) return videoLink(video.getAttribute('src'), document);
  return image(slide.querySelector('img'), document) || '';
}

export default function parse(element, { document }) {
  const top = !!element.closest('section.dbg-headline-content-section');
  // the live slider script rotates (and may clone) slides: authored order is data-index
  const seen = new Set();
  const slides = [...element.querySelectorAll('.stage-teaser-container')]
    .map((el, pos) => ({ el, pos, idx: el.hasAttribute('data-index') ? Number(el.getAttribute('data-index')) : null }))
    .filter(({ idx }) => idx === null || (!seen.has(idx) && seen.add(idx)))
    .sort((x, y) => (x.idx ?? x.pos) - (y.idx ?? y.pos))
    .map(({ el }) => el);
  const rows = slides.map((slide, i) => {
    const content = document.createElement('div');
    const h = document.createElement(top && i === 0 ? 'h1' : 'h2');
    if (h.tagName === 'H1') document.body.setAttribute('data-dbg-h1', '');
    h.textContent = text(slide.querySelector('.stage-header'));
    if (h.textContent) content.append(h);
    const t = text(slide.querySelector('.stage-teaser-text'));
    if (t) { const p = document.createElement('p'); p.textContent = t; content.append(p); }
    slide.querySelectorAll('.teaser-external-links a[href]').forEach((a) => {
      const p = document.createElement('p'); const s = document.createElement('strong'); const l = document.createElement('a');
      l.href = a.getAttribute('href'); l.textContent = text(a); s.append(l); p.append(s); content.append(p);
    });
    const color = slide.classList.contains('white') ? 'white' : 'blue';
    const side = slide.querySelector('.stage-teaser-media-container')?.classList.contains('right') ? 'right' : 'left';
    return [visual(slide, document), content, `${color} ${side}`];
  });
  const media = element.querySelector('.stage-teaser-media-container img, .stage-teaser-media-container .video');
  const ratio = String(media?.className || '');
  const variants = [];
  if (top && slides.length === 1) variants.push('headline');
  if (/landscape_ratio80x21/.test(ratio)) variants.push('tall');
  if (!top) variants.push('inline');
  if (!top && !/landscape_ratio|uncropped/.test(ratio)) variants.push('natural');
  const module = element.matches('[data-module="m01-stage"]') ? element : element.querySelector('[data-module="m01-stage"]');
  const secs = module?.getAttribute('data-auto-scroll-sec');
  if (slides.length > 1 && secs && secs !== '6') variants.push(secs);
  element.replaceWith(WebImporter.Blocks.createBlock(document, { name: 'stage', variants, cells: rows }));
}

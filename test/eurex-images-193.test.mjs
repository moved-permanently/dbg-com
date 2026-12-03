import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSrc, imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const blob = (id, name = 'x.png') => `${W}/resource/blob/${id}/0000/data/${name}`;
const image = (id) => `${W}/resource/image/${id}/landscape_ratio16x9/1920/1080/aa/bb/Thumbnail.png`;

// order 193: the 79 pictures of the forum pages come from DA media; the Frankfurt 2024 stage, an
// animated GIF of 210 MB, as its first frame
test('imageSrc: the pictures of the order 193 forum pages come from DA media', () => {
  assert.equal(imageSrc(blob(3816108, 'Derivatives-Forum-2024-gif2.gif')), `${DA}/eurex-forum-2024-stage-wave.jpg`);
  assert.equal(imageSrc(blob(3923372)), `${DA}/eurex-forum-2024-key-figures.png`);
  assert.equal(imageSrc(image(3511392)), `${DA}/eurex-forum-2023-ccpsupervision.jpg`);
  assert.equal(imageSrc(image(4036038)), `${DA}/eurex-forum-amsterdam-2024-fireside-chat-build-trust.jpg`);
  assert.equal(imageSrc(blob(2290232)), `${DA}/eurex-forum-madrid-2025-button-register-now.jpg`);
  assert.equal(imageSrc(image(5000710)), `${DA}/eurex-forum-2026-innovation-risk-ccp.jpg`);
});

// www leaves them without alt: the two picture links get their words, the key figures visuals
// theirs; the session thumbnails (their titles follow), the speakers' photos (their names are in
// the row below) and the photos stay decorative
test('imageAlt: the order 193 pictures with words get them', () => {
  assert.equal(imageAlt(blob(3814582), '', 'en'), 'See all speakers');
  assert.equal(imageAlt(blob(2290232), '', 'en'), 'Register now');
  assert.match(imageAlt(blob(3923372), '', 'en'), /^Derivatives Forum Frankfurt 2024 in figures: 1,594 total unique attendees/);
  assert.match(imageAlt(blob(4299242), '', 'en'), /^Derivatives Forum Frankfurt 2025 in figures: 1,529 total unique attendees/);
  assert.equal(imageAlt(image(3511392), '', 'en'), '');
  assert.equal(imageAlt(blob(3814388), '', 'en'), '');
  assert.equal(imageAlt(blob(3816108), '', 'en'), '');
});

// www calls the 2026 figures only "Key figures of the Derivatives forum 2026": the figures themselves
test('imageAlt: the 2026 key figures get their figures', () => {
  const alt = imageAlt(blob(4980808), 'Key figures of the Derivatives forum 2026', 'en');
  assert.match(alt, /1,486 total unique attendees/);
  assert.match(alt, /53 sponsors and partners/);
});

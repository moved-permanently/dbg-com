import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSrc, imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const blob = (id, name = 'x.png') => `${W}/resource/blob/${id}/0000/data/${name}`;
const image = (id) => `${W}/resource/image/${id}/landscape_ratio16x9/1920/1080/aa/bb/Thumbnail.png`;

// order 188: the 15 pictures of the new editorial pages come from DA media, www's resized
// /resource/image/ addresses too
test('imageSrc: the pictures of the order 188 pages come from DA media', () => {
  assert.equal(imageSrc(blob(3861766)), `${DA}/eurex-tc-thx-video-euro-stoxx-50-index.jpg`);
  assert.equal(imageSrc(blob(3214280)), `${DA}/eurex-tc-training-course-1-thumbnail.png`);
  assert.equal(imageSrc(blob(3944432)), `${DA}/eurex-daily-options-dolphins.jpg`);
  assert.equal(imageSrc(image(4166870)), `${DA}/eurex-focus-day-2024-msci-derivatives-thumbnail.jpg`);
  assert.equal(imageSrc(image(4765234)), `${DA}/eurex-focus-day-volatility-2025-thumbnail.jpg`);
});

// www leaves them without alt: the pictures with words get them in their page's language (the
// Taiwanese pages Chinese, the Focus Day pages English); the plain photos stay decorative
test('imageAlt: the order 188 pictures with words get them in the page language', () => {
  assert.equal(imageAlt(blob(2254936), '', 'zh-TW'), '切換到MSCI衍生品的全球發源地');
  assert.equal(imageAlt(blob(2254936), '', 'en'), '');
  assert.match(imageAlt(blob(3861772), '', 'zh-TW'), /^視頻：歐洲STOXX 50期貨/);
  assert.equal(imageAlt(blob(3742208), '', 'en'), 'Focus Day 2023, Part 1: Daily Options');
  assert.equal(imageAlt(image(4166876), '', 'en'), 'Focus Day 2024, Part 2: MSCI Total Return Futures');
  assert.equal(imageAlt(image(4765234), '', 'en'), 'Focus Day Volatility 2025');
  assert.equal(imageAlt(blob(3944432), '', 'en'), '');
  assert.equal(imageAlt(blob(3712000), '', 'en'), '');
});

// www calls the connectivity FAQ's session table "Connectiovity FAQ7" (its file name, misspelt):
// a correction with what the table says, on the new co-location page and the two connectivity pages
test('imageAlt: the connectivity FAQ table gets its words instead of its file name', () => {
  const alt = imageAlt(blob(2445228, 'Connectivity-FAQ7.png'), 'Connectiovity FAQ7', 'en');
  assert.match(alt, /^Order functionality by session type/);
  assert.doesNotMatch(alt, /FAQ7/);
});

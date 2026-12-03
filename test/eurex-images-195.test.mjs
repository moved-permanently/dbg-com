import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSrc, imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const blob = (id, name = 'x.jpg') => `${W}/resource/blob/${id}/0000/data/${name}`;
const image = (id) => `${W}/resource/image/${id}/landscape_ratio16x9/1920/1080/aa/bb/Thumbnail.jpg`;

// order 195: the 16 pictures of the F7 roadshow, the sustainability Focus Day sessions and the
// Derivatives Forum Amsterdam 2023 sessions come from DA media
test('imageSrc: the pictures of the order 195 pages come from DA media', () => {
  assert.equal(imageSrc(blob(121548)), `${DA}/eurex-f7-roadshow-video-screen.jpg`);
  assert.equal(imageSrc(image(3356092)), `${DA}/eurex-fd-sustainability-opening-welcome.jpg`);
  assert.equal(imageSrc(image(3355248)), `${DA}/eurex-fd-sustainability-energy-markets-outlook.jpg`);
  assert.equal(imageSrc(image(3701876)), `${DA}/eurex-forum-amsterdam-2023-keynote-david-feldmann.jpg`);
  assert.equal(imageSrc(blob(3697840)), `${DA}/eurex-forum-amsterdam-2023-save-the-date.jpg`);
});

// their words follow them (the session titles, the film's link, "Save The Date"): decorative
test('imageAlt: the order 195 pictures stay decorative', () => {
  assert.equal(imageAlt(image(3356092), '', 'en'), '');
  assert.equal(imageAlt(blob(3697840), '', 'en'), '');
  assert.equal(imageAlt(blob(121548), '', 'en'), '');
});

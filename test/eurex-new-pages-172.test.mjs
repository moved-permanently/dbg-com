import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref, imageAlt, imageSrc } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const blob = (id, name) => `${W}/resource/blob/${id}/0000/data/${name}`;

// order 172: the last linked Eurex pages nobody had looked at, 21 initiative archive pages
test('rewriteHref: the pages of order 172 are ours', () => {
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/release71`), '/ex-en/support/initiatives/archive/release71');
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/Short-Code-Algo-ID-Upload-GUI`), '/ex-en/support/initiatives/archive/short-code-algo-id-upload-gui');
  // removed on www (order 201): its parent, as our /redirects row
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/transaction-size-limits-tsl-enhancements-`), '/ex-en/support/initiatives/archive');
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/T7-Release-13.1`), '/ex-en/support/initiatives/archive/t7-release-13-1');
});

// www serves Connecting to the exchange under a second address, word for word the same page
test('rewriteHref: Connection fees leads to our Connecting to the exchange page', () => {
  assert.equal(rewriteHref(`${W}/ex-en/technology/connection-fees`), '/ex-en/technology/connecting-to-the-exchange');
});

test('imageAlt: wrong or missing alts of the order 172 timelines get their words', () => {
  assert.match(imageAlt(blob(2815708, 'T7-R10-1-Timeline_new.png'), 'T7 R10.0 Timeline'), /^T7 Release 10\.1 timeline: /);
  assert.match(imageAlt(blob(2929272, 'tsl_timeline.png'), 'dr-test_timeline'), /^TSL enhancements timeline: /);
  assert.match(imageAlt(blob(3720278, 'T7-12-1-Timeline.png'), ''), /^T7 Release 12\.1 timeline: /);
  assert.equal(imageAlt(blob(3242036, 'T7release11.jpg'), ''), 'Readiness video: T7 Release 11.0 Focus Call');
  assert.equal(imageAlt(blob(2624426, 'T7-R10-0-Timeline.jpg'), 'T7 R10.0 Timeline'), 'T7 R10.0 Timeline');
});

test('imageSrc: the images of the order 172 pages come from DA media', () => {
  assert.equal(imageSrc(blob(4157000, 'T7-Release-13-1.png')), `${DA}/eurex-t7-release-13-1-timeline.png`);
  assert.equal(imageSrc(blob(2300900, 'thumbnail.jpg')), `${DA}/eurex-t7-release-9-0-video-thumbnail.jpg`);
});

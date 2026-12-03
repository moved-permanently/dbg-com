import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isVideoFileLink } from '../tools/importer/parsers/eurex-utils.js';

// order 193: a www video card that plays a file (T7 Release 9.0's screencast: <video src=….mp4>)
// became its poster and an "(MP4)" link in the cleanup (order 174), but the card kept only the
// picture: the screencast could not be watched from our page. The link stays in the card's text
test('isVideoFileLink: links to video files', () => {
  assert.equal(isVideoFileLink('https://www.eurex.com/resource/blob/2300896/dd61/data/20201023_T7R90.mp4'), true);
  assert.equal(isVideoFileLink('/resource/blob/1/x/data/clip.MP4?download=1'), true);
  assert.equal(isVideoFileLink('https://www.eurex.com/resource/blob/1/x/data/clip.webm'), true);
});

test('isVideoFileLink: everything else is no video file', () => {
  assert.equal(isVideoFileLink('https://www.eurex.com/resource/blob/1/x/data/factsheet.pdf'), false);
  assert.equal(isVideoFileLink('https://www.youtube.com/watch?v=vjGA9X39ENM'), false);
  assert.equal(isVideoFileLink('https://www.eurex.com/ex-en/find/mp4-guide'), false);
  assert.equal(isVideoFileLink(''), false);
  assert.equal(isVideoFileLink(undefined), false);
});

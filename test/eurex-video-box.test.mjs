import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isVideoBox } from '../tools/importer/transformers/eurex-cleanup.js';

// order 199: Project readiness's Readiness Videos tab holds two videos in .video.teaserStandard
// boxes (a <video> with its poster, no text). The cleanup turned only figure.eurex-video and
// .embedded.video players into their poster and an (MP4) link, so the panel had no text and the
// tab became "Readiness Videos on www.eurex.com". Those boxes are video players too
test('isVideoBox: the classes of www video players', () => {
  assert.equal(isVideoBox('FIGURE', ['eurex-video']), true);
  assert.equal(isVideoBox('DIV', ['embedded', 'video']), true);
  assert.equal(isVideoBox('DIV', ['video', 'teaserStandard']), true);
});

test('isVideoBox: other boxes are none', () => {
  assert.equal(isVideoBox('DIV', ['video-list']), false);
  assert.equal(isVideoBox('DIV', ['teaserStandard']), false);
  assert.equal(isVideoBox('DIV', ['video']), false);
  assert.equal(isVideoBox('DIV', []), false);
  assert.equal(isVideoBox('FIGURE', ['dbx-picture']), false);
});

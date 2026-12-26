import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sizeFromAttributes, tallestRatio, VIDEO_SIZE, copyMarginTop, slideIndexAt,
} from '../blocks/stage/stage-core.js';

/*
 * order 211: the homepage stage's height. On www the media box is only capped at 100vh - 190px;
 * its height is the slide's, and the tallest slide's picture at its natural ratio sets the row
 * (994 x 1013: 3500 x 2472 -> 993 x 0.706 = 701; ours was 823). The block reads the ratio from
 * the pictures' width and height attributes (no layout shift), a video slide counts as 16:9.
 */
test('sizeFromAttributes: a picture\'s size from its width and height attributes', () => {
  assert.deepEqual(sizeFromAttributes('1920', '1080'), { width: 1920, height: 1080 });
  assert.deepEqual(sizeFromAttributes(1278, 560), { width: 1278, height: 560 });
  assert.equal(sizeFromAttributes(null, '1080'), null);
  assert.equal(sizeFromAttributes('', ''), null);
  assert.equal(sizeFromAttributes('0', '560'), null);
  assert.equal(sizeFromAttributes('auto', '560'), null);
});

test('tallestRatio: the slide whose picture is tallest for its width; a video is 16:9', () => {
  assert.deepEqual(VIDEO_SIZE, { width: 16, height: 9 });
  const www = [{ width: 1920, height: 1080 }, { width: 3500, height: 2472 }, { width: 1000, height: 644 }, 'video'];
  assert.deepEqual(tallestRatio(www), { width: 3500, height: 2472 });
  // the group homepage of today: three 1280 x 560 pictures, a 1920 x 1080 one and a video
  assert.deepEqual(tallestRatio([{ width: 1280, height: 560 }, { width: 1278, height: 560 }, 'video']), VIDEO_SIZE);
  assert.deepEqual(tallestRatio([{ width: 1280, height: 560 }, null, { width: 1000, height: 644 }]), { width: 1000, height: 644 });
  // slides without a usable size do not count; none at all: no ratio (the CSS keeps its own height)
  assert.equal(tallestRatio([null, undefined]), null);
  assert.equal(tallestRatio([]), null);
});

/*
 * the copy fit (source chunk 11): when the copy laid over the picture does not fit below its
 * default top margin, the top margin becomes max(boxHeight - copyHeight - marginBottom, 10px).
 * In Ben's 994 window the headline stood 10 px under the stage top though the copy had room for
 * www's 100 px: the fit had run while the section was still hidden (box height 0). Below 769 the
 * copy sits under the picture and is never fitted.
 */
test('copyMarginTop: the fitted top margin, or none when the copy fits', () => {
  const at994 = {
    overlay: true, boxHeight: 701.3, copyHeight: 168, marginTop: 100, marginBottom: 90,
  };
  assert.equal(copyMarginTop(at994), null);
  assert.equal(copyMarginTop({ ...at994, boxHeight: 330 }), '72px');
  assert.equal(copyMarginTop({ ...at994, boxHeight: 200 }), '10px');
  // a hidden section (box height 0) is not measured
  assert.equal(copyMarginTop({ ...at994, boxHeight: 0 }), null);
  // the copy under the picture (below 769) keeps its margin, also when rounding says 0.4 px short
  assert.equal(copyMarginTop({ ...at994, overlay: false, boxHeight: 357.6, copyHeight: 168, marginTop: 20, marginBottom: 70 }), null);
  // half a pixel of rounding is not a misfit
  assert.equal(copyMarginTop({ ...at994, boxHeight: 357.6 }), null);
  assert.equal(copyMarginTop({ ...at994, boxHeight: 356 }), '98px');
});

test('slideIndexAt: the slide a scroll position shows, for keeping it aligned on resize', () => {
  assert.equal(slideIndexAt(0, 993, 6), 0);
  assert.equal(slideIndexAt(1986, 993, 6), 2);
  assert.equal(slideIndexAt(1990, 993, 6), 2);
  assert.equal(slideIndexAt(99999, 993, 6), 5);
  assert.equal(slideIndexAt(-20, 993, 6), 0);
  assert.equal(slideIndexAt(500, 0, 6), 0);
});

// a demo branch edits the .stage .stage-slide rule by its line number (line 28): the rule starts at
// line 24 and keeps its lines, a branch may add declarations below line 27
test('stage.css: the .stage .stage-slide rule starts at line 24 and keeps its lines', () => {
  const lines = readFileSync(new URL('../blocks/stage/stage.css', import.meta.url), 'utf8').split('\n');
  assert.deepEqual(lines.slice(23, 27), [
    '.stage .stage-slide {',
    '  position: relative;',
    '  flex: 0 0 100%;',
    '  scroll-snap-align: start;',
  ]);
  assert.ok(lines.slice(27, lines.indexOf('}', 27)).includes('  background-color: #f5f5f5;'));
});

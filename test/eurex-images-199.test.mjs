import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSrc, imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const CM = 'https://www.cashmarket.deutsche-boerse.com/resource/blob';

// order 199: Project readiness's Readiness Videos posters (on cashmarket.deutsche-boerse.com) come
// from DA media; each is followed by its film's (MP4) link, so they stay decorative
test('imageSrc: the Project readiness video posters come from DA media', () => {
  assert.equal(imageSrc(`${CM}/5045812/402b2f5b50a56359d3f85a13d34811e2/data/focuscall-webgui-thump.png`), `${DA}/eurex-project-readiness-web-gui-focus-call.png`);
  assert.equal(imageSrc(`${CM}/5045820/5ec96ccf7cc65e7a50d84cfb1719100d/data/focuscall-focuscall-webgui-qa-thump.png`), `${DA}/eurex-project-readiness-web-gui-focus-call-q-a.png`);
  assert.equal(imageAlt(`${CM}/5045812/x/data/focuscall-webgui-thump.png`, '', 'en'), '');
});

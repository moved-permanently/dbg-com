/* order 175: a "small natural" lightbox picture keeps its shape before the file arrives. The
   variant's aspect-ratio: auto overrode the ratio the browser takes from the img's width and
   height attributes, so the lazy picture was 0 px high, then 169 px at 390: the text beside it
   and everything below moved (CLS 0.185 on /dbg-en/about-us/deutsche-boerse-group/purpose).
   The block sets "auto W / H" from the attributes: the file's own ratio once loaded, the
   attributes' before. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naturalRatio } from '../blocks/lightbox-image/lightbox-image.js';

test('naturalRatio: "auto W / H" from the width and height attributes; nothing without both', () => {
  assert.equal(naturalRatio({ width: '1920', height: '1080' }), 'auto 1920 / 1080');
  assert.equal(naturalRatio({ width: '346', height: '520' }), 'auto 346 / 520');
  assert.equal(naturalRatio({ width: '1920', height: '' }), '');
  assert.equal(naturalRatio({ width: '0', height: '10' }), '');
  assert.equal(naturalRatio({ width: 'auto', height: '10' }), '');
  assert.equal(naturalRatio({}), '');
});

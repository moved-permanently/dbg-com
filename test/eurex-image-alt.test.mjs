import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W199 = 'https://www.eurex.com/resource/blob/2264094/9879b9518763ed281cc146c79bf55057/data/W199_zero-hassle.png';

// order 163: www links its reference data API banner with alt="" and no text (axe link-name on
// Product parameter files); a picture www leaves without alt gets the words it shows
test('imageAlt: a www picture without alt that we know gets its text', () => {
  assert.equal(imageAlt(W199, ''), 'One interface. Gigs of info. Zero hassle. Meet the new and free Eurex public reference data API.');
  assert.equal(imageAlt(W199, '  '), 'One interface. Gigs of info. Zero hassle. Meet the new and free Eurex public reference data API.');
  assert.equal(imageAlt(W199), 'One interface. Gigs of info. Zero hassle. Meet the new and free Eurex public reference data API.');
});

test('imageAlt: www alt text is kept; other pictures without alt stay decorative', () => {
  assert.equal(imageAlt(W199, 'Reference data API'), 'Reference data API');
  assert.equal(imageAlt('https://www.eurex.com/resource/blob/1234567/abc/data/x.png', ''), '');
  assert.equal(imageAlt('', null), '');
});

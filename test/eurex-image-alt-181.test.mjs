import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const blob = (id, name) => `${W}/resource/blob/${id}/0000/data/${name}`;
const PLACEHOLDER_DE = 'Dies ist ein eingebettetes Bild';

// order 181: www's German placeholder ("This is an embedded image") on nine pictures of English
// pages is no description either; nine diagrams, charts and tables get their words
test('imageAlt: the German placeholder is a placeholder', () => {
  assert.equal(imageAlt(blob(9999997, 'x.png'), PLACEHOLDER_DE), '');
  assert.equal(imageAlt(blob(9999997, 'x.png'), 'dies ist ein eingebettetes bild'), '');
  assert.equal(imageAlt(blob(9999997, 'x.png'), 'Dies ist ein eingebettetes Bild der Börse'), 'Dies ist ein eingebettetes Bild der Börse');
});

test('imageAlt: the nine pictures behind the German placeholder get their words', () => {
  const words = {
    3960846: /^Eurex execution mechanisms/,
    4244984: /^Eurex trading phases and hours/,
    5334130: /^FLEX trading process in four steps/,
    2262818: /^Eurex trading hours for select liquid futures/,
    3021820: /^Eurex Repo average outstanding volume/,
    3040002: /^Eurex Repo in October 2026/,
    2264234: /^Eurex corporate structure/,
    4023562: /^Static volatility thresholds per TSL product group/,
    4023560: /^Static and dynamic volatility interruption ranges/,
  };
  Object.entries(words).forEach(([id, re]) => assert.match(imageAlt(blob(id, 'image.png'), PLACEHOLDER_DE), re, id));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quoteCells } from '../tools/importer/lib/quote-row.js';

// order 178: a www blockquote becomes a row of the columns (quote) block, picture | quote text.
// M7 Auction's two customer quotes have no portrait: the empty picture cell took half the row,
// so each quote ran 281 px wide (www 710) and the page grew by about 600 px at 1280. A quote
// without a picture is a row of one cell.
test('quoteCells: a quote with a portrait keeps picture and text', () => {
  assert.deepEqual(quoteCells({ picture: 'P', text: 'T' }), ['P', 'T']);
});

test('quoteCells: a quote without a picture is one cell', () => {
  assert.deepEqual(quoteCells({ picture: null, text: 'T' }), ['T']);
  assert.deepEqual(quoteCells({ text: 'T' }), ['T']);
});

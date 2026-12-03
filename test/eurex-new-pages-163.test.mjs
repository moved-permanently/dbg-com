import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref } from '../tools/importer/transformers/eurex-cleanup.js';

// order 163: the next 30 www pages our live pages link to are ours, English and German
test('rewriteHref: the new pages of order 163 are ours', () => {
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/support/initiatives/initiatives-lifecycle'), '/ex-en/support/initiatives/initiatives-lifecycle');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/markets/idx/stx/stoxx-europe-600'), '/ex-en/markets/idx/stx/stoxx-europe-600');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/data/statistics/market-statistics-online'), '/ex-en/data/statistics/market-statistics-online');
  assert.equal(rewriteHref('https://www.eurex.com/ex-de/datenschutz'), '/ex-de/datenschutz');
  assert.equal(rewriteHref('https://www.eurex.com/ex-de/ressourcen/ueber-uns/das-unternehmen/die-boerse'), '/ex-de/ressourcen/ueber-uns/das-unternehmen/die-boerse');
});

test('rewriteHref: download lists and pages left out of order 163 stay on www', () => {
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/data/clearing-files/Haircut-and-adjusted-exchange-rate'), 'https://www.eurex.com/ex-en/data/clearing-files/Haircut-and-adjusted-exchange-rate');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products'), 'https://www.eurex.com/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products');
});

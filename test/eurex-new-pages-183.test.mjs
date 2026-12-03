import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';

// order 183: the German twins www names for our English pages that we did not have: the five MSCI
// pages (ESG, country, factor, regional, sector; www's German folder is msc, the English msci)
test('rewriteHref: the German MSCI twins of order 183 are ours', () => {
  ['esg', 'country', 'factor', 'regional', 'sektor'].forEach((p) => {
    assert.equal(rewriteHref(`${W}/ex-de/maerkte/idx/msc/${p}`), `/ex-de/maerkte/idx/msc/${p}`);
  });
});

// their English twins were ours already (order 160)
test('rewriteHref: the English MSCI pages stay ours', () => {
  ['esg', 'country', 'factor', 'regional', 'sector'].forEach((p) => {
    assert.equal(rewriteHref(`${W}/ex-en/markets/idx/msci/${p}`), `/ex-en/markets/idx/msci/${p}`);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twinHref } from '../tools/importer/transformers/eurex-cleanup.js';

// order 187: www's German MSCI hub links the English MSCI lists; since order 183 we have their
// German twins and the live hub links those, so a re-import must not bring the English links back
test('twinHref: on a German page a link to an English MSCI list leads to its German twin', () => {
  assert.equal(twinHref('/ex-en/markets/idx/msci/esg', 'de'), '/ex-de/maerkte/idx/msc/esg');
  assert.equal(twinHref('/ex-en/markets/idx/msci/country', 'de'), '/ex-de/maerkte/idx/msc/country');
  assert.equal(twinHref('/ex-en/markets/idx/msci/factor', 'de'), '/ex-de/maerkte/idx/msc/factor');
  assert.equal(twinHref('/ex-en/markets/idx/msci/regional', 'de'), '/ex-de/maerkte/idx/msc/regional');
  assert.equal(twinHref('/ex-en/markets/idx/msci/sector', 'de'), '/ex-de/maerkte/idx/msc/sektor');
  assert.equal(twinHref('/ex-en/markets/idx/msci/esg#products', 'de'), '/ex-de/maerkte/idx/msc/esg#products');
});

test('twinHref: English pages, other links and the language switch stay as they are', () => {
  assert.equal(twinHref('/ex-en/markets/idx/msci/esg', 'en'), '/ex-en/markets/idx/msci/esg');
  assert.equal(twinHref('/ex-en/markets/idx/msci/esg'), '/ex-en/markets/idx/msci/esg');
  assert.equal(twinHref('/ex-en', 'de'), '/ex-en');
  assert.equal(twinHref('/ex-en/markets/did/eqt-idx-div-fut', 'de'), '/ex-en/markets/did/eqt-idx-div-fut');
  assert.equal(twinHref('https://www.eurex.com/ex-en/markets/idx/msci/esg/MSCI-World-Index-Futures-1', 'de'), 'https://www.eurex.com/ex-en/markets/idx/msci/esg/MSCI-World-Index-Futures-1');
  assert.equal(twinHref('mailto:x@eurex.com', 'de'), 'mailto:x@eurex.com');
  assert.equal(twinHref(null, 'de'), null);
});

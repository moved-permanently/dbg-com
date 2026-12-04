import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';

// order 169: the next 30 www pages our live pages link to are ours, English and German
test('rewriteHref: the new pages of order 169 are ours', () => {
  assert.equal(rewriteHref(`${W}/ex-en/imprint`), '/ex-en/imprint');
  assert.equal(rewriteHref(`${W}/ex-de/impressum`), '/ex-de/impressum');
  assert.equal(rewriteHref(`${W}/ex-de/maerkte/int/fix/staatsanleihen`), '/ex-de/maerkte/int/fix/staatsanleihen');
  assert.equal(rewriteHref(`${W}/ex-en/markets/fx/The-best-of-both-worlds-in-FX`), '/ex-en/markets/fx/the-best-of-both-worlds-in-fx');
  // removed on www (order 201): its parent, as our /redirects row
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/Next-Generation-ETD-Contracts`), '/ex-en/support/initiatives/archive');
  assert.equal(rewriteHref(`${W}/ex-de/maerkte/int/mon/euribor`), '/ex-de/maerkte/int/mon/euribor');
});

// a page path on Edge Delivery is lowercase without dots: RRS 1.1 gets one, as T7 Release 14.0 did
// www removed it since (order 201): a link to it goes to its parent, as our /redirects row
test('rewriteHref: RRS 1.1, removed on www, goes to its parent', () => {
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/Regulatory-Reporting-Solution-RRS-1.1-for-non-MiFIR-firms`), '/ex-en/support/initiatives/archive');
});

// (Release 7.1, next in line in 169, is ours since order 172)
test('rewriteHref: forms, widgets and lists of order 169 stay on www', () => {
  [
    '/ex-en/markets/int/credit-index-futures/download-center-cif-form',
    '/ex-en/markets/idx/trf/-The-expanding-universe-of-Total-Return-Futures-',
    '/ex-de/ressourcen/kontakte-de/regionale-sales-kontakte/buyside',
    '/ex-en/markets/eurex-repo/repo-circulars',
    '/ex-de/maerkte/idx/vse/atx',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), `${W}${p}`));
});

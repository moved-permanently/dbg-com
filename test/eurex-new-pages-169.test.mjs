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
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/Next-Generation-ETD-Contracts`), '/ex-en/support/initiatives/archive/next-generation-etd-contracts');
  assert.equal(rewriteHref(`${W}/ex-de/maerkte/int/mon/euribor`), '/ex-de/maerkte/int/mon/euribor');
});

// a page path on Edge Delivery is lowercase without dots: RRS 1.1 gets one, as T7 Release 14.0 did
test('rewriteHref: RRS 1.1 under a path Edge Delivery can serve', () => {
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/Regulatory-Reporting-Solution-RRS-1.1-for-non-MiFIR-firms`), '/ex-en/support/initiatives/archive/regulatory-reporting-solution-rrs-1-1-for-non-mifir-firms');
});

test('rewriteHref: forms, widgets, lists and the next in line of order 169 stay on www', () => {
  [
    '/ex-en/markets/int/credit-index-futures/download-center-cif-form',
    '/ex-en/markets/idx/trf/-The-expanding-universe-of-Total-Return-Futures-',
    '/ex-de/ressourcen/kontakte-de/regionale-sales-kontakte/buyside',
    '/ex-en/markets/eurex-repo/repo-circulars',
    '/ex-de/maerkte/idx/vse/atx',
    '/ex-en/support/initiatives/archive/release71',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), `${W}${p}`));
});

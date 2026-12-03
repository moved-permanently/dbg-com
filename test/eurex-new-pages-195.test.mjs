import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';

// order 195: the last editorial candidates of the order 187 coverage that are pages: the Help page,
// the F7 roadshow, the sustainability Focus Day sessions and Derivatives Forum Amsterdam 2023
test('rewriteHref: the pages of order 195 are ours', () => {
  [
    '/ex-en/help', '/ex-en/support/f7/f7-roadshow',
    '/ex-en/find/about-us/sustainability/fd-session-sustainability',
    '/ex-en/find/forum/amsterdam-2023', '/ex-en/find/forum/amsterdam-2023/sessions',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), p));
});

// what the fetch showed is no page of ours: error pages, the emergency ticker lists, a filter list,
// an address list www fills by script, an empty page, a sign-up download and a report download
test('rewriteHref: the order 195 candidates that are no pages stay on www', () => {
  [
    '/ex-en/markets/eurex-repo/repo-circulars',
    '/ex-en/trade/eurex-t7-entry-services/t7-entry-service-via-email',
    '/ex-en/trade/production-newsboard/emergency-ticker',
    '/ex-en/trade/production-newsboard/emergency-notification',
    '/ex-en/markets/etf-etc/credit-market-snapshot',
    '/ex-de/ressourcen/kontakte-de/regionale-sales-kontakte/buyside',
    '/ex-en/trade/margin-calculators/updates',
    '/ex-en/trade/market-models/eurex-enlight/download-center-eurex-market-functionalities-strategy-book',
    '/ex-en/markets/fx/FX-survey-report-2024',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), `${W}${p}`));
});

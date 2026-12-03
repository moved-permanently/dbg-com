import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';

// order 193: the rest of the Derivatives Forum from the order 187 coverage, 13 editorial pages
// (event pages, reports and session recordings, 2022 to 2026)
test('rewriteHref: the forum pages of order 193 are ours', () => {
  [
    '/ex-en/find/forum/amsterdam-2022', '/ex-en/find/forum/frankfurt-2023/report-dff-2023',
    '/ex-en/find/forum/frankfurt-2023', '/ex-en/find/forum/frankfurt-2023/sessions-dff2023',
    '/ex-en/find/forum/frankfurt-2024', '/ex-en/find/forum/frankfurt-2024/sessions-dff2024',
    '/ex-en/find/forum/amsterdam-2024', '/ex-en/find/forum/amsterdam-2024/sessions',
    '/ex-en/find/forum/frankfurt-2025', '/ex-en/find/forum/amsterdam-2025', '/ex-en/find/forum/madrid-25',
    '/ex-en/find/forum/frankfurt-2026', '/ex-en/find/forum/frankfurt-2026/sessions-dff2026',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), p));
});

// what the fetch showed is no page of ours: the sign-up forms for recordings and the whitepaper, an
// error page, and the two Amsterdam 2023 pages www did not answer (504)
test('rewriteHref: the order 193 forum candidates that are no pages stay on www', () => {
  [
    '/ex-en/find/forum/frankfurt-2025/dff-2024-form-sessions',
    '/ex-en/find/forum/amsterdam-2025/dfa-2025-recorded-sesions',
    '/ex-en/find/forum/frankfurt-2026/dff-2026-whitepaper',
    '/ex-en/find/forum/frankfurt-2026/dff-2026-form-sessions',
    '/ex-en/find/forum/derivatives-insights-asia-2026',
    '/ex-en/find/forum/amsterdam-2023', '/ex-en/find/forum/amsterdam-2023/sessions',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), `${W}${p}`));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref, imageAlt, imageSrc } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const blob = (id, name) => `${W}/resource/blob/${id}/0000/data/${name}`;

// order 174: the next list, the www pages our pages from 165 to 172 link to
test('rewriteHref: the pages of order 174 are ours', () => {
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/archive/member-section-release-march2024`), '/ex-en/support/initiatives/archive/member-section-release-march2024');
  assert.equal(rewriteHref(`${W}/ex-en/find/tc/products/dax`), '/ex-en/find/tc/products/dax');
  assert.equal(rewriteHref(`${W}/ex-en/trade/trading-hours/thx`), '/ex-en/trade/trading-hours/thx');
  assert.equal(rewriteHref(`${W}/ex-en/markets/int/mon/euribor-derivatives/euribor`), '/ex-en/markets/int/mon/euribor-derivatives/euribor');
});

// www serves our simulation calendar (order 169) under a second address, word for word
test('rewriteHref: the second simulation calendar address leads to ours', () => {
  assert.equal(rewriteHref(`${W}/ex-en/support/initiatives/simulation-calendar`), '/ex-en/technology/simulation-calendar');
});

// www answers /ex-en/clear with a 301 to /ec-en/, the Eurex Clearing site (as the order 2 test says)
test('rewriteHref: Clear stays on www, it leads to the Eurex Clearing site', () => {
  assert.equal(rewriteHref(`${W}/ex-en/clear`), `${W}/ex-en/clear`);
  assert.equal(imageSrc(blob(5668142, 'Hybrid-CCP-Bridge.jpg')), blob(5668142, 'Hybrid-CCP-Bridge.jpg'));
});

test('rewriteHref: forms, apps, widgets and lists of order 174 stay on www', () => {
  [
    '/ex-en/find/newsletter-subscription', '/ex-en/find/subscriptions', '/ex-en/trade/trading-calendar',
    '/ex-en/support/information-channels/service-status', '/ex-en/trade/production-newsboard',
    '/ex-en/data/statistics/trading-statistics', '/ex-en/markets/idx/country/vse/atx',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), `${W}${p}`));
});

test('imageAlt: "UNTITLED" is a placeholder; the Member Section timelines get their words', () => {
  assert.equal(imageAlt(blob(9999998, 'x.jpg'), 'UNTITLED'), '');
  assert.match(imageAlt(blob(2418464, 'Timeline.jpg'), 'UNTITLED'), /^Member Section 2\.0 timeline/);
  assert.match(imageAlt(blob(2865496, 'MS-2-7-timeline.jpg'), 'MS 2.3 timeline'), /^Member Section Release 2\.7 timeline/);
  assert.match(imageAlt(blob(3479184, '2FA-01-01.png'), '2FA-01-01'), /^Two-factor authentication timeline/);
});

test('imageSrc: the images of the order 174 pages come from DA media', () => {
  assert.equal(imageSrc(blob(2418464, 'Timeline.jpg')), `${DA}/eurex-member-section-2-0-timeline.jpg`);
  assert.equal(imageSrc(blob(2711564, 'API-Hub_thumbnail.png')), `${DA}/eurex-member-section-2-3-api-hub-thumbnail.jpg`);
});

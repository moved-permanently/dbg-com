import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref, imageSrc, imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';

// order 165: the next 30 www pages our live pages link to are ours, English and German
test('rewriteHref: the new pages of order 165 are ours', () => {
  assert.equal(rewriteHref(`${W}/ex-en/markets/vol/macro-events`), '/ex-en/markets/vol/macro-events');
  assert.equal(rewriteHref(`${W}/ex-en/markets/idx/stx/sectors/esf`), '/ex-en/markets/idx/stx/sectors/esf');
  assert.equal(rewriteHref(`${W}/ex-de/maerkte/idx/stx/sio`), '/ex-de/maerkte/idx/stx/sio');
  assert.equal(rewriteHref(`${W}/ex-en/privacy-notice`), '/ex-en/privacy-notice');
  assert.equal(rewriteHref(`${W}/ex-de/disclaimer`), '/ex-de/disclaimer');
  assert.equal(rewriteHref(`${W}/ex-de/handel/margin-calculators/eurexotc-clear-prisma-margin-calculator/prisma-online-margin-calculator`), '/ex-de/handel/margin-calculators/eurexotc-clear-prisma-margin-calculator/prisma-online-margin-calculator');
});

test('rewriteHref: pages left out of order 165 stay on www', () => {
  assert.equal(rewriteHref(`${W}/ex-en/markets/vol/vstoxx/vstoxx-podcast`), `${W}/ex-en/markets/vol/vstoxx/vstoxx-podcast`);
  assert.equal(rewriteHref(`${W}/ex-en/sitemap`), `${W}/ex-en/sitemap`);
  assert.equal(rewriteHref(`${W}/ex-en/imprint`), `${W}/ex-en/imprint`);
  assert.equal(rewriteHref(`${W}/ex-en/markets/idx/country/hex`), `${W}/ex-en/markets/idx/country/hex`);
});

test('imageSrc: the images of the order 165 pages come from DA media', () => {
  assert.equal(imageSrc(`${W}/resource/blob/3909794/25df9b483597c89dc1d8bd70e8b7c711/data/FTSE-EPRA-Dynamic-Cactus.jpg`), `${DA}/eurex-ftse-epra-dynamic-cactus.jpg`);
  assert.equal(imageSrc(`${W}/resource/blob/127250/0a66ce78fcb852c88043b0494dcdbc70/data/Idco_logo4c_132px.jpg`), `${DA}/eurex-factset-logo.jpg`);
});

// www's placeholder alts ("Picture1", "This is an embedded image") name nothing: the FTSE
// partnership page's mail link had only "This is an embedded image" as its name
test('imageAlt: a placeholder alt counts as none; known pictures get their words', () => {
  const btn = `${W}/resource/blob/3833144/1bc74c7e3f8cfa5f35ef3711450087ec/data/request-information-button.png`;
  assert.equal(imageAlt(btn, 'This is an embedded image'), 'Request more information now');
  assert.equal(imageAlt(`${W}/resource/blob/127250/0a66ce78fcb852c88043b0494dcdbc70/data/Idco_logo4c_132px.jpg`, ''), 'FactSet');
  assert.equal(imageAlt(`${W}/resource/blob/9999999/abc/data/x.png`, 'Picture1'), '');
  assert.equal(imageAlt(`${W}/resource/blob/9999999/abc/data/x.png`, 'Grafik 3'), '');
  assert.equal(imageAlt(`${W}/resource/blob/9999999/abc/data/x.png`, 'T7 9.1 timeline'), 'T7 9.1 timeline');
});

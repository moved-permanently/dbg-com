import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageAlt, imageSrc } from '../tools/importer/transformers/eurex-cleanup.js';

const blob = (id, name) => `https://www.eurex.com/resource/blob/${id}/0000/data/${name}`;

// order 169 new pages: www's alt is wrong for some pictures (the due diligence timeline is called
// "Mandatory Interface Encryption timeline -01", two timelines "dr-test_timeline"); a correction
// we wrote wins over it, other www alts stay
test('imageAlt: a corrected alt wins over a wrong one from www', () => {
  assert.match(imageAlt(blob(3813264, 'DDQ-timeline-01.png'), 'Mandatory Interface Encryption timeline -01'), /^Annual DDQ timeline: /);
  assert.match(imageAlt(blob(2781128, 'MIFIR_timeline.png'), 'dr-test_timeline'), /^RRS 1\.1 timeline: /);
  assert.match(imageAlt(blob(2779802, 'EURO-STOXX-TRF_timeline.png'), 'dr-test_timeline'), /^Transition timeline/);
  assert.match(imageAlt(blob(3527458, 'Buy-side.png'), 'Buy-side'), /^Buy-side trading disclosure timeline: /);
  assert.equal(imageAlt(blob(2556716, 'switches-timeline.jpg'), 'New market data and order entry switches timeline'), 'New market data and order entry switches timeline');
});

test('imageAlt: the diagrams of the order 169 pages without alt get their words', () => {
  assert.match(imageAlt(blob(2284116, 'W30_CTD1_rgro.png'), ''), /^New CTD basket \(DE \+ FR\)/);
  assert.match(imageAlt(blob(2284114, 'W31_account-set-up_gro.png'), ''), /^Account set-up: /);
  assert.match(imageAlt(blob(2254506, 'W49_trading-phases-TC.png'), '', 'zh-TW'), /交易時段/);
  assert.match(imageAlt(blob(3529170, 'coverfeecode.jpg'), ''), /^Readiness video: /);
  assert.equal(imageAlt(blob(4197630, 'Thumbnail-Part-1.jpg'), ''), '');
});

test('imageSrc: the images of the order 169 pages come from DA media', () => {
  assert.equal(imageSrc(blob(2553638, 'Maledives.jpg')), 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media/eurex-fx-maledives.jpg');
  assert.equal(imageSrc(blob(2781128, 'MIFIR_timeline.png')), 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media/eurex-rrs-1-1-timeline.png');
});

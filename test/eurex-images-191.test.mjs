import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSrc, imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const blob = (id, name = 'x.png') => `${W}/resource/blob/${id}/0000/data/${name}`;
const image = (id) => `${W}/resource/image/${id}/landscape_ratio16x9/1920/1080/aa/bb/Thumbnail.png`;

// order 191: the 83 pictures of the Korean, archive and Derivatives Forum pages come from DA media
test('imageSrc: the pictures of the order 191 pages come from DA media', () => {
  assert.equal(imageSrc(blob(2255772)), `${DA}/eurex-kr-w49-trading-phases-ko.png`);
  assert.equal(imageSrc(blob(4230100)), `${DA}/eurex-kr-stoxx-webcast-magnificent-european-equities.jpg`);
  assert.equal(imageSrc(blob(132308)), `${DA}/eurex-archive-timeline-t7release6.png`);
  assert.equal(imageSrc(blob(123592)), `${DA}/eurex-archive-timeline-t7release6-1.png`);
  assert.equal(imageSrc(image(2605338)), `${DA}/eurex-forum-2021-interview-with-thomas-book.jpg`);
  assert.equal(imageSrc(image(3150900)), `${DA}/eurex-forum-2022-panel-worldscollide.jpg`);
  assert.equal(imageSrc(image(3300206)), `${DA}/eurex-forum-amsterdam-2022-panel-cross-asset.jpg`);
  assert.equal(imageSrc(blob(2596140)), `${DA}/eurex-forum-2021-button-watch-the-recording.png`);
});

// www leaves them without alt: the pictures with words get them (the Korean trading phases in
// Korean, the release timelines, forum streams, sponsor logos and the two picture buttons in
// English); the session thumbnails, followed by their titles, and the photos stay decorative
test('imageAlt: the order 191 pictures with words get them in the page language', () => {
  assert.match(imageAlt(blob(2255772), '', 'ko-KR'), /^유렉스 거래 단계/);
  assert.equal(imageAlt(blob(2255772), '', 'en'), '');
  assert.match(imageAlt(blob(132308), '', 'en'), /^T7 Release 6\.0 timeline/);
  assert.match(imageAlt(blob(123592), '', 'en'), /^T7 Release 6\.1 timeline/);
  assert.match(imageAlt(blob(1742276), '', 'en'), /Stream 5: Ecology & finance/);
  assert.match(imageAlt(blob(1741838), '', 'en'), /^Sponsors of the Derivatives Forum Frankfurt 2020/);
  assert.match(imageAlt(blob(2410686), '', 'en'), /Goldman Sachs/);
  assert.equal(imageAlt(blob(2426638), '', 'en'), 'Download the whitepaper');
  assert.equal(imageAlt(blob(2596140), '', 'en'), 'Watch the recording');
  assert.equal(imageAlt(image(2605338), '', 'en'), '');
  assert.equal(imageAlt(blob(4230100), '', 'ko-KR'), '');
  assert.equal(imageAlt(blob(2610046), '', 'en'), '');
});

// the archive's Release 6.0 page shows a picture from www.deutsche-boerse.com: a DA copy too
test('imageSrc: the Release 6.0 roadmap teaser from deutsche-boerse.com comes from DA media', () => {
  assert.equal(
    imageSrc('https://www.deutsche-boerse.com/resource/blob/122976/6a48d55d7f8feb3f96d6951613157e8b/data/eurex01_en_330x200.jpg'),
    `${DA}/eurex-archive-roadmap-workshop-eurex.jpg`,
  );
});

// www's English words for the DAX price chart stay on the English pages; the Korean and the
// Taiwanese DAX pages get them in their own language
test('imageAlt: the DAX price chart in Korean and Chinese on the Korean and Taiwanese pages', () => {
  const own = 'Chart with historical dax price movements';
  assert.equal(imageAlt(blob(2260722), own, 'ko-KR'), 'DAX 지수의 과거 가격 추이 차트');
  assert.equal(imageAlt(blob(2260722), own, 'zh-TW'), 'DAX指數歷史價格走勢圖');
  assert.equal(imageAlt(blob(2260722), own, 'en'), own);
});

// www calls the 2021 forum's stream list "Streams_Derivatives Forum" (its file name)
test('imageAlt: the 2021 forum streams get their words instead of the file name', () => {
  const alt = imageAlt(blob(2352496), 'Streams_Derivatives Forum', 'en');
  assert.match(alt, /Markets & Regulation/);
  assert.match(alt, /Responsible Investing/);
  assert.doesNotMatch(alt, /_/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articleTemplate } from '../tools/importer/lib/pagemeta.js';

// order 148: www's article labels (p.p--heading-2 in the text of explainers and insights) are
// paragraphs, so their margin is 1em of their 30 / 28 px (30 / 28 px); the importer writes them as
// h2, whose margin is 0.83em (24.9 / 23.24 px). The article pages get the template article (a body
// class) so their text h2 take the paragraph margin; their real www h2 sit in boxes and accordions.
// articleTemplate gives the template for a page path, or '' (other pages keep what they have).
test('articleTemplate: explainers and insights, German and English', () => {
  [
    '/dbg-de/media/news-stories/explainers/digitale-emission-3719936',
    '/dbg-en/media/news-stories/explainers/spotlight/digital-issuance-3719888',
    '/dbg-de/media/news-stories/news-stories-insights/insights-engagement-de/social-days-wie-unsere-globalen-teams-gesellschaftliches-engagement-mit-leben-f-llen-5602768',
    '/dbg-en/media/news-stories/news-stories-insights/insights-horizon2026-en/horizon-2026-our-strategy-3717416',
  ].forEach((p) => assert.equal(articleTemplate(p), 'article', p));
});

test('articleTemplate: the list pages, releases and other pages are no articles', () => {
  [
    '/dbg-de/media/news-stories/explainers',
    '/dbg-en/media/news-stories/news-stories-insights',
    '/dbg-de/media/news-stories/media-releases/august-2026-figures-at-eurex-5547224',
    '/dbg-en/media/news-stories/press-releases/october-2026-figures-at-eurex-5692332',
    '/dbg-de/investor-relations/finanzberichte/archiv-ueberlick',
    '',
  ].forEach((p) => assert.equal(articleTemplate(p), '', p));
  assert.equal(articleTemplate(), '');
});

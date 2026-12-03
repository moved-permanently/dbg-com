import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repairHref } from '../tools/importer/transformers/eurex-cleanup.js';

// order 172: www's EURO STOXX 50 TRF transition page links client.services@eurex.com to "http:"
// (Lighthouse crawlable-anchors); a link without an address whose text is a mail address mails it
test('repairHref: an empty address with a mail address as its text becomes a mail link', () => {
  assert.equal(repairHref('http:', 'client.services@eurex.com'), 'mailto:client.services@eurex.com');
  assert.equal(repairHref('https://', ' client.services@eurex.com '), 'mailto:client.services@eurex.com');
  assert.equal(repairHref('', 'info@eurex.com'), 'mailto:info@eurex.com');
});

test('repairHref: every other link stays as it is', () => {
  assert.equal(repairHref('mailto:a@b.com', 'a@b.com'), 'mailto:a@b.com');
  assert.equal(repairHref('https://www.eurex.com/ex-en', 'client.services@eurex.com'), 'https://www.eurex.com/ex-en');
  assert.equal(repairHref('http:', 'Contact us'), 'http:');
  assert.equal(repairHref('#', 'Top'), '#');
});

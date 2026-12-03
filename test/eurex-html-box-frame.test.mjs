import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxFrame } from '../tools/importer/transformers/eurex-cleanup.js';

// order 193: Frankfurt 2024's and 2025's agenda is a frame in a custom HTML box (the event agency's
// agenda page, 2,902 px high); the cleanup drops custom boxes with their frames, so the pages lost
// their agenda and its heading (55 % shorter than www). A box that only frames a page gives an
// Embed (social) row: the frame's address and its height
test('boxFrame: the framed page and its height', () => {
  assert.deepEqual(
    boxFrame('https://client.mediahirsch.ch/eurex/2024/index.html', 'width: 1px; min-width: 100%; border: 0px; overflow: hidden; height: 2902px; '),
    { url: 'https://client.mediahirsch.ch/eurex/2024/index.html', height: 2902 },
  );
  assert.deepEqual(boxFrame('https://example.org/agenda', ''), { url: 'https://example.org/agenda', height: 600 });
  assert.deepEqual(boxFrame('https://example.org/agenda', 'height: 40px'), { url: 'https://example.org/agenda', height: 600 });
  assert.deepEqual(boxFrame('https://example.org/agenda', 'height: 9000px'), { url: 'https://example.org/agenda', height: 4000 });
});

test('boxFrame: no frame to keep', () => {
  assert.equal(boxFrame('', 'height: 2902px'), null);
  assert.equal(boxFrame('about:blank', ''), null);
  assert.equal(boxFrame('javascript:void(0)', ''), null);
  assert.equal(boxFrame('http://example.org/agenda', ''), null);
  assert.equal(boxFrame('/relative/agenda.html', ''), null);
});

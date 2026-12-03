/* order 200: the video block's player keeps the poster's words. With an authored picture the
   picture becomes the player's poster (video.poster) and the picture itself leaves the page, so
   its alt was lost when there was no caption (the 2020 annual report page: a poster whose alt
   holds the words printed in the picture, a player without a name). The player is named after the
   caption, else after the poster's alt; an empty alt adds nothing. Invented texts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerName } from '../blocks/video/video-core.js';

test('playerName: the caption wins', () => {
  assert.equal(playerName('Testdaten: der Film', 'Worte im Bild'), 'Testdaten: der Film');
});

test('playerName: without a caption, the poster\'s alt (spaces as one)', () => {
  assert.equal(playerName('', 'Wir schaffen   Testdaten\nfür morgen'), 'Wir schaffen Testdaten für morgen');
  assert.equal(playerName(null, 'Worte im Bild'), 'Worte im Bild');
  assert.equal(playerName('   ', 'Worte im Bild'), 'Worte im Bild', 'a caption of spaces is none');
});

test('playerName: no caption and an empty or missing alt: no name (nothing is added)', () => {
  assert.equal(playerName('', ''), null);
  assert.equal(playerName(undefined, '  '), null);
  assert.equal(playerName(null, null), null);
});

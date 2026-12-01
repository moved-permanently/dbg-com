import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captionLines, albumVariants } from '../tools/importer/lib/album.js';

test('captionLines: a www album tile caption, line by line (role, then the © line)', () => {
  assert.deepEqual(captionLines('Chief Executive Officer<br>© Deutsche Börse Group'), ['Chief Executive Officer', '© Deutsche Börse Group']);
  assert.deepEqual(captionLines(' Vorsitzender des Vorstands <br/>\n© Deutsche Börse Group '), ['Vorsitzender des Vorstands', '© Deutsche Börse Group']);
  assert.deepEqual(captionLines('Chair &amp; CEO<BR>&copy; Deutsche B&ouml;rse Group'), ['Chair & CEO', '© Deutsche Börse Group']);
  assert.deepEqual(captionLines('<strong>Head of IT</strong><br><br>&nbsp;'), ['Head of IT']);
});

test('captionLines: nothing for an empty or missing caption (videos, audio)', () => {
  assert.deepEqual(captionLines(''), []);
  assert.deepEqual(captionLines(undefined), []);
  assert.deepEqual(captionLines(' &nbsp; <br> '), []);
});

test('albumVariants: every album is a three-up carousel of media tiles, as on www', () => {
  assert.deepEqual(albumVariants(), ['cols-3', 'media', 'carousel']);
});

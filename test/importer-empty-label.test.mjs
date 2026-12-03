import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyLabelLines } from '../tools/importer/lib/labels.js';

// order 168: www draws an empty label (a p--heading-2 holding only a break) as an empty line of
// its size: 70 px at 1280, 60 at 390 (Börsengeschichte, exchange history and organized markets
// ended at 92-93 % without them; 16 on 14 group pages); an empty p--heading-3 is 41 / 38 px. The
// import dropped them. Our empty line (a paragraph of a zero-width space) is 41 / 38 px: two
// lines for an empty heading-1/2 label (82 / 76 px, the nearest), one for an empty heading-3.
test('emptyLabelLines: an empty label keeps its height as empty lines', () => {
  assert.equal(emptyLabelLines('p--heading-2', '<br>'), 2);
  assert.equal(emptyLabelLines('p--heading-1', ' <br/> '), 2);
  assert.equal(emptyLabelLines('p--heading-2', '&nbsp;'), 2);
  assert.equal(emptyLabelLines('p--heading-3', '<br>'), 1);
  assert.equal(emptyLabelLines('foo p--heading-2 bar', '<span><br></span>'), 2);
});

test('emptyLabelLines: a label with text, a picture, or no label stays as it is', () => {
  assert.equal(emptyLabelLines('p--heading-2', 'Wer ist wer an der Börse?'), 0);
  assert.equal(emptyLabelLines('p--heading-2', '<img src="x.png">'), 0);
  assert.equal(emptyLabelLines('', '<br>'), 0);
  assert.equal(emptyLabelLines(null, null), 0);
});

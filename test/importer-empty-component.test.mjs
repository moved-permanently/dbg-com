import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyComponent } from '../tools/importer/lib/table-spacing.js';

// order 159: only a www paragraph component of bare markup (a break, spaces) is empty; a component
// with no text that holds a chart, an embed or any element with attributes is content (the share
// buyback chart was lost when "no text" counted as empty)

test('emptyComponent: bare breaks, spaces and plain wrappers', () => {
  assert.equal(emptyComponent('<div><br></div>'), true);
  assert.equal(emptyComponent(' <div> <br/> </div> '), true);
  assert.equal(emptyComponent('<div><p>&nbsp;</p></div>'), true);
  assert.equal(emptyComponent(''), true);
});

test('emptyComponent: charts, media, attributes and text are content', () => {
  assert.equal(emptyComponent('<div><div class="dbx-chart" data-dbg-chart="{}"></div></div>'), false);
  assert.equal(emptyComponent('<div><img src="x.jpg"></div>'), false);
  assert.equal(emptyComponent('<div><iframe src="https://x"></iframe></div>'), false);
  assert.equal(emptyComponent('<div><p class="p--heading-2">Mandate</p></div>'), false);
  assert.equal(emptyComponent('<div><p>Text</p></div>'), false);
  assert.equal(emptyComponent(null), true);
});

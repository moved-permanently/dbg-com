import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelContext, labelLevel } from '../tools/importer/lib/labels.js';

// order 123: www's p--heading-2 labels by context. On www the label is bold 17/40 in tab panels,
// page tabs and accordions, and bold 30/40 in plain content (like our h2)
test('labelContext: an accordion item first, then an in-page tab panel, then a page-tab page', () => {
  assert.equal(labelContext({ accordion: true, panel: true, pageTabs: true }), 'accordion');
  assert.equal(labelContext({ accordion: false, panel: true, pageTabs: true }), 'panel');
  assert.equal(labelContext({ pageTabs: true }), 'pagetab');
  assert.equal(labelContext({}), 'plain');
  assert.equal(labelContext(undefined), 'plain');
});

test('labelLevel: h4 in accordions and in-page panels, h3 in page tabs, h2 in plain content', () => {
  assert.equal(labelLevel('accordion'), 4);
  assert.equal(labelLevel('panel'), 4);
  assert.equal(labelLevel('pagetab'), 3);
  assert.equal(labelLevel('plain'), 2);
  assert.equal(labelLevel('unknown'), 2);
});

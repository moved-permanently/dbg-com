import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimParts } from '../tools/importer/lib/claim-parts.js';

// order 192: www's derivatives market page holds its intro ("A trading model describes ...") and
// its in-page tabs (Eurex, Eurex Repo, EEX group) in one document teaser. The tabs are claimed
// first; the teaser, holding them, was never claimed, so the intro was dropped. A text container
// that holds an element claimed before gives its other parts: each child that holds nothing
// claimed is claimed on its own (in page order, as every claim).

// a tiny stand-in for the DOM: a node knows its parent and children; contains() checks
function node(name, parent = null) {
  const n = { name, parentElement: parent, children: [] };
  n.contains = (other) => {
    for (let x = other; x; x = x.parentElement) if (x === n) return true;
    return false;
  };
  if (parent) parent.children.push(n);
  return n;
}

const teaser = node('document teaser');
node('row-with-description', teaser);
node('row-with-picture', teaser);
const tabs = node('tabs module', teaser);
node('tab panel', tabs);

test('claimParts: an element with nothing claimed around or inside it is claimed whole', () => {
  const other = node('other');
  assert.deepEqual(claimParts(other, [tabs]).map((n) => n.name), ['other']);
  assert.deepEqual(claimParts(other, []).map((n) => n.name), ['other']);
});

test('claimParts: an element inside a claimed one, or claimed already, is not claimed', () => {
  assert.deepEqual(claimParts(tabs.children[0], [tabs]), []);
  assert.deepEqual(claimParts(tabs, [tabs]), []);
});

test('claimParts: a container holding a claimed element gives its other children', () => {
  assert.deepEqual(claimParts(teaser, [tabs]).map((n) => n.name), ['row-with-description', 'row-with-picture']);
  // without descending (the other blocks): not claimed, as before
  assert.deepEqual(claimParts(teaser, [tabs], { descend: false }), []);
});

test('claimParts: a child that holds a claimed element is opened in turn', () => {
  const box = node('box');
  const row = node('row', box);
  const text = node('text', row);
  const inner = node('inner tabs', row);
  node('after', box);
  assert.deepEqual(claimParts(box, [inner]).map((n) => n.name), ['text', 'after']);
  assert.equal(text.parentElement, row);
});

// the further-information box beside the text is a block of its own (Company history: its
// chronology link): it stays for the further-information instance after the text containers
test('claimParts: only the children `part` takes; the others stay for the blocks after it', () => {
  const box = node('document teaser 2');
  node('row-with-description', box);
  node('furtherInformation', box);
  const inner = node('tabs 2', box);
  const part = (c) => c.name === 'row-with-description';
  assert.deepEqual(claimParts(box, [inner], { part }).map((n) => n.name), ['row-with-description']);
});

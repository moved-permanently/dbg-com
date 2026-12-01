import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownItems } from '../tools/importer/lib/tabs.js';

// a tiny stand-in for the DOM: a node knows its parent; closest() walks up; contains() checks
function node(name, cls = '', parent = null) {
  const n = {
    name, cls, parentElement: parent,
    matches: (sel) => sel === '.content-container' && n.cls.includes('content-container'),
    closest(sel) { for (let x = n; x; x = x.parentElement) if (x.matches(sel)) return x; return null; },
    contains(other) { for (let x = other; x; x = x.parentElement) if (x === n) return true; return false; },
  };
  return n;
}

// www publications: tabs > [buttons, panel(active) > nested tabs > [buttons, panels]]
const outer = node('outer tabs');
const strip = node('strip', '', outer);
const own = [node('Statements', '', strip), node('White Papers', '', strip)];
const panel = node('panel 1', 'content-container', outer);
const inner = node('year tabs', '', panel);
const innerStrip = node('year strip', '', inner);
const years = [node('2026', '', innerStrip), node('2025', '', innerStrip)];
const yearPanels = [node('2026 list', 'content-container', inner), node('2025 list', 'content-container', inner)];

test('ownItems: the buttons of a tabs module, not those of a tabs module in one of its panels', () => {
  assert.deepEqual(ownItems([...own, ...years], outer).map((n) => n.name), ['Statements', 'White Papers']);
});

test('ownItems: the nested module keeps its own buttons and panels (the outer panel is not inside it)', () => {
  assert.deepEqual(ownItems(years, inner).map((n) => n.name), ['2026', '2025']);
  assert.deepEqual(ownItems(yearPanels, inner).map((n) => n.name), ['2026 list', '2025 list']);
});

test('ownItems: the outer module\'s panels, not the panels of the nested module', () => {
  assert.deepEqual(ownItems([panel, ...yearPanels], outer).map((n) => n.name), ['panel 1']);
  assert.deepEqual(ownItems([], outer), []);
});

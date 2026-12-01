import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tabTarget } from '../blocks/tabs/tab-keys.js';
import { isClosed, closedHidden } from '../blocks/accordion/accordion.js';
import { menuExit } from '../blocks/header/menu-keys.js';
import { label } from '../scripts/labels.js';

// order 72: keyboard patterns of the tabs, the accordion, the megamenu and the skip link

test('tabTarget: arrows move to the next or previous tab and wrap, Home and End go to the ends; other keys do nothing', () => {
  assert.equal(tabTarget('ArrowRight', 0, 3), 1);
  assert.equal(tabTarget('ArrowRight', 2, 3), 0);
  assert.equal(tabTarget('ArrowLeft', 0, 3), 2);
  assert.equal(tabTarget('ArrowDown', 1, 3), 2, 'vertical tabs: down is next');
  assert.equal(tabTarget('ArrowUp', 1, 3), 0);
  assert.equal(tabTarget('Home', 2, 3), 0);
  assert.equal(tabTarget('End', 0, 3), 2);
  assert.equal(tabTarget('Enter', 1, 3), null);
  assert.equal(tabTarget('ArrowRight', 0, 0), null, 'no tabs');
});

test('isClosed: a panel is closed when hidden is true or "until-found" (findable); closedHidden keeps findable panels findable', () => {
  assert.equal(isClosed(true), true);
  assert.equal(isClosed('until-found'), true);
  assert.equal(isClosed(false), false);
  assert.equal(closedHidden(true), 'until-found');
  assert.equal(closedHidden(false), true);
});

test('menuExit: Tab past the last link of an open megamenu goes to the next top item, Shift+Tab before the first back to its trigger', () => {
  assert.equal(menuExit({ shift: false, first: false, last: true }), 'next');
  assert.equal(menuExit({ shift: true, first: true, last: false }), 'trigger');
  assert.equal(menuExit({ shift: false, first: true, last: false }), null, 'inside the menu Tab moves on as usual');
  assert.equal(menuExit({ shift: true, first: false, last: true }), null);
  assert.equal(menuExit({ shift: false, first: true, last: true }), 'next', 'a single link');
});

test('label: the skip link in the page language', () => {
  assert.equal(label('skipToContent', 'de'), 'Zum Inhalt springen');
  assert.equal(label('skipToContent', 'en'), 'Skip to content');
});

// order 76: the burger menu at phone width by keyboard
import { outsideOf, openerOf } from '../blocks/header/menu-keys.js';

test('outsideOf: the body children to make inert while the burger menu is open: all but the header host', () => {
  const header = { id: 'header' };
  const kids = [{ id: 'skip' }, header, { id: 'main' }, { id: 'footer' }, { id: 'badge' }];
  assert.deepEqual(outsideOf(kids, header).map((k) => k.id), ['skip', 'main', 'footer', 'badge']);
  assert.deepEqual(outsideOf([header], header), []);
});

test('openerOf: the drill-down item that opened a panel, so "back" can return focus to it', () => {
  const sub = { id: 'sub' };
  const items = [{ label: 'A', bnTarget: { id: 'x' } }, { label: 'B', bnTarget: sub }, { label: 'C' }];
  assert.equal(openerOf(items, sub).label, 'B');
  assert.equal(openerOf(items, { id: 'other' }), null);
});

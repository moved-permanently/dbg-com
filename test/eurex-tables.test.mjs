import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsScroll, regionLabel } from '../scripts/eurex-tables.js';

test('needsScroll: a table wider than its box scrolls (Delta TAM at 390: 592 in 350)', () => {
  assert.equal(needsScroll(592, 350), true);
  assert.equal(needsScroll(352, 350), true);
});

test('needsScroll: a table that fits, a subpixel rounding or a hidden box (closed accordion) does not', () => {
  assert.equal(needsScroll(350, 350), false);
  assert.equal(needsScroll(351, 350), false);
  assert.equal(needsScroll(0, 0), false);
  assert.equal(needsScroll(600, 0), false);
});

test('regionLabel: named after the heading above the table', () => {
  assert.equal(regionLabel({ heading: 'Overview of account types', firstRow: 'Account codes Account type', lang: 'en' }), 'Overview of account types – table, scrolls sideways');
  assert.equal(regionLabel({ heading: 'Kontoarten', lang: 'de' }), 'Kontoarten – Tabelle, seitlich scrollbar');
});

test('regionLabel: without a heading the first row names it, shortened at a word', () => {
  assert.equal(regionLabel({ heading: '', firstRow: '  Products   Minimum number of contracts traded ', lang: 'en' }), 'Products Minimum number of contracts traded – table, scrolls sideways');
  assert.equal(
    regionLabel({ firstRow: 'Index Total Return Futures Contracts on the EURO STOXX 50 Index and on the EURO STOXX Banks Index' }),
    'Index Total Return Futures Contracts on the EURO STOXX 50 Index… – table, scrolls sideways',
  );
});

test('regionLabel: nothing to name it by', () => {
  assert.equal(regionLabel({}), 'Table, scrolls sideways');
  assert.equal(regionLabel({ lang: 'de-DE' }), 'Tabelle, seitlich scrollbar');
});

test('uniqueLabel: a second table under the same heading gets a number (Forum agenda days)', async () => {
  const { uniqueLabel } = await import('../scripts/eurex-tables.js');
  const a = 'Agenda – table, scrolls sideways';
  assert.equal(uniqueLabel(a, []), a);
  assert.equal(uniqueLabel(a, [a]), 'Agenda – table, scrolls sideways (2)');
  assert.equal(uniqueLabel(a, [a, `${a} (2)`]), 'Agenda – table, scrolls sideways (3)');
  assert.equal(uniqueLabel(a, ['Other – table, scrolls sideways']), a);
});

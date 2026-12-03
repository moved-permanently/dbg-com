/* order 161: the monitor's plans table shows a connector plan's number, connector and target; a drop plan is "File drop", with no next run and no "Run now" (it runs from a dropped file) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRows, stateLabel } from '../blocks/import-center/plans-core.js';

const item = (over) => ({
  plan: 'Eurex: Produktliste', feed: 'connector', number: 9500, connector: 'csv', target: 'eurex-products', every: '1d', active: true, error: null, state: 'due', nextAt: null, lastRun: null, ...over,
});

test('planRows: a connector plan shows "#number · connector → target"; a drop plan cannot run now', () => {
  const [eurex, drop] = planRows({ items: [item(), item({ plan: 'Testdaten: Datei-Drop (CSV)', number: 9900, target: 'noop', every: '', state: 'drop' })] });
  assert.equal(eurex.feed, '#9500 · csv → eurex-products');
  assert.equal(eurex.canRun, true);
  assert.deepEqual([drop.feed, drop.stateLabel, drop.next, drop.canRun], ['#9900 · csv → noop', 'File drop', '–', false]);
  assert.equal(stateLabel('drop'), 'File drop');
});

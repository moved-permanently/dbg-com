import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isContactGrid } from '../tools/importer/transformers/eurex-cleanup.js';

const person = (name, phone, mail) => ({ text: `${name} T ${phone} ${mail}`, mail: true });

// a table of contact boxes (one person or desk per cell: Asia markets hub, FX, ETF & ETC) becomes
// contact cards
test('isContactGrid: cells that are each a contact (mail, phone) are contact cards', () => {
  assert.equal(isContactGrid([
    person('Sales Asia', '+65 6597 3000', 'sales@eurex.com'),
    person('Jane Tan', '+852 2530 7820', 'jane.tan@eurex.com'),
    person('Kai Lim', '+65 6597 3015', 'kai.lim@eurex.com'),
  ]), true);
});

// order 163: the Mini-DAX broker list is a data table (region, broker, contact per row); one cell
// in three is a contact, and as cards it was three cards per broker, twice www's height on phones
test('isContactGrid: a table of records with a contact column stays a table', () => {
  const rows = [['U.S.', 'AMP Futures', 'T +1-800-560-1640 support@ampfutures.com'], ['U.S.', 'Ninja Trader', 'T +1-312-423-2234 orders@ninjatrader.com'], ['Global', 'Interactive Brokers', 'Service number by location']];
  const cells = rows.flat().map((text) => ({ text, mail: /@/.test(text) }));
  assert.equal(isContactGrid(cells), false);
});

test('isContactGrid: no mail link or no phone line is not a contact table', () => {
  assert.equal(isContactGrid([{ text: 'T +49 69 211 0', mail: false }]), false);
  assert.equal(isContactGrid([{ text: 'Write to us', mail: true }]), false);
  assert.equal(isContactGrid([]), false);
});

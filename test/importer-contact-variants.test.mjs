import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactVariants } from '../tools/importer/lib/contact.js';

// www tile classes: the grid column class of the tile's parent, then each .contact-block's classes
test('a run of person tiles in half columns: cols-2 contact person', () => {
  assert.deepEqual(contactVariants('grid-item grid6Col', ['contact-block normal-contact', 'contact-block normal-contact']), ['cols-2', 'contact', 'person']);
});

test('the highlighted address box (teaserSpecial): contact, no person', () => {
  assert.deepEqual(contactVariants('grid-item grid4Col', ['contact-block teaserSpecial normal-contact']), ['cols-3', 'contact']);
});

test('a light-blue first box (AGM, Kontakt): light-blue', () => {
  assert.deepEqual(contactVariants('grid-item gridHalfCol', ['contact-block teaserSpecial light-blue normal-contact', 'contact-block normal-contact']), ['cols-2', 'contact', 'light-blue']);
});

test('light blue on a later box only is not the variant (it colours the first card)', () => {
  assert.deepEqual(contactVariants('grid-item grid6Col', ['contact-block normal-contact', 'contact-block teaserSpecial light-blue normal-contact']), ['cols-2', 'contact']);
});

test('no column class: cols-4; missing input stays safe', () => {
  assert.deepEqual(contactVariants('grid-item', ['contact-block normal-contact']), ['cols-4', 'contact', 'person']);
  assert.deepEqual(contactVariants(undefined, undefined), ['cols-4', 'contact', 'person']);
});

// order 189: the QSB / QAR tabs show their two contact persons with the portrait above the text
// (www .contact-block.column-view.normal-contact); our person cards put it beside the text from
// 769 px, which left the text 50 px wide in a quarter column (the phone number ran 312 px tall)
test('contactVariants: column-view person tiles are column', () => {
  assert.deepEqual(contactVariants('grid-item grid3Col', ['contact-block column-view normal-contact', 'contact-block column-view normal-contact']), ['cols-4', 'contact', 'person', 'column']);
  assert.deepEqual(contactVariants('grid-item grid3Col', ['contact-block normal-contact']), ['cols-4', 'contact', 'person']);
});

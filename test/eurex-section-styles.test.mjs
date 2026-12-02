import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pictureSide, isAccordionPair, isLinkListPanel } from '../tools/importer/parsers/eurex-utils.js';

test('pictureSide: www floats a rich-text picture beside its text (F7 vendors, Reference data API)', () => {
  assert.equal(pictureSide('dbx-picture image float--left dbx-lightbox__image'), 'left');
  assert.equal(pictureSide('dbx-picture image float--right'), 'right');
});

test('pictureSide: a picture on its own line is not beside text', () => {
  assert.equal(pictureSide('dbx-picture image dbx-lightbox__image'), '');
  assert.equal(pictureSide('dbx-picture float--none'), '');
  assert.equal(pictureSide(''), '');
  assert.equal(pictureSide(undefined), '');
});

test('isAccordionPair: two half columns of accordions side by side (F7 MiFID FAQ)', () => {
  const half = 'dbx-col-sm-12 dbx-col-md-12 dbx-col-xl-6';
  assert.equal(isAccordionPair([{ cls: half, accordion: true }, { cls: half, accordion: true }]), true);
});

test('isAccordionPair: a full-width accordion, one half, or a half without an accordion is not', () => {
  const half = 'dbx-col-sm-12 dbx-col-md-12 dbx-col-xl-6';
  assert.equal(isAccordionPair([{ cls: 'dbx-col-12', accordion: true }]), false);
  assert.equal(isAccordionPair([{ cls: half, accordion: true }]), false);
  assert.equal(isAccordionPair([{ cls: half, accordion: true }, { cls: half, accordion: false }]), false);
  assert.equal(isAccordionPair([{ cls: 'dbx-col-xl-4', accordion: true }, { cls: 'dbx-col-xl-8', accordion: true }]), false);
  assert.equal(isAccordionPair([]), false);
});

test('isLinkListPanel: a tab panel of labels and lists of links only (Archive: T7 Releases)', () => {
  assert.equal(isLinkListPanel([{ kind: 'heading' }, { kind: 'list', linkOnly: true }, { kind: 'heading' }, { kind: 'list', linkOnly: true }]), true);
  assert.equal(isLinkListPanel([{ kind: 'list', linkOnly: true }]), true);
});

test('isLinkListPanel: running text, a list with plain items, or no list at all is not', () => {
  assert.equal(isLinkListPanel([{ kind: 'heading' }, { kind: 'text' }, { kind: 'list', linkOnly: true }]), false);
  assert.equal(isLinkListPanel([{ kind: 'list', linkOnly: true }, { kind: 'list', linkOnly: false }]), false);
  assert.equal(isLinkListPanel([{ kind: 'heading' }]), false);
  assert.equal(isLinkListPanel([]), false);
});

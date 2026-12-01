import { test } from 'node:test';
import assert from 'node:assert/strict';
import { label } from '../scripts/labels.js';

/* the header's own words (blocks/header/header.js), visible ones and screen-reader names */

test('header words on German pages', () => {
  assert.equal(label('overview', 'de'), 'Überblick');
  assert.equal(label('close', 'de'), 'Schließen');
  assert.equal(label('back', 'de'), 'Zurück');
  assert.equal(label('mainNav', 'de'), 'Hauptnavigation');
  assert.equal(label('metaNav', 'de'), 'Metanavigation');
  assert.equal(label('mobileNav', 'de'), 'Mobile Navigation');
  assert.equal(label('search', 'de'), 'Suchen');
});

test('header words on English pages (Eurex, /dbg-en/)', () => {
  assert.equal(label('overview', 'en'), 'Overview');
  assert.equal(label('close', 'en'), 'Close');
  assert.equal(label('back', 'en'), 'Back');
  assert.equal(label('mainNav', 'en-GB'), 'Main navigation');
  assert.equal(label('metaNav', 'en'), 'Meta navigation');
  assert.equal(label('mobileNav', 'en'), 'Mobile navigation');
  assert.equal(label('search', 'en'), 'Search');
});

test('back (a panel level up) and previous (a slide back) stay two words', () => {
  assert.equal(label('back', 'en'), 'Back');
  assert.equal(label('previous', 'en'), 'Previous');
});

test('names of the header icon buttons (account, Eye-Able, menu) in the page language', () => {
  assert.equal(label('account', 'de'), 'Konto');
  assert.equal(label('accessibility', 'de'), 'Barrierefreiheit (Eye-Able)');
  assert.equal(label('menu', 'de'), 'Menü');
  assert.equal(label('account', 'en'), 'Account');
  assert.equal(label('accessibility', 'en'), 'Accessibility (Eye-Able)');
  assert.equal(label('menu', 'en'), 'Menu');
});

test('the two search forms of the header have their own names (two search landmarks)', () => {
  assert.equal(label('searchSite', 'de'), 'Website durchsuchen');
  assert.equal(label('searchSecurities', 'de'), 'Wertpapiersuche');
  assert.equal(label('searchSite', 'en'), 'Search the website');
  assert.equal(label('searchSecurities', 'en-GB'), 'Security search');
});

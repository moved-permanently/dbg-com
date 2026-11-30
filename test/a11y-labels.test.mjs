import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controlLabels, frameTitle } from '../scripts/a11y-labels.js';

test('names of icon-only controls in the page language, German by default', () => {
  assert.deepEqual(controlLabels('de'), {
    search: 'Suche',
    account: 'Konto',
    accessibility: 'Barrierefreiheit (Eye-Able)',
    menu: 'Menü',
    submitSearch: 'Suchen',
  });
  assert.deepEqual(controlLabels('en-GB'), {
    search: 'Search',
    account: 'Account',
    accessibility: 'Accessibility (Eye-Able)',
    menu: 'Menu',
    submitSearch: 'Search',
  });
  assert.equal(controlLabels('').menu, 'Menü');
  assert.equal(controlLabels(undefined).menu, 'Menü');
  assert.equal(controlLabels('fr').menu, 'Menü');
});

test('an iframe title: the heading, else a link text that is no address, else the site it shows', () => {
  assert.equal(frameTitle({ heading: 'Aktienkurs', linkText: 'https://charts3.equitystory.com/x', href: 'https://charts3.equitystory.com/x' }), 'Aktienkurs');
  assert.equal(frameTitle({ heading: '', linkText: 'Deutsche Börse Aktie', href: 'https://charts3.equitystory.com/x' }), 'Deutsche Börse Aktie');
  assert.equal(
    frameTitle({ heading: ' ', linkText: 'https://charts3.equitystory.com/teaser/x', href: 'https://charts3.equitystory.com/teaser/x' }, 'de'),
    'Eingebetteter Inhalt von charts3.equitystory.com',
  );
  assert.equal(
    frameTitle({ linkText: 'charts3.equitystory.com/teaser', href: 'https://charts3.equitystory.com/teaser' }, 'en'),
    'Embedded content from charts3.equitystory.com',
  );
  assert.equal(frameTitle({ href: 'not a url' }, 'de'), 'Eingebetteter Inhalt');
  assert.equal(frameTitle({}, 'en'), 'Embedded content');
});

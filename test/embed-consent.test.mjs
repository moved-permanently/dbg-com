import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentProvider, consentText } from '../blocks/embed/consent.js';

const WALL = 'https://my.walls.io/dbgsocialwall?nobackground=1&show_header=0&show_post_info=1&accessibility=0';

test('consentProvider: walls.io and Google set third-party cookies, so they wait for a click', () => {
  assert.deepEqual(consentProvider(WALL), { name: 'walls.io', kind: 'social' });
  assert.deepEqual(consentProvider('https://walls.io/abc'), { name: 'walls.io', kind: 'social' });
  assert.deepEqual(consentProvider('https://www.google.com/recaptcha/api2/anchor?k=1'), { name: 'Google', kind: 'content' });
});

test('consentProvider: EQS, YouTube and Deutsche Börse frames load as before', () => {
  [
    'https://charts3.equitystory.com/teaser/deutsche-boerse/German/',
    'https://www.youtube.com/embed/lOiUjEBG5Ss',
    'https://www.youtube-nocookie.com/embed/lOiUjEBG5Ss',
    'https://xms.deutsche-boerse.com/api/v1/chartmodule?ISIN=DE0005810055',
    'https://my.walls.io.example.org/x',
    'not a url',
    '',
  ].forEach((href) => assert.equal(consentProvider(href), null, href));
});

test('consentText: the social wall, in the page language (what loads and from whom)', () => {
  const p = { name: 'walls.io', kind: 'social' };
  assert.deepEqual(consentText(p, 'de'), {
    button: 'Social Wall von walls.io laden',
    note: 'Erst nach dem Klick wird die Social Wall von walls.io geladen; walls.io kann dabei Cookies setzen.',
    link: 'Social Wall direkt bei walls.io öffnen',
  });
  assert.deepEqual(consentText(p, 'en-GB'), {
    button: 'Load social wall from walls.io',
    note: 'The social wall is loaded from walls.io only after the click; walls.io may set cookies.',
    link: 'Open the social wall on walls.io',
  });
});

test('consentText: other content names its provider; unknown languages get German', () => {
  const g = { name: 'Google', kind: 'content' };
  assert.equal(consentText(g, 'en').button, 'Load content from Google');
  assert.equal(consentText(g, 'de').button, 'Inhalt von Google laden');
  assert.equal(consentText(g, 'fr').button, 'Inhalt von Google laden');
  assert.equal(consentText(g, 'en').link, 'Open the content on Google');
});

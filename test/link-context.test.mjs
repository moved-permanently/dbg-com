import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isGeneric, contextFor } from '../scripts/link-context.js';

// order 67: "Mehr" / "Read more" links get the heading they belong to as hidden text, so search
// engines (Lighthouse link-text) and screen readers learn where they lead

test('isGeneric: the generic link texts in German and English, any case, spacing and trailing arrows', () => {
  ['MEHR', 'Mehr erfahren', 'weiterlesen', 'READ MORE', ' more ', 'Learn more', 'more →', 'Details', 'hier', 'Click here']
    .forEach((t) => assert.equal(isGeneric(t), true, t));
  ['Analyst and Investor Conference', 'Mehr als 25 Jahre', 'Read more about Clearstream', '', null]
    .forEach((t) => assert.equal(isGeneric(t), false, String(t)));
});

test('contextFor: " – heading" for a generic text with a heading; nothing otherwise', () => {
  assert.equal(contextFor('READ MORE', 'Analyst and Investor Conference'), ' – Analyst and Investor Conference');
  assert.equal(contextFor('MEHR', '  UNSERE\n MARKEN '), ' – UNSERE MARKEN', 'the heading cleaned');
  assert.equal(contextFor('Read more about Clearstream', 'Clearstream'), '', 'a descriptive text stays alone');
  assert.equal(contextFor('More', ''), '', 'no heading, no context');
  assert.equal(contextFor('More', 'more'), '', 'a heading that only repeats the text adds nothing');
  assert.equal(contextFor('Mehr', 'x'.repeat(200)).length, 3 + 120, 'long headings are cut at 120 characters');
});

test('isGeneric: "More information" and its German forms (order 70: the English home teaser)', () => {
  ['MORE INFORMATION', 'More info', 'Mehr Informationen', 'Weitere Informationen', 'Mehr Infos', 'Zum Beitrag', 'View more', 'See more']
    .forEach((t) => assert.equal(isGeneric(t), true, t));
  assert.equal(contextFor('MORE INFORMATION', 'The principles through which we create trust.'), ' – The principles through which we create trust.');
  assert.equal(isGeneric('More information on the DAX'), false);
});

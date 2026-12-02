/* order 145: the Service Status source line in German on German pages (the API keeps its English text) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localSource } from '../scripts/source-names.js';

const SOURCE = 'Service Status of www.deutsche-boerse.com (automatically generated messages; times CE(S)T)';

test('localSource: the Service Status source in German, unchanged in English', () => {
  assert.equal(localSource(SOURCE, 'de'), 'Service-Status von www.deutsche-boerse.com (automatisch generierte Meldungen; Uhrzeiten ME(S)Z)');
  assert.equal(localSource(SOURCE, 'en'), SOURCE);
});

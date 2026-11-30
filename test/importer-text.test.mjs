import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities } from '../tools/importer/lib/text.js';

test('decodeEntities: text www sends encoded twice reads as text', () => {
  assert.equal(decodeEntities('Markets &amp; Services'), 'Markets & Services');
  assert.equal(decodeEntities('a &lt;b&gt; &quot;c&quot; &#39;d&#39; &#8211; e'), 'a <b> "c" \'d\' – e');
  assert.equal(decodeEntities('Märkte & Services'), 'Märkte & Services');
  assert.equal(decodeEntities('&amp;amp;'), '&amp;', 'one level only');
  assert.equal(decodeEntities(undefined), '');
});

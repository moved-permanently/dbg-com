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

test('decodeEntities: named letters and typographic marks (www: "Deutsche B&ouml;rse Group")', () => {
  assert.equal(decodeEntities('Deutsche B&ouml;rse Group'), 'Deutsche Börse Group');
  assert.equal(decodeEntities('&Auml;&auml;&Ouml;&Uuml;&uuml;&szlig; &eacute;&agrave;&ccedil;'), 'ÄäÖÜüß éàç');
  assert.equal(decodeEntities('&bdquo;a&ldquo; &ndash; b&hellip; 5&nbsp;&euro; &copy;&reg;&trade;'), '„a“ – b… 5 € ©®™', 'nbsp as a plain space, as before');
  assert.equal(decodeEntities('&AUML; &unknown; &amp;ouml;'), '&AUML; &unknown; &ouml;', 'names are case-sensitive; unknown kept; one level');
});

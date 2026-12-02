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

// order 131: a www meta value that is only whitespace (or entities of it) is no value: the importer
// wrote an empty Description row for it, and an empty row stops Edge Delivery from taking the
// page's first paragraph as its description (3 media releases and 1 Insights story had none)
test('metaText: the decoded value with whitespace collapsed, null when nothing is left', async () => {
  const { metaText } = await import('../tools/importer/lib/text.js');
  assert.equal(metaText('  Die offizielle Website der Deutsche B&ouml;rse Group  '), 'Die offizielle Website der Deutsche Börse Group');
  assert.equal(metaText('ESG Data &amp;amp; Research'), 'ESG Data &amp; Research');
  assert.equal(metaText('Zeile\n  zwei'), 'Zeile zwei');
  assert.equal(metaText(' '), null);
  assert.equal(metaText('&nbsp;'), null);
  assert.equal(metaText(''), null);
  assert.equal(metaText(null), null);
  assert.equal(metaText(undefined), null);
});

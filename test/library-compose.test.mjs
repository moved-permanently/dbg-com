import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  headingText, defaultLabels, fieldsTableHtml, metadataHtml, usageSentence, indexSheets,
  normalizeBlockHtml,
} from '../tools/library/compose.mjs';
import { parse, describeBlockDiv } from '../tools/library/structure.mjs';

const block = (html) => parse(html).querySelector('body > div');

test('headingText: "<Block title>: <plain words> (<options as in the table header>)"', () => {
  assert.equal(headingText('Cards', 'grey tiles with a large title', 'listing, tiles, no-title'), 'Cards: grey tiles with a large title (listing, tiles, no-title)');
  assert.equal(headingText('Teaser', 'image left, copy on a dark panel', ''), 'Teaser: image left, copy on a dark panel');
  assert.equal(headingText('Breadcrumb', '', ''), 'Breadcrumb');
  // plain words never carry parentheses: the last (…) of a heading is read as the options
  assert.throws(() => headingText('Cards', 'tiles (four)', 'listing'), /parentheses/);
});

test('defaultLabels: one label per field, by kind; key/value rows hide the key', () => {
  const d = describeBlockDiv(block('<div class="x"><div><div><p><img src="a.jpg"></p></div><div><h3>H</h3><p><a href="/a">Link</a></p><p><strong><a href="/b">Go</a></strong></p><p>Text</p><p>More</p><ul><li>a</li></ul></div></div><div><div>source</div><div>dbg-press</div></div></div>'));
  assert.deepEqual(defaultLabels(d.rows[0]), [['Image'], ['Heading', 'Link', 'Button', 'Text', 'Text 2', 'List']]);
  assert.deepEqual(defaultLabels(d.rows[1]), [['IGNORE'], ['Source']]);
  // given labels win where they are given, by position; missing ones fall back to the kind
  assert.deepEqual(defaultLabels(d.rows[0], [['Picture'], ['Title']]), [['Picture'], ['Title', 'Link', 'Button', 'Text', 'Text 2', 'List']]);
  // an empty cell is one text field
  const e = describeBlockDiv(block('<div class="y"><div><div></div></div></div>'));
  assert.deepEqual(defaultLabels(e.rows[0]), [['Text']]);
});

test('fieldsTableHtml: a Fields header spanning the columns, rows mirroring cells and spans', () => {
  const d = describeBlockDiv(block('<div class="x"><div><div>h</div></div><div><div>a</div><div>b</div></div></div>'));
  assert.equal(
    fieldsTableHtml(d.rows, [[['Title']], [['Label'], ['Value']]]),
    '<table><tbody><tr><td colspan="2"><p>Fields</p></td></tr><tr><td colspan="2"><p>Title</p></td></tr><tr><td><p>Label</p></td><td><p>Value</p></td></tr></tbody></table>',
  );
  assert.throws(() => fieldsTableHtml(d.rows, [[['Title']]]), /2 rows, 1 label rows/);
});

test('metadataHtml: description, searchtags, fields in this order; text escaped', () => {
  assert.equal(
    metadataHtml({ description: 'Grey <tiles> & more.', searchtags: 'Kacheln, Karten', fields: '<table></table>' }),
    '<div class="library-metadata"><div><div><p>description</p></div><div><p>Grey &lt;tiles&gt; &amp; more.</p></div></div><div><div><p>searchtags</p></div><div><p>Kacheln, Karten</p></div></div><div><div><p>fields</p></div><div><table></table></div></div></div>',
  );
  assert.equal(metadataHtml({ description: 'D.' }), '<div class="library-metadata"><div><div><p>description</p></div><div><p>D.</p></div></div></div>');
});

test('usageSentence: how many pages, one example path', () => {
  assert.equal(usageSentence([]), 'Not used on a page yet.');
  assert.equal(usageSentence(['/dbg-de/a']), 'Used on 1 page: /dbg-de/a.');
  assert.equal(usageSentence(['/dbg-de/b', '/dbg-de/a', '/dbg-en/a']), 'Used on 3 pages, e.g. /dbg-de/a.');
});

test('indexSheets: blocks first, then editor and options; empty sheets left out', () => {
  const json = indexSheets({
    blocks: [{ name: 'Cards', path: 'https://content.da.live/o/s/library/blocks/cards' }],
    editor: [{ block: 'cards', property: 'multi' }],
    options: [],
  });
  assert.deepEqual(json[':names'], ['blocks', 'editor']);
  assert.equal(json[':type'], 'multi-sheet');
  assert.deepEqual(json.blocks.data, [{ name: 'Cards', path: 'https://content.da.live/o/s/library/blocks/cards' }]);
  assert.equal(json.blocks.total, 1);
  assert.equal(json.options, undefined);
});

test('normalizeBlockHtml: block cells as the DA editor stores them, content unchanged', () => {
  assert.equal(
    normalizeBlockHtml(block('<div class="news-feed"><div><div>source</div><div>dbg-press</div></div><div><div><img src="a.jpg" alt=""></div><div><p>x</p></div></div></div>')),
    '<div class="news-feed"><div><div><p>source</p></div><div><p>dbg-press</p></div></div><div><div><p><img src="a.jpg" alt=""></p></div><div><p>x</p></div></div></div>',
  );
});

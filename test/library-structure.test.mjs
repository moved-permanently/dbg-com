import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parse, normalizeCell, describeBlockDiv, matchFieldCount, libraryEntries, fieldDefinitions,
  resolveBlock, entryFit, variantKey, pickEntry, chooseModel, chooseModels, trimToModel, fitPages,
} from '../tools/library/structure.mjs';

const block = (html) => parse(html).querySelector('body > div');
const fields = (labelRows, span = 1) => `<table><tbody><tr><td colspan="${span}"><p>Fields</p></td></tr>${labelRows
  .map((cells) => `<tr>${cells.map((labels) => `<td>${labels.map((l) => `<p>${l}</p>`).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const meta = (rows) => `<div class="library-metadata">${rows.map(([k, v]) => `<div><div><p>${k}</p></div><div>${v}</div></div>`).join('')}</div>`;
const doc = (...sections) => `<body><header></header><main>${sections.map((s) => `<div>${s}</div>`).join('')}</main></body>`;

const CARD = '<div class="cards listing"><div><div><p><img src="a.jpg" alt=""></p></div><div><p><a href="/x">Title</a></p><p>Text</p></div></div><div><div><p><img src="b.jpg" alt=""></p></div><div><p><a href="/y">Title 2</a></p><p>More</p></div></div></div>';

test('normalizeCell: runs of inline content become paragraphs, as the DA editor stores a cell', () => {
  const cell = parse('<div>source <a href="/x">link</a><p>p</p>text</div>').querySelector('div');
  normalizeCell(cell);
  assert.equal(cell.innerHTML, '<p>source <a href="/x">link</a></p><p>p</p><p>text</p>');
  const empty = parse('<div>  </div>').querySelector('div');
  assert.equal(normalizeCell(empty).innerHTML, '');
});

test('describeBlockDiv: name, variant (comma+space), rows, cells, spans and field types', () => {
  const d = describeBlockDiv(block(CARD));
  assert.equal(d.name, 'cards');
  assert.equal(d.variant, 'listing');
  assert.equal(d.rows.length, 2);
  assert.deepEqual(d.rows[0].cells.map((c) => c.fields.map((f) => f.type)), [['image'], ['text', 'text']]);
  assert.deepEqual(d.rows[0].cells.map((c) => c.colspan), [1, 1]);
  // a short row's last cell spans the remaining columns (getBlockTableHtml)
  const short = describeBlockDiv(block('<div class="x a b"><div><div>h</div></div><div><div>1</div><div>2</div><div>3</div></div></div>'));
  assert.equal(short.variant, 'a, b');
  assert.deepEqual(short.rows[0].cells.map((c) => c.colspan), [3]);
  // a cell without elements is one text field; a blockquote counts by its children; lists
  const kinds = describeBlockDiv(block('<div class="y"><div><div>plain</div><div><blockquote><p>a</p><p>b</p></blockquote><ul><li>x</li></ul></div></div></div>'));
  assert.deepEqual(kinds.rows[0].cells.map((c) => c.fields.map((f) => f.type)), [['text'], ['text', 'text', 'list']]);
  assert.equal(kinds.rows[0].cells[0].fields[0].value, 'plain');
  // key/value rows: two cells, the first a short plain label
  const kv = describeBlockDiv(block('<div class="news-feed"><div><div>Source</div><div>dbg-press</div></div><div><div><p>x</p><p>y</p></div><div>z</div></div></div>'));
  assert.equal(kv.rows[0].key, 'source');
  assert.equal(kv.rows[1].key, '');
  // with normalize: true the cells are read as the editor stores them
  const raw = describeBlockDiv(block('<div class="z"><div><div>a <a href="/b">b</a> c</div></div></div>'), { normalize: true });
  assert.deepEqual(raw.rows[0].cells[0].fields.map((f) => f.type), ['text']);
});

test('matchFieldCount: image-only cells may carry empty spacer paragraphs (fields.js)', () => {
  const img = { type: 'image', value: 'a.jpg' };
  const spacer = { type: 'text', value: '' };
  assert.deepEqual(matchFieldCount([spacer, img, spacer], 1), [img]);
  assert.deepEqual(matchFieldCount([img, { type: 'text', value: 't' }], 1), [img, { type: 'text', value: 't' }]);
  assert.deepEqual(matchFieldCount([img], 1), [img]);
});

test('libraryEntries: heading before the table, metadata after it (or before it, or inside), keys', () => {
  const html = doc(
    `<h2>Cards: image cards (listing)</h2>${CARD}${meta([['description', '<p>Cards.</p>'], ['searchtags', '<p>Karten</p>'], ['fields', fields([[['Image'], ['Title']]], 2)]])}`,
    `<div class="teaser"><div><div><p>t</p></div></div></div>${meta([['description', '<p>Teaser.</p>']])}`,
  );
  const entries = libraryEntries(html);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].heading, 'Cards: image cards (listing)');
  assert.equal(entries[0].name, 'cards');
  assert.equal(entries[0].variant, 'listing');
  assert.equal(entries[0].description, 'Cards.');
  assert.equal(entries[0].searchtags, 'Karten');
  assert.equal(entries[0].fields.tagName, 'TABLE');
  assert.equal(entries[1].heading, '');
  assert.equal(entries[1].fields, undefined);
  // a block whose next sibling is no metadata takes the one before it (parseVariants): the bug of
  // sample paragraphs between a block and its metadata
  const borrowed = libraryEntries(doc(`${CARD}${meta([['description', '<p>First.</p>']])}<div class="teaser"><div><div>t</div></div></div><p>sample</p>${meta([['description', '<p>Second.</p>']])}`));
  assert.equal(borrowed[1].description, 'First.');
  // the library-metadata tables and section/page metadata are no entries of their own? only
  // library-metadata is skipped: any other div table in a library document is an entry
  assert.deepEqual(libraryEntries(doc(`<div class="section-metadata"><div><div>style</div><div>x</div></div></div>${meta([['description', '<p>S.</p>']])}`)).map((e) => e.name), ['section-metadata']);
});

test('fieldDefinitions: a Fields header, then one row per template row (multi: exactly one)', () => {
  const entry = (labelRows, span = 2) => libraryEntries(doc(`${CARD}${meta([['fields', fields(labelRows, span)]])}`))[0];
  const ok = fieldDefinitions(entry([[['Image'], ['Title', 'Text']]]), { multi: true });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.defs.map((d) => [d.label, d.type, d.rowIndex, d.cellIndex, d.fieldIndex]), [
    ['Image', 'image', 0, 0, 0], ['Title', 'text', 0, 1, 0], ['Text', 'text', 0, 1, 1]]);
  // not multi: the two sample rows need two label rows
  assert.match(fieldDefinitions(entry([[['Image'], ['Title', 'Text']]]), { multi: false }).errors.join(), /rows do not match/);
  assert.deepEqual(fieldDefinitions(entry([[['Image'], ['Title', 'Text']], [['Image'], ['Title', 'Text']]]), { multi: false }).errors, []);
  // multi with two label rows: exactly two rows in the fields table
  assert.match(fieldDefinitions(entry([[['Image'], ['Title', 'Text']], [['Image'], ['Title', 'Text']]]), { multi: true }).errors.join(), /exactly two rows/);
  // label count per cell, cell count per row
  assert.match(fieldDefinitions(entry([[['Image'], ['Title']]]), { multi: true }).errors.join(), /names do not match/);
  assert.match(fieldDefinitions(entry([[['Image', 'Title', 'Text']]]), { multi: true }).errors.join(), /cells do not match/);
  // IGNORE keeps its position, but is no definition
  assert.deepEqual(fieldDefinitions(entry([[['IGNORE'], ['Title', 'IGNORE']]]), { multi: true }).defs.map((d) => d.label), ['Title']);
  // the header must be a single "Fields" cell
  const bad = libraryEntries(doc(`${CARD}${meta([['fields', '<table><tr><td>Felder</td></tr><tr><td><p>a</p></td><td><p>b</p></td></tr></table>']])}`))[0];
  assert.match(fieldDefinitions(bad, { multi: true }).errors.join(), /Fields header/);
  // no fields row: no definitions, one error
  assert.deepEqual(fieldDefinitions(libraryEntries(doc(CARD))[0], { multi: true }), { defs: [], errors: ['no fields'] });
});

test('resolveBlock: a page block resolves when every labelled field has the same place and type', () => {
  const entry = libraryEntries(doc(`${CARD}${meta([['fields', fields([[['Image'], ['Title', 'Text']]], 2)]])}`))[0];
  const { defs } = fieldDefinitions(entry, { multi: true });
  // more cards, more paragraphs: fine for a multi block
  const page = block('<div class="cards listing"><div><div><picture><img src="c.jpg"></picture></div><div><p><a href="/z">T</a></p><p>x</p><p>y</p></div></div><div><div><img src="d.jpg"></div><div><p>T</p><p>x</p></div></div><div><div><img src="e.jpg"></div><div><p>T</p><p>x</p></div></div></div>');
  assert.deepEqual(resolveBlock(page, defs, { multi: true }), []);
  // a card without an image: the image field does not resolve on that item
  const noImage = block('<div class="cards listing"><div><div></div><div><p>T</p><p>x</p></div></div></div>');
  assert.match(resolveBlock(noImage, defs, { multi: true }).join(), /row 1 cell 1 "Image": text, the library image/);
  // not multi: the row count must be the template's
  const single = fieldDefinitions(entry, { multi: false });
  assert.equal(single.errors.length, 1);
  const two = libraryEntries(doc(`${CARD}${meta([['fields', fields([[['Image'], ['Title', 'Text']], [['Image'], ['Title', 'Text']]], 2)]])}`))[0];
  const twoDefs = fieldDefinitions(two, { multi: false }).defs;
  assert.deepEqual(resolveBlock(block(CARD), twoDefs, { multi: false }), []);
  assert.match(resolveBlock(page, twoDefs, { multi: false }).join(), /3 rows, the library 2/);
});

test('entryFit / pickEntry: the extension takes the first entry whose fields fit (a3133e0)', () => {
  const a = libraryEntries(doc(`${CARD}${meta([['fields', fields([[['Image'], ['Title', 'Text']]], 2)]])}`))[0];
  const textOnly = '<div class="cards listing"><div><div><p>T</p></div><div><p>T</p><p>x</p></div></div></div>';
  const b = libraryEntries(doc(`${textOnly}${meta([['fields', fields([[['Kicker'], ['Title', 'Text']]], 2)]])}`))[0];
  const none = libraryEntries(doc(CARD))[0];
  const page = block(textOnly);
  assert.equal(entryFit(a, page, true), 2);
  assert.equal(entryFit(b, page, true), 3);
  assert.equal(entryFit(none, page, true), 0);
  assert.equal(pickEntry([none, a, b], page, true), b);
  assert.equal(pickEntry([none, a], page, true), a);
  assert.equal(pickEntry([none], page, true), none);
});

test('variantKey: block name and variant as fields.js normalizes them (order of options ignored)', () => {
  assert.equal(variantKey('cards', 'listing, no-title'), variantKey('Cards', 'no-title,listing'));
  assert.notEqual(variantKey('cards', 'listing'), variantKey('cards', ''));
  assert.equal(variantKey('teaser-grid', ''), 'teaser grid|');
});

test('chooseModel: the shape most page blocks share, each cell cut to the fields they all have', () => {
  const blocks = [
    '<div class="teaser-grid cols-2"><div><div><p><img src="a.jpg"></p></div><div><h3>A</h3><p>x</p><p>y</p></div></div><div><div><p><img src="b.jpg"></p></div><div><h3>B</h3><p>x</p></div></div></div>',
    '<div class="teaser-grid cols-2"><div><div><p><img src="c.jpg"></p></div><div><h3>C</h3><p>x</p></div></div></div>',
    '<div class="teaser-grid cols-2"><div><div><h3>D</h3><p>x</p></div></div></div>',
  ].map(block);
  // multi: item rows of two cells win (two blocks), the content cell keeps heading and text
  const m = chooseModel(blocks, true);
  assert.equal(m.sample, blocks[0]);
  assert.deepEqual(m.model, [[1, 2]]);
  assert.equal(m.fits, 2);
  // not multi: blocks grouped by rows and cells; the largest group
  const single = [
    '<div class="accordion"><div><div><p>T</p></div></div></div>',
    '<div class="accordion"><div><div><p>T</p></div></div><div><div><p>a</p><ul><li>b</li></ul></div></div></div>',
    '<div class="accordion"><div><div><p>U</p></div></div></div>',
  ].map(block);
  const s = chooseModel(single, false);
  assert.equal(s.sample, single[0]);
  assert.deepEqual(s.model, [[1]]);
  assert.equal(s.fits, 2);
  // types that differ at the first position keep one field: the most common type's row decides
  const mixed = [
    '<div class="x"><div><div><p>t</p></div></div></div>',
    '<div class="x"><div><div><ul><li>l</li></ul></div></div></div>',
    '<div class="x"><div><div><p>u</p><p>v</p></div></div></div>',
  ].map(block);
  const x = chooseModel(mixed, false);
  assert.deepEqual(x.model, [[1]]);
  assert.equal(x.fits, 2);
  assert.equal(x.sample, mixed[0]);
});

test('trimToModel: a copy of the sample cut to the model (multi: the first item, at most `rows` rows)', () => {
  const b = block('<div class="teaser-grid cols-2"><div><div><p><img src="a.jpg"></p></div><div><h3>A</h3><p>x</p><p>y</p></div></div><div><div><p><img src="b.jpg"></p></div><div><h3>B</h3><p>x</p><p>z</p></div></div><div><div><p><img src="c.jpg"></p></div><div><h3>C</h3><p>x</p></div></div></div>');
  const t = trimToModel(b, [[1, 2]], true, { rows: 2 });
  assert.notEqual(t, b);
  assert.equal(t.outerHTML, '<div class="teaser-grid cols-2"><div><div><p><img src="a.jpg"></p></div><div><h3>A</h3><p>x</p></div></div><div><div><p><img src="b.jpg"></p></div><div><h3>B</h3><p>x</p><p>z</p></div></div></div>');
  const s = block('<div class="accordion"><div><div>T</div></div><div><div><p>a</p><p>b</p></div></div></div>');
  assert.equal(trimToModel(s, [[1], [1]], false).outerHTML, '<div class="accordion"><div><div><p>T</p></div></div><div><div><p>a</p></div></div></div>');
});

test('chooseModels: models for the blocks the earlier ones leave, while one fits at least `min`', () => {
  const t = (cols) => `<div class="table"><div>${'<div><p>h</p></div>'.repeat(cols)}</div><div>${'<div><p>v</p></div>'.repeat(cols)}</div></div>`;
  const blocks = [t(3), t(3), t(3), t(2), t(2), t(5)].map(block);
  const models = chooseModels(blocks, true, { min: 2 });
  assert.deepEqual(models.map((m) => m.model), [[[1, 1, 1]], [[1, 1]]]);
  assert.deepEqual(models.map((m) => m.fits), [3, 2]);
  assert.equal(models[1].sample, blocks[3]);
  assert.equal(chooseModels(blocks, true, { min: 2, max: 1 }).length, 1);
  assert.equal(chooseModels(blocks, true, { min: 1 }).length, 3);
});

test('fitPages: the pages whose every block of the variant resolves against an entry', () => {
  const entry = libraryEntries(doc(`${CARD}${meta([['fields', fields([[['Image'], ['Title', 'Text']]], 2)]])}`))[0];
  const ok = block('<div class="cards listing"><div><div><img src="c.jpg"></div><div><p>T</p><p>x</p></div></div></div>');
  const bad = block('<div class="cards listing"><div><div></div><div><p>T</p><p>x</p></div></div></div>');
  const uses = [{ path: '/a', block: ok }, { path: '/b', block: ok }, { path: '/b', block: bad }, { path: '/c', block: ok }];
  assert.deepEqual(fitPages(entry, uses, true), ['/a', '/c']);
  // an entry without valid fields fits no page
  assert.deepEqual(fitPages(libraryEntries(doc(CARD))[0], uses, true), []);
});

test('chooseModel: blocks decide, not rows (two long blocks of text cards lose to three short image ones)', () => {
  const img = '<div><div><p><img src="a.jpg"></p></div><div><p>T</p><p>x</p></div></div>';
  const txt = '<div><div><p>K</p></div><div><p>T</p><p>x</p></div></div>';
  const blocks = [img, img, img, txt.repeat(7), txt.repeat(7)].map((rows) => block(`<div class="cards listing no-title">${rows}</div>`));
  const m = chooseModel(blocks, true);
  assert.equal(m.fits, 3);
  assert.deepEqual(m.types[0][0], ['image']);
  assert.equal(m.sample, blocks[0]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaRefs } from '../tools/importer/lib/media-refs.js';

// order 168: the check before the upload lines looked only at the pictures an import run had just
// downloaded, and a second run's list was overwritten: three card pictures of the FWB "Weitere
// Informationen" pages were never uploaded and the previews showed about:error. The check now
// takes every picture a document references (its /media-da/ files) and looks each up in DA.
test('mediaRefs: every /media-da/ file a document references, as its DA path, once, sorted', () => {
  const html = '<p><img src="/media-da/media/static/5423256-testdaten-1280x720.jpg" alt=""></p>'
    + '<picture><source srcset="/media-da/media/static/b-testdaten.png 1x, /media-da/media/static/b-testdaten@2x.png 2x">'
    + '<img src="/media-da/media/static/a-testdaten.jpg?width=750&amp;format=webp"></picture>'
    + '<a href="/media-da/media/files/testdaten.pdf">PDF</a>'
    + '<img src="/media-da/media/static/5423256-testdaten-1280x720.jpg">';
  assert.deepEqual(mediaRefs(html), [
    '/media/files/testdaten.pdf',
    '/media/static/5423256-testdaten-1280x720.jpg',
    '/media/static/a-testdaten.jpg',
    '/media/static/b-testdaten.png',
    '/media/static/b-testdaten@2x.png',
  ]);
});

test('mediaRefs: pictures elsewhere (www, content.da.live, data:) and other links are not DA files of the workspace', () => {
  assert.deepEqual(mediaRefs('<img src="https://www.deutsche-boerse.com/resource/blob/1/x.jpg"><img src="data:image/png;base64,AAA"><a href="/dbg-de/x">x</a>'), []);
  assert.deepEqual(mediaRefs(''), []);
  assert.deepEqual(mediaRefs(null), []);
});

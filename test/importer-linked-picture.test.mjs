import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkedPictureAlt, keepsCellPicture } from '../tools/importer/lib/linked-picture.js';

// order 189: www's QSB / QAR ambassadors table links each person's LinkedIn profile with a
// LinkedIn logo (an image as the link's only content, alt "This is an embedded image"). The table
// builder drops pictures in cells (company logos beside text), so 50 profile links vanished. A
// picture that is the only content of a link stays, and its alt names the link: the alt www gives
// it when that is words, else the service the link goes to.
test('keepsCellPicture: a picture that is a link\'s only content stays', () => {
  assert.equal(keepsCellPicture({ inLink: true, linkText: '' }), true);
  assert.equal(keepsCellPicture({ inLink: true, linkText: '   ' }), true);
});

test('keepsCellPicture: a picture beside text or outside a link is dropped as before', () => {
  assert.equal(keepsCellPicture({ inLink: true, linkText: 'Clearstream' }), false);
  assert.equal(keepsCellPicture({ inLink: false, linkText: '' }), false);
  assert.equal(keepsCellPicture({}), false);
});

test('linkedPictureAlt: words stay; a placeholder or file name gives the service name', () => {
  assert.equal(linkedPictureAlt({ alt: 'LinkedIn profile', href: 'https://www.linkedin.com/in/x' }), 'LinkedIn profile');
  assert.equal(linkedPictureAlt({ alt: 'This is an embedded image', href: 'https://www.linkedin.com/in/dr-x' }), 'LinkedIn');
  assert.equal(linkedPictureAlt({ alt: 'Dies ist ein eingebettetes Bild', href: 'https://de.linkedin.com/in/y' }), 'LinkedIn');
  assert.equal(linkedPictureAlt({ alt: 'linkedin-blue.png', href: 'https://www.xing.com/profile/z' }), 'XING');
  assert.equal(linkedPictureAlt({ alt: '', href: 'https://twitter.com/dbg' }), 'X');
  assert.equal(linkedPictureAlt({ alt: '', href: 'https://www.youtube.com/watch?v=1' }), 'YouTube');
});

test('linkedPictureAlt: another site is named by its host; a mail link by its address', () => {
  assert.equal(linkedPictureAlt({ alt: '', href: 'https://www.clearstream.com/en/about' }), 'clearstream.com');
  assert.equal(linkedPictureAlt({ alt: '', href: 'mailto:rb@example.com' }), 'rb@example.com');
  assert.equal(linkedPictureAlt({ alt: '', href: '' }), '');
  assert.equal(linkedPictureAlt({}), '');
});

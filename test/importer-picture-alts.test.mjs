import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pictureAlt } from '../tools/importer/lib/picture-alts.js';

// order 192: the financial markets solutions references pages show the business areas picture
// (2611452 EN, 2611454 DE), whose words www's alt does not give ("This is an embedded image"); the
// documents were given an alt saying what it shows by hand (order 189), which a re-import lost.
// A picture with such a written alt keeps it when www's alt is a placeholder, empty or a file name.
const EN = 'https://www.deutsche-boerse.com/resource/blob/2611452/824b7688fb2e6fa07b99f8fa315b1413/data/business-ares-en.png';
const DE = '/resource/blob/2611454/da5889f5038c54fbb2869532ff294ab6/data/geschaeftsfelder-de.png';

test('pictureAlt: a placeholder alt of a picture with a written alt gives the written one', () => {
  assert.match(pictureAlt({ src: EN, alt: 'This is an embedded image' }), /^Business areas around Information technology: Trading & Clearing \(financial derivatives/);
  assert.match(pictureAlt({ src: DE, alt: 'Dies ist ein eingebettetes Bild' }), /^Geschäftsfelder um Information Technology: Trading & Clearing \(Finanzderivate/);
  assert.match(pictureAlt({ src: DE, alt: '' }), /^Geschäftsfelder um/);
  assert.match(pictureAlt({ src: EN, alt: 'business-ares-en.png' }), /^Business areas around/);
  // every size www serves of it (the picture number is the same)
  assert.match(pictureAlt({ src: '/resource/image/2611452/uncropped/346/0/x/y/business-ares-en.png' }), /^Business areas around/);
});

test('pictureAlt: www\'s own words stay (the markets & services pages describe the picture)', () => {
  assert.equal(pictureAlt({ src: EN, alt: 'Business areas of Deutsche Börse Group' }), 'Business areas of Deutsche Börse Group');
});

test('pictureAlt: any other picture keeps www\'s alt as before (a file name is none)', () => {
  const other = '/resource/image/1859412/uncropped/346/0/a/b/futurama-prague-2-1280x776.png';
  assert.equal(pictureAlt({ src: other, alt: 'This is an embedded image' }), 'This is an embedded image');
  assert.equal(pictureAlt({ src: other, alt: 'Stagemodul-Test-Image_1920x1080__02.jpg' }), '');
  assert.equal(pictureAlt({ src: other, alt: 'Prague' }), 'Prague');
  assert.equal(pictureAlt({}), '');
});

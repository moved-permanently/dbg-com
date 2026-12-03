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
  const other = '/resource/image/1866992/uncropped/330/0/a/b/meeting-08-1280x776.png';
  // www's placeholder is no alt since order 194 (lib/alt-text.js)
  assert.equal(pictureAlt({ src: other, alt: 'This is an embedded image' }), '');
  assert.equal(pictureAlt({ src: other, alt: 'Stagemodul-Test-Image_1920x1080__02.jpg' }), '');
  assert.equal(pictureAlt({ src: other, alt: 'Prague' }), 'Prague');
  assert.equal(pictureAlt({}), '');
});

// the Prague pages' two pictures with words in them (order 192): the office building with the
// Deutsche Börse name on its roof, and the Deutsche Börse Group lettering on a glass front
test('pictureAlt: the Prague pictures with words in them keep their written alts', () => {
  assert.equal(pictureAlt({ src: '/resource/image/1859412/uncropped/346/0/a/b/futurama-prague-2-1280x776.png', alt: '' }), 'Deutsche Börse Group’s office building in Prague, with the Deutsche Börse name on its roof');
  assert.equal(pictureAlt({ src: '/resource/image/1866452/landscape_ratio16x9/1920/1080/a/b/prague-with-db-logo-1280x776.png', alt: '' }), 'The words Deutsche Börse Group on a glass front, people walking behind it');
  // the photos without words stay decorative
  assert.equal(pictureAlt({ src: '/resource/image/1866992/uncropped/330/0/a/b/meeting-08-1280x776.png', alt: '' }), '');
});

// order 194: the pictures that carry words or figures behind the 57 placeholder alts get an alt
// saying what they show, in the page's language: the 2001 IPO posters (on the German and the
// English 25-years page), the growth counters, the D7, ESG, values, remuneration, supplier portal
// and locations graphics. Portraits and photos without words stay decorative (empty alt).
test('pictureAlt: a picture shown on pages of both languages has an alt in each', () => {
  const poster = '/resource/image/4901052/uncropped/868/0/a/b/25-Years-IPO_Landing_Page_Kampagne_Motive_01_Technologie.jpg';
  assert.match(pictureAlt({ src: poster, alt: 'This is an embedded image', lang: 'de' }), /^Plakat der Börsengangskampagne 2001: eine fliegende Untertasse, „Wenn Sie mal von Außerirdischen entführt worden sind/);
  assert.match(pictureAlt({ src: poster, alt: 'This is an embedded image', lang: 'en' }), /^Poster of the 2001 IPO campaign: a flying saucer, "If you have ever been abducted by aliens/);
  // a page without a language reads German, as the group site's default
  assert.match(pictureAlt({ src: poster, alt: '' }), /^Plakat/);
});

test('pictureAlt: the counters say where they count to; the graphics give their words', () => {
  assert.equal(pictureAlt({ src: '/resource/image/4914876/x/238/85/a/b/dividends-238x85-de.gif', lang: 'de' }), 'Dividende je Aktie: von 0,36 € auf 4,00 €');
  assert.equal(pictureAlt({ src: '/resource/image/4925164/x/238/85/a/b/number-of-employees-238x85-en.gif', lang: 'en' }), 'Number of employees: from 1,123 to 16,475');
  assert.match(pictureAlt({ src: '/resource/blob/2798554/x/data/d7_de_690.jpg', alt: 'This is an embedded image', lang: 'de' }), /^Emission elektronischer Wertpapiere über D7/);
  assert.match(pictureAlt({ src: '/resource/image/4339414/x/1949/0/a/b/remuneration.jpg', lang: 'en' }), /Maximum remuneration: CEO EUR 12,000,000; ordinary Board members EUR 6,000,000\.$/);
});

test('pictureAlt: portraits and photos without words stay decorative', () => {
  assert.equal(pictureAlt({ src: '/resource/image/4887776/x/173/231/a/b/boris-rhein_173x231.jpg', alt: 'This is an embedded image', lang: 'de' }), '');
  assert.equal(pictureAlt({ src: '/resource/image/4934356/x/1280/720/a/b/db1-ventures-team-photo.jpg', alt: 'Dies ist ein eingebettetes Bild', lang: 'de' }), '');
});

// order 194: www's annual report pages give their CEO-letter quote and business-area pictures the
// alt "intro" (a word of the file name, intro-overview_en.png); the documents have an alt with the
// picture's words since order 176b, which a re-import lost. A single word from www says nothing
// about a picture that has a written alt: the written one wins; www's own sentences stay.
test('pictureAlt: a written alt wins over a single word of www\'s (intro)', () => {
  assert.match(pictureAlt({ src: '/resource/blob/2725778/x/data/intro-overview_en.png', alt: 'intro', lang: 'en' }), /^Quote from the letter from the CEO: “Although the environment was difficult/);
  assert.match(pictureAlt({ src: '/resource/blob/1502742/x/data/intro-overview_en.png', alt: 'intro', lang: 'en' }), /^Four linked circles: Pre-trading, Trading & clearing, Post-trading/);
  assert.equal(pictureAlt({ src: '/resource/image/2611452/x/346/0/a/b/business-ares-en.png', alt: 'Business areas of Deutsche Börse Group' }), 'Business areas of Deutsche Börse Group');
  // a picture without a written alt keeps www's word
  assert.equal(pictureAlt({ src: '/resource/image/1866992/x/330/0/a/b/meeting-08.png', alt: 'intro' }), 'intro');
});

// order 196: a weak alt from www (lib/weak-alt.js: a file-name token, a generic word, a credit, the
// page title or the heading above repeated, the same alt on another picture) counts as none: the
// picture's written alt, else empty
test('pictureAlt: a weak alt gives the written alt, or none', () => {
  assert.equal(pictureAlt({ src: '/resource/image/4314688/x/a.jpg', alt: 'SimCorp', weak: true }), 'SimCorp');
  assert.match(pictureAlt({
    src: '/resource/image/5337928/x/jp.jpg', alt: 'martinjoppen.de', weak: true, lang: 'en',
  }), /J\.P\. Morgan Asset Management/);
  assert.equal(pictureAlt({ src: '/resource/image/4319992/x/simcorp-stage-keyvisual.jpg', alt: 'SimCorp', weak: true }), '');
  assert.equal(pictureAlt({ src: '/resource/image/4035716/x/eckert.jpg', alt: 'Heike Eckert', weak: true }), '');
  // not weak: www's words stay as before
  assert.equal(pictureAlt({ src: '/resource/image/4319992/x/simcorp-stage-keyvisual.jpg', alt: 'SimCorp' }), 'SimCorp');
});

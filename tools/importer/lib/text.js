/*
 * Text helpers of the dbg importer. Unit tests: test/importer-text.test.mjs.
 */

// Latin-1 letters and signs, U+00A1 to U+00FF in code point order (HTML 4 names)
const LATIN1 = 'iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'.split(' ');

const NAMED = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  sbquo: '\u201a',
  ldquo: '\u201c',
  rdquo: '\u201d',
  bdquo: '\u201e',
  bull: '\u2022',
  hellip: '\u2026',
  euro: '\u20ac',
  trade: '\u2122',
  ...Object.fromEntries(LATIN1.map((name, i) => [name, String.fromCodePoint(0xa1 + i)])),
};

/** decodes one level of HTML entities (www sends some meta values encoded twice) */
export function decodeEntities(value) {
  return String(value ?? '').replace(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (m, name) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    // names are case-sensitive (&Ouml; / &ouml;); the six basic ones are also read in capitals
    return NAMED[name] ?? (/^(amp|lt|gt|quot|apos|nbsp)$/i.test(name) ? NAMED[name.toLowerCase()] : m);
  });
}

/**
 * a www meta value (order 131): decoded once, whitespace collapsed, null when nothing is left; an
 * empty Description row would stop Edge Delivery's description from the first paragraph
 */
export function metaText(value) {
  const t = decodeEntities(value).replace(/[\s\u00a0]+/g, ' ').trim();
  return t || null;
}

export default decodeEntities;

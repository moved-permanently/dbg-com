/**
 * German names of the data APIs' sources (meta.source, docs/api/README.md) for German pages.
 * The API keeps its English texts; the front end shows them in the page language. A source may
 * be a list ("Eurex circulars, Deutsche Börse press releases"): each part is mapped on its own.
 * Unit tests: test/source-names.test.mjs.
 */

const DE = {
  'Archive of the published pages': 'Archiv der veröffentlichten Seiten',
  'Published page (Edge Delivery Services)': 'Veröffentlichte Seite (Edge Delivery Services)',
  'Query indexes of the brand sites': 'Seitenindizes der Markenseiten',
  'Simulated index feed for the demo (previous close: Eurex)': 'Simulierter Indexfeed für die Demo (Vortagesschluss: Eurex)',
  'Xetra tradable instruments and Eurex products (public reference data) plus invented certificates and warrants (test data)':
    'Handelbare Xetra-Instrumente und Eurex-Produkte (öffentliche Referenzdaten) sowie erfundene Zertifikate und Optionsscheine (Testdaten)',
  'Eurex circulars': 'Eurex-Rundschreiben',
  'Deutsche Börse press releases': 'Pressemitteilungen der Deutsche Börse',
  'Deutsche Börse ad-hoc announcements': 'Ad-hoc-Meldungen der Deutsche Börse',
  'Deutsche Börse notifications of major holdings': 'Stimmrechtsmitteilungen der Deutsche Börse',
  'Deutsche Börse other regulatory announcements': 'Sonstige regulatorische Meldungen der Deutsche Börse',
  'Demo feed imports': 'Importe aus dem Demo-Feed',
  // order 145: www's Service Status (/api/service-status)
  'Service Status of www.deutsche-boerse.com (automatically generated messages; times CE(S)T)':
    'Service-Status von www.deutsche-boerse.com (automatisch generierte Meldungen; Uhrzeiten ME(S)Z)',
};

/** the source text in the page language: German names on German pages, the API text otherwise */
// eslint-disable-next-line import/prefer-default-export
export function localSource(source, lang) {
  const text = String(source || '');
  if (!String(lang || '').toLowerCase().startsWith('de') || !text) return text;
  if (DE[text]) return DE[text];
  return text.split(', ').map((part) => DE[part] || part).join(', ');
}

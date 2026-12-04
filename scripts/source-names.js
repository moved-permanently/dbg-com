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
  // order 163: /api/search (order 128) names its ranking too; German as a whole, not in parts
  'Query indexes of the brand sites, ranked as the site search': 'Seitenindizes der Markenseiten, in der Reihenfolge der Seitensuche',
  'Simulated index feed for the demo (previous close: Eurex)': 'Simulierter Indexfeed für die Demo (Vortagesschluss: Eurex)',
  'Xetra tradable instruments and Eurex products (public reference data) plus invented certificates and warrants (test data)':
    'Handelbare Xetra-Instrumente und Eurex-Produkte (öffentliche Referenzdaten) sowie erfundene Zertifikate und Optionsscheine (Testdaten)',
  'Eurex circulars': 'Eurex-Rundschreiben',
  // order 163: the Eurex news list (/ex-de/ressourcen/news), as news.js names it for German feeds
  'Eurex news': 'Eurex-News',
  'Deutsche Börse press releases': 'Pressemitteilungen der Deutsche Börse',
  'Deutsche Börse ad-hoc announcements': 'Ad-hoc-Meldungen der Deutsche Börse',
  'Deutsche Börse notifications of major holdings': 'Stimmrechtsmitteilungen der Deutsche Börse',
  'Deutsche Börse other regulatory announcements': 'Sonstige regulatorische Meldungen der Deutsche Börse',
  'Demo feed imports': 'Importe aus dem Demo-Feed',
  // order 145: www's Service Status (/api/service-status)
  'Service Status of www.deutsche-boerse.com (automatically generated messages; times CE(S)T)':
    'Service-Status von www.deutsche-boerse.com (automatisch generierte Meldungen; Uhrzeiten ME(S)Z)',
  // order 162: the Import Center's vendor list and suspensions (/api/vendors, /api/suspensions)
  'DBG Import Center, plans 367 (information products) and 250 (vendor products); vendor names and addresses matched from the public vendor list of Market Data + Services':
    'DBG Import Center, Pläne 367 (Informationsprodukte) und 250 (Vendor-Produkte); Namen und Adressen der Vendoren aus der öffentlichen Vendor-Liste von Market Data + Services zugeordnet',
  // order 198: the vendor master (plan 187) names the vendor numbers first
  'DBG Import Center, plans 367 (information products), 250 (vendor products) and 187 (vendor master); a vendor number the master lacks is named from the public vendor list of Market Data + Services when its products match':
    'DBG Import Center, Pläne 367 (Informationsprodukte), 250 (Vendor-Produkte) und 187 (Vendor-Stammdaten); eine Vendor-Nummer, die die Stammdaten nicht haben, wird aus der öffentlichen Vendor-Liste von Market Data + Services benannt, wenn ihre Produkte übereinstimmen',
  'DBG Import Center, plan 394 (suspension files) and the public daily notice PDF (Bekanntmachung Freiverkehr)':
    'DBG Import Center, Plan 394 (Aussetzungsdateien) und die öffentliche tägliche Bekanntmachung als PDF (Bekanntmachung Freiverkehr)',
};

/** the source text in the page language: German names on German pages, the API text otherwise */
// eslint-disable-next-line import/prefer-default-export
export function localSource(source, lang) {
  const text = String(source || '');
  if (!String(lang || '').toLowerCase().startsWith('de') || !text) return text;
  if (DE[text]) return DE[text];
  return text.split(', ').map((part) => DE[part] || part).join(', ');
}

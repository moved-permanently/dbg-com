/**
 * UI labels the shared blocks write themselves (not authored), in the page language
 * (<html lang>, see scripts/lang.js). German is the default: the group site keeps its strings.
 * Unit tests: test/labels.test.mjs.
 */
const LABELS = {
  de: {
    share: 'Teilen',
    print: 'Drucken',
    previous: 'Zurück',
    skipToContent: 'Zum Inhalt springen',
    next: 'Weiter',
    slide: 'Bild',
    subnav: 'Unternavigation',
    // the header (blocks/header/header.js)
    overview: 'Überblick',
    close: 'Schließen',
    back: 'Zurück',
    mainNav: 'Hauptnavigation',
    metaNav: 'Metanavigation',
    mobileNav: 'Mobile Navigation',
    search: 'Suchen',
    searchSite: 'Website durchsuchen',
    searchSecurities: 'Wertpapiersuche',
    account: 'Konto',
    accessibility: 'Barrierefreiheit (Eye-Able)',
    menu: 'Menü',
    // the glossary (blocks/glossary/glossary.js), Börsenlexikon
    glossaryPlaceholder: 'Vertrauen in Märkte finden.',
    glossaryMissing: 'Input is missing',
    glossaryReset: 'Reset',
    glossaryResults: 'Ergebnisse',
    glossaryPerPage: 'Ergebnisse pro Seite',
    glossarySort: 'Sortieren',
    glossaryTitleAsc: 'Titel aufsteigend',
    glossaryTitleDesc: 'Titel absteigend',
    glossaryRelevance: 'Relevanz',
    glossaryPages: 'Seiten',
    // the cards variant `more` (blocks/cards), Insights
    showMore: 'Mehr anzeigen',
    showLess: 'Weniger anzeigen',
  },
  en: {
    share: 'Share',
    print: 'Print',
    previous: 'Previous',
    skipToContent: 'Skip to content',
    next: 'Next',
    slide: 'Slide',
    subnav: 'Sub-navigation',
    overview: 'Overview',
    close: 'Close',
    back: 'Back',
    mainNav: 'Main navigation',
    metaNav: 'Meta navigation',
    mobileNav: 'Mobile navigation',
    search: 'Search',
    searchSite: 'Search the website',
    searchSecurities: 'Security search',
    account: 'Account',
    accessibility: 'Accessibility (Eye-Able)',
    menu: 'Menu',
    // the glossary, as the English page on www words it
    glossaryPlaceholder: 'Find trust in markets.',
    glossaryMissing: 'Input is missing',
    glossaryReset: 'Reset',
    glossaryResults: 'results',
    glossaryPerPage: 'Hits per page',
    glossarySort: 'Sort',
    glossaryTitleAsc: 'Title ascending',
    glossaryTitleDesc: 'Title descending',
    glossaryRelevance: 'Relevance',
    glossaryPages: 'Pages',
    showMore: 'Show more',
    showLess: 'Show less',
  },
};

/** The label `key` in `lang` ("en", "en-GB", "de"); German when the language is unknown. */
export function label(key, lang = 'de') {
  const primary = String(lang || '').toLowerCase().split('-')[0];
  const set = LABELS[primary] || LABELS.de;
  return set[key] || LABELS.de[key] || key;
}

/** The label `key` in the language of this page. */
export const pageLabel = (key) => label(key, document.documentElement.lang);

export default label;

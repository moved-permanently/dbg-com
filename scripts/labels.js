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
    next: 'Weiter',
    slide: 'Bild',
    subnav: 'Unternavigation',
  },
  en: {
    share: 'Share',
    print: 'Print',
    previous: 'Previous',
    next: 'Next',
    slide: 'Slide',
    subnav: 'Sub-navigation',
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

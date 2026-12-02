/*
 * Pure parts of the service-status block (order 144): the words for the status squares (a square
 * never says its state by colour alone), the legend and the tabs in the page language.
 * Unit tests: test/api-service-status.test.mjs.
 */

const WORDS = {
  en: {
    available: 'Available', pending: 'Pending', 'stand-by': 'Stand-by', error: 'Not available right now.',
  },
  de: {
    available: 'Verfügbar', pending: 'Ausstehend', 'stand-by': 'Stand-by', error: 'Zurzeit nicht verfügbar.',
  },
};
const langOf = (lang) => (String(lang || '').toLowerCase().startsWith('de') ? 'de' : 'en');

/** the word for a status (available, pending, stand-by) in the page language; '' for none */
export function statusText(status, lang) {
  return (status && WORDS[langOf(lang)][status]) || '';
}

/** { legend, tabs }: the answer of /api/service-status for the block, the first tab selected */
export function serviceStatusView(body, lang) {
  const l = langOf(lang);
  return {
    legend: ['available', 'pending', 'stand-by'].map((status) => ({ status, label: WORDS[l][status] })),
    tabs: (body?.tabs || []).map((t, i) => ({
      ...t, selected: i === 0, error: t.error ? WORDS[l].error : null,
    })),
  };
}

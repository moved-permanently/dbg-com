/**
 * Accessible names the code gives where the authored content has none: icon-only controls
 * (header search, account, Eye-Able, menu; the career search submit) and iframe titles.
 * German unless the page is English. Unit tests: test/a11y-labels.test.mjs.
 */

const LABELS = {
  de: {
    search: 'Suche',
    account: 'Konto',
    accessibility: 'Barrierefreiheit (Eye-Able)',
    menu: 'Menü',
    submitSearch: 'Suchen',
  },
  en: {
    search: 'Search',
    account: 'Account',
    accessibility: 'Accessibility (Eye-Able)',
    menu: 'Menu',
    submitSearch: 'Search',
  },
};

const isEnglish = (lang) => String(lang || '').slice(0, 2).toLowerCase() === 'en';

/** names of the icon-only controls in the page language */
export const controlLabels = (lang) => ({ ...(isEnglish(lang) ? LABELS.en : LABELS.de) });

const looksLikeAddress = (text) => /^(https?:\/\/|www\.)|^[\w-]+(\.[\w-]+)+(\/|$)/i.test(text);

/** an iframe title: the heading, else a link text that is no address, else the embedded site */
export function frameTitle(parts, lang) {
  const { heading, linkText, href } = parts || {};
  const h = String(heading || '').trim();
  if (h) return h;
  const t = String(linkText || '').trim();
  if (t && !looksLikeAddress(t)) return t;
  const base = isEnglish(lang) ? 'Embedded content' : 'Eingebetteter Inhalt';
  try {
    return `${base} ${isEnglish(lang) ? 'from' : 'von'} ${new URL(href).hostname}`;
  } catch {
    return base;
  }
}

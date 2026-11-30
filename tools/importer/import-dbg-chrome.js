/* eslint-disable */
/* global WebImporter */
/*
 * Import script for the chrome documents of the group site (parsers/dbg-chrome.js): run on the
 * homepage it returns the nav of its language (/nav for /dbg-de, /dbg-en/nav for /dbg-en), on the
 * markets & services landing page the footer (/footer, /dbg-en/footer), and on a page whose
 * sidebar has its own contact (investor relations, media) the sidebar contact fragment (/fragments/sidebar-contact-ir|media[-en]).
 * Links into the imported set become site paths, as on the pages.
 */
import { navSections, footerSections, sidebarContact } from './parsers/dbg-chrome.js';
import PAGES from './data/dbg-pages.js';
import DE_PATHS from './data/dbg-de-paths.js';
import { sanitizePath, localPath } from './lib/paths.js';

const CONTACT = { 'investor-relations': 'ir', media: 'media' };

function documentOf(document, sections) {
  const main = document.createElement('div');
  sections.forEach((nodes, i) => {
    if (i) main.append(document.createElement('hr'));
    nodes.forEach((n) => main.append(n));
  });
  return main;
}

function localize(root, set, url) {
  root.querySelectorAll('a[href]').forEach((x) => {
    const href = x.getAttribute('href');
    if (/^(mailto|tel):/i.test(href) || href.startsWith('#')) return;
    const local = localPath(href, set, url);
    if (local) x.setAttribute('href', local);
    else { try { x.setAttribute('href', new URL(href, url).href); } catch (e) { /* keep */ } }
  });
  return root;
}

export default {
  transform: ({ document, url, params }) => {
    const source = params?.originalURL || url;
    const path = sanitizePath(new URL(source).pathname);
    const [, folder, section] = path.split('/');
    const lang = folder === 'dbg-en' ? 'en' : 'de';
    const prefix = lang === 'en' ? '/dbg-en' : '';
    const set = new Set(lang === 'en' ? PAGES.pages.map((p) => p.en) : DE_PATHS);
    const out = [];
    // the nav from the homepage; the footer from a section landing page (the homepage has no brand band)
    if (!section) {
      out.push({ element: localize(documentOf(document, navSections(document, document, lang)), set, source), path: `${prefix}/nav` });
    } else if (/^(maerkte-services|markets-services)$/.test(section) && !path.split('/')[3]) {
      out.push({ element: localize(documentOf(document, footerSections(document, document)), set, source), path: `${prefix}/footer` });
    } else if (CONTACT[section] && !path.split('/')[3]) {
      out.push({ element: localize(documentOf(document, sidebarContact(document, document)), set, source), path: `/fragments/sidebar-contact-${CONTACT[section]}${lang === 'en' ? '-en' : ''}` });
    }
    return out;
  },
};

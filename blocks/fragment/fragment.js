/*
 * Fragment Block
 * Include content on a page as a fragment.
 * https://www.aem.live/developer/block-collection/fragment
 */

// eslint-disable-next-line import/no-cycle
import {
  decorateMain,
} from '../../scripts/scripts.js';

import {
  loadSections,
} from '../../scripts/aem.js';
import { sharedSource, sectionsToHtml } from '../../scripts/shared-content.js';

/**
 * A fragment of the other brand's site (content shared by both brands): its sections from that
 * brand host's content API (JSON, CORS), rebuilt as authored markup and decorated here.
 */
async function loadSharedFragment(url) {
  try {
    const resp = await fetch(url, { headers: { accept: 'application/json' } });
    if (!resp.ok) return null;
    const json = await resp.json();
    const main = document.createElement('main');
    main.innerHTML = sectionsToHtml(json.sections);
    if (!main.children.length) return null;
    decorateMain(main);
    await loadSections(main);
    return main;
  } catch (e) {
    return null;
  }
}

/**
 * Loads a fragment: a path of this site, or a link to a fragment of the other brand's site.
 * @param {string} path The path (or link) to the fragment
 * @returns {HTMLElement} The root element of the fragment
 */
export async function loadFragment(path) {
  const source = sharedSource(path, window.location.hostname);
  if (source?.kind === 'api') return loadSharedFragment(source.url);
  if (source?.kind === 'local') path = source.path; // eslint-disable-line no-param-reassign
  if (path && path.startsWith('/') && !path.startsWith('//')) {
    const resp = await fetch(`${path}.plain.html`);
    if (resp.ok) {
      const main = document.createElement('main');
      main.innerHTML = await resp.text();

      // reset base path for media to fragment base
      const resetAttributeBase = (tag, attr) => {
        main.querySelectorAll(`${tag}[${attr}^="./media_"]`).forEach((elem) => {
          elem[attr] = new URL(elem.getAttribute(attr), new URL(path, window.location)).href;
        });
      };
      resetAttributeBase('img', 'src');
      resetAttributeBase('source', 'srcset');

      decorateMain(main);
      await loadSections(main);
      return main;
    }
  }
  return null;
}

export default async function decorate(block) {
  const link = block.querySelector('a');
  const path = link ? link.getAttribute('href') : block.textContent.trim();
  const fragment = await loadFragment(path);
  if (!fragment) return;

  const wrapper = block.closest('.fragment-wrapper');
  const section = wrapper.closest('.section');

  if (section && section.children.length === 1) {
    // fragment is the ONLY child of its section; replace the whole section
    section.replaceWith(...fragment.childNodes);
  } else {
    // fragment shares section with other children; flatten children into it
    fragment.querySelectorAll(':scope > .section').forEach((fragSection) => {
      [...fragSection.childNodes].forEach((child) => wrapper.before(child));
    });
    wrapper.remove();
  }
}

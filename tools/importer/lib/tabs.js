/**
 * www pe14 tabs can nest: a tabs module inside one of another module's panels (Publications: the
 * year tabs inside "Statements and Position Papers"; Frankfurt Stock Exchange: the vertical history
 * tabs inside the History panel). Order 94. Unit tests: test/importer-tabs-own.test.mjs.
 */

/**
 * The buttons or panels that belong to this tabs module: those not inside one of its own panels
 * (.content-container), where a nested module keeps its buttons and panels.
 */
export function ownItems(items, element) {
  return (items || []).filter((n) => {
    const host = n.parentElement?.closest('.content-container');
    return !host || !element.contains(host);
  });
}

/**
 * the active panel of this tabs module (order 168): its own active panel, else its first own
 * panel; an active panel of a nested module does not count (the FWB tab pages hold the history
 * tab's vertical tabs, whose active panel comes first in the page)
 */
export function activePanel(panels, element) {
  const own = ownItems(panels, element);
  return own.find((p) => /(^|\s)active(\s|$)/.test(p.className || '')) || own[0] || null;
}

const TABS = '[data-module="pe14-tabs"]';
const CARD = '.dbg-grid-container > div:has(> .teaser-content)';
const CONTACT = '.grid-item:has(> .contact-block.normal-contact)';
const MAGAZINE = '.row-one-slot:has(.magazine-item)';

/**
 * the www modules a page-tab panel takes besides its text, in page order (order 140: a picture
 * slider, m01-stage, is a stage block in the panel, as on the page: the X-Lounge pictures of
 * Strategische Veranstaltungsformate). Unit tests: test/importer-panel-parts.test.mjs.
 */
export const panelParts = () => [TABS, '.dbg-headline-container', '.contact-big-teaser', '.eurex-document-teaser-container',
  '.teaserBox.furtherInformation', '.furtherInformation-outer-container', CARD, CONTACT, MAGAZINE, '[data-module="m01-stage"]',
  // order 168: an accordion of the panel (FWB Marktaufsicht: in its dbg-main-after-section)
  '.accordion-navigation-container'];

export default ownItems;

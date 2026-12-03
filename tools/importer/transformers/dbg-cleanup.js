/* eslint-disable */
/* global WebImporter */
/*
 * dbg cleanup: keeps only the content regions of a www.deutsche-boerse.com page, in page order:
 * the breadcrumb, the sub-navigation and the sections of div.main (and bare content containers
 * right under it) except the sidebar and the modal. Header, flyout navigation, footer, print-only parts, QR codes and scripts are dropped.
 */
const REGIONS = [
  '.breadcrumb[data-module="pe06-breadcrumb"], [data-module="pe06-breadcrumb"]',
  '.sub-navi--outer',
  'div.main > section.dbg-headline-content-section',
  'div.main > section.dbg-main-section',
  'div.main > section.dbg-main-after-section',
  // the grey "Weitere Informationen" box before the footer (order 166: HV 2021, DB1 Ventures)
  'div.main > section.dbg-footer-before-content-section',
  'div.main > section.dbg-footer-content-section',
  // some pages hold content in a bare container right under div.main (board overview)
  'div.main > div.dbg-outer-content-container',
];
const DROP = [
  'script', 'style', 'noscript', 'link', '.show-on-print', '.qrcodePDF', '[data-module="qr-code"]',
  '.print-preview-controls', '.slider-button', '.stage-slider-arrow-controls-container',
  '.stage-slider-bullet-container', '[data-module="m12-print"]', '.share-as-text',
  // the cookie banner script's cookie list (injected at runtime into the privacy pages)
  '[id^="cookiescript"]', '[class^="cookiescript"]',
];

export default function transform(hookName, element, payload) {
  if (hookName !== 'beforeTransform') return;
  const { document } = payload;
  const main = document.createElement('main');
  const seen = [];
  REGIONS.forEach((sel) => {
    document.querySelectorAll(sel).forEach((el) => {
      const region = sel.includes('pe06') ? (el.closest('.breadcrumb') || el) : el;
      if (seen.includes(region) || seen.some((s) => s.contains(region))) return;
      seen.push(region);
    });
  });
  // in page order
  seen.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)).forEach((region) => main.append(region));
  DROP.forEach((sel) => main.querySelectorAll(sel).forEach((n) => n.remove()));
  element.replaceChildren(main);
}

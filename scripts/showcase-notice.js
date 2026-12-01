/**
 * Showcase notice: a modal telling visitors that this site is a technical showcase, not an official
 * website of its brand (Deutsche Börse Group, Eurex: brandFor). German on German pages, English
 * otherwise. Ported from the Lufthansa replica
 * (moved-permanently/lh-com scripts/showcase-notice.js).
 *
 * - Started from loadDelayed() (scripts/scripts.js); acknowledged visitors get the demo badge
 *   (scripts/demo-badge.js) instead.
 * - Native <dialog> with showModal(); only "Verstanden" / "I understand" closes it (Escape and
 *   other close requests reopen it).
 * - The button stores 'dbg-showcase-acknowledged' in localStorage, so the notice shows once per
 *   browser, and shrinks into the demo badge in the bottom right corner.
 * - Never inside iframes (DA preview, Experience Workspace) or under /tools/.
 * - aem.js is imported on demand, so the pure functions run under node.
 */
import { brandFor, ofBrand } from './brand.js';

export { brandFor };

export const STORAGE_KEY = 'dbg-showcase-acknowledged';

const TEXTS = {
  en: {
    title: 'Technical showcase',
    text: (brand) => `This page is a technical showcase, not an official ${brand} website. It is for demonstration purposes only.`,
    button: 'I understand',
  },
  de: {
    title: 'Technische Demo',
    text: (brand) => `Diese Seite ist eine technische Demo, keine offizielle Website ${ofBrand(brand)}. Sie dient nur zu Demonstrationszwecken.`,
    button: 'Verstanden',
  },
};

/** The notice's language and texts for a brand and the page's <html lang>. */
export function noticeTexts(brand, htmlLang) {
  const lang = String(htmlLang || '').slice(0, 2).toLowerCase() === 'de' ? 'de' : 'en';
  const t = TEXTS[lang];
  return {
    lang, title: t.title, text: t.text(brand), button: t.button,
  };
}

/** Whether the notice (and the badge) belong in a page view. */
export function noticeApplies({ framed, pathname }) {
  return !framed && !pathname.startsWith('/tools/');
}

export function isAcknowledged() {
  try {
    return Boolean(window.localStorage.getItem(STORAGE_KEY));
  } catch (e) {
    return false;
  }
}

function acknowledge() {
  try {
    window.localStorage.setItem(STORAGE_KEY, new Date().toISOString());
  } catch (e) {
    // storage blocked: the notice closes for this page view only
  }
}

const currentView = () => ({
  framed: window.self !== window.top,
  pathname: window.location.pathname,
});

function buildDialog() {
  const texts = noticeTexts(brandFor(window.location.hostname), document.documentElement.lang);
  const dialog = document.createElement('dialog');
  dialog.className = 'showcase-notice';
  dialog.lang = texts.lang;
  dialog.setAttribute('aria-labelledby', 'showcase-notice-title');
  dialog.setAttribute('aria-describedby', 'showcase-notice-text');
  dialog.setAttribute('closedby', 'none');

  const title = document.createElement('h2');
  title.id = 'showcase-notice-title';
  title.className = 'showcase-notice-title';
  title.textContent = texts.title;

  const text = document.createElement('p');
  text.id = 'showcase-notice-text';
  text.className = 'showcase-notice-text';
  text.textContent = texts.text;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button showcase-notice-button';
  button.textContent = texts.button;

  dialog.append(title, text, button);
  return { dialog, button };
}

let shown = false;

/** Shows the notice, or the demo badge when the visitor has acknowledged it before. */
export default async function showShowcaseNotice() {
  if (shown || !noticeApplies(currentView())) return;
  shown = true;
  if (isAcknowledged()) {
    const brand = brandFor(window.location.hostname);
    import('./demo-badge.js').then(({ default: showDemoBadge }) => showDemoBadge({ brand }));
    return;
  }
  const { loadCSS } = await import('./aem.js');
  await loadCSS(`${window.hlx.codeBasePath}/styles/showcase-notice.css`);

  const { dialog, button } = buildDialog();
  let confirmed = false;
  dialog.addEventListener('cancel', (e) => e.preventDefault());
  dialog.addEventListener('close', () => {
    if (!confirmed && dialog.isConnected) dialog.showModal();
  });
  button.addEventListener('click', (e) => {
    confirmed = true;
    // closed by keyboard (Enter or Space: detail 0): the next Tab must not start at the end of
    // the page, where the dialog was; focus goes to the skip link at the top (order 72)
    const byKeyboard = e.detail === 0;
    acknowledge();
    const from = dialog.getBoundingClientRect();
    dialog.close();
    dialog.remove();
    document.documentElement.classList.remove('showcase-notice-open');
    const brand = brandFor(window.location.hostname);
    import('./demo-badge.js').then(({ default: showDemoBadge }) => showDemoBadge({ brand, from }));
    if (byKeyboard) document.querySelector('.skip-link')?.focus();
  });

  document.body.append(dialog);
  document.documentElement.classList.add('showcase-notice-open');
  dialog.showModal();
}

import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
  buildBlock,
  getMetadata,
} from './aem.js';
import { pageLanguage, partLanguage } from './lang.js';
import { sectionMetadata } from './section-metadata.js';
import { label } from './labels.js';

if (window.trustedTypes && window.trustedTypes.createPolicy) {
  const innerTT = window.trustedTypes.createPolicy('tt-inner', {
    createHTML: (s) => s, // avoid stack overflow
  });

  window.trustedTypes.createPolicy('default', {
    createHTML: (input, type, sink) => {
      let processedInput = input;
      if (/srcdoc\s*=/i.test(processedInput)) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('iframe[srcdoc]').forEach((el) => el.removeAttribute('srcdoc'));
        processedInput = doc.body.innerHTML;
      }
      if (sink.includes('createContextualFragment') || sink.includes('Document write')) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('script').forEach((el) => el.remove());
        processedInput = doc.body.innerHTML;
      }
      return processedInput;
    },
    createScriptURL: (input) => input,
    createScript: (input) => input,
  });
}

/**
 * load fonts.css and set a session storage flag
 */
async function loadFonts() {
  await loadCSS(`${window.hlx.codeBasePath}/styles/fonts.css`);
  try {
    if (!window.location.hostname.includes('localhost')) sessionStorage.setItem('fonts-loaded', 'true');
  } catch (e) {
    // do nothing
  }
}

/**
 * Turns `/widgets/...` links into widget blocks.
 * @param {Element} main The container element
 */
function buildWidgetAutoBlocks(main) {
  const widgetLinks = [...main.querySelectorAll('a[href*="/widgets/"]')];
  widgetLinks.forEach((link) => {
    if (link.closest('.widget')) return;
    const newLink = link.cloneNode(true);
    const widgetBlock = buildBlock('widget', { elems: [newLink] });
    const p = link.closest('p');
    if (
      p
      && p.querySelectorAll('a').length === 1
      && p.querySelector('a') === link
      && p.textContent.trim() === link.textContent.trim()
    ) {
      p.replaceWith(widgetBlock);
    } else {
      link.replaceWith(widgetBlock);
    }
  });
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks(main) {
  try {
    // auto load `*/fragments/*` references
    const fragments = [...main.querySelectorAll('a[href*="/fragments/"]')].filter((f) => !f.closest('.fragment'));
    if (fragments.length > 0) {
      // eslint-disable-next-line import/no-cycle
      import('../blocks/fragment/fragment.js').then(({ loadFragment }) => {
        fragments.forEach(async (fragment) => {
          try {
            const { pathname } = new URL(fragment.href);
            const frag = await loadFragment(pathname);
            fragment.parentElement.replaceWith(...frag.children);
          } catch (error) {
            // eslint-disable-next-line no-console
            console.error('Fragment loading failed', error);
          }
        });
      });
    }
    buildWidgetAutoBlocks(main);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates formatted links to style them as buttons.
 * @param {HTMLElement} main The main container element
 */
function decorateButtons(main) {
  main.querySelectorAll('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent;
    const p = a.closest('p');
    const text = a.textContent.trim();

    // quick structural checks
    if (a.querySelector('img') || p.textContent.trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location).href) return;
    } catch { /* continue */ }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) { // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Applies `Section Metadata` tables (style -> section classes, other rows -> data attributes)
 * and removes them; the vendored aem.js does not. Runs after decorateSections.
 * @param {Element} main The main element
 */
function decorateSectionMetadata(main) {
  main.querySelectorAll(':scope > .section > div > .section-metadata').forEach((meta) => {
    const section = meta.closest('.section');
    const rows = [...meta.children].map((row) => [...row.children].map((c) => c.textContent));
    const { classes, data } = sectionMetadata(rows);
    section.classList.add(...classes);
    Object.assign(section.dataset, data);
    meta.parentElement.remove();
  });
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
// eslint-disable-next-line import/prefer-default-export
export function decorateMain(main) {
  // BYOM pages (feed imports via the Worker overlay) keep their metadata block in the body after
  // the admin copied it into the head; left in, it is loaded as a block that does not exist (404)
  main.querySelectorAll(':scope > div > .metadata').forEach((meta) => meta.remove());
  decorateIcons(main);
  buildAutoBlocks(main);
  decorateSections(main);
  decorateSectionMetadata(main);
  decorateBlocks(main);
  decorateButtons(main);
}

/*
 * Experiments, audiences and campaigns: plugins/experimentation (adobe/aem-experimentation 2.0.0,
 * git subtree). The plugin and the audiences are imported only when the page metadata (or a
 * section metadata key) asks for an experiment, an audience or a campaign, so every other page
 * has no extra request and no layout change.
 * Forcing a variant: ?experiment=<id>/<variant>, ?audience=<name>.
 */
const experimentationRequested = () => Boolean(document.head.querySelector(
  '[name^="experiment"],[name^="campaign-"],[name^="audience-"],[property^="campaign:"],[property^="audience:"]',
)) || [...document.querySelectorAll('.section-metadata > div > div:first-child')]
  .some((d) => /^\s*(experiment|campaign|audience)/i.test(d.textContent));

let experimentation = null;

/** runs the page's experiment / audience before the main content is decorated */
async function runExperimentation(doc) {
  if (!experimentationRequested()) return;
  try {
    const [plugin, { createAudiences }] = await Promise.all([
      // eslint-disable-next-line import/no-relative-packages
      import('../plugins/experimentation/src/index.js'),
      import('./audiences.js'),
    ]);
    const storage = {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    };
    const config = {
      prodHost: 'deutsche-boerse.goeslive.today',
      audiences: createAudiences({ storage, width: () => window.innerWidth }),
    };
    experimentation = { plugin, config };
    await plugin.loadEager(doc, config);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Experimentation failed', error);
  }
}

/**
 * A skip link before the header (order 72): the first Tab stop of every page jumps over the
 * header and its megamenu to the main content. Shown only while it has focus (styles.css).
 * @param {Element} main the main element
 */
function addSkipLink(main) {
  if (document.querySelector('.skip-link')) return;
  const a = document.createElement('a');
  a.className = 'skip-link';
  a.href = '#main';
  a.textContent = label('skipToContent', document.documentElement.lang);
  main.id ||= 'main';
  main.tabIndex = -1;
  a.addEventListener('click', (e) => {
    e.preventDefault();
    main.focus();
  });
  document.body.prepend(a);
  // keyboard-nav on <html> while the visitor moves with Tab: focus rings that browsers would
  // also draw after a click (text fields) show only then, so mouse users see no change
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') document.documentElement.classList.add('keyboard-nav');
  });
  document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keyboard-nav'));
  // a frame that has focus matches neither :focus nor :focus-within in this page (its content
  // is another document): while focus is inside one, it carries frame-focus (styles.css)
  const markFrame = () => {
    document.querySelectorAll('iframe.frame-focus').forEach((f) => f.classList.remove('frame-focus'));
    if (document.activeElement?.tagName === 'IFRAME') document.activeElement.classList.add('frame-focus');
  };
  // focus moving from one frame into the next sends this page no event: while focus is outside
  // the page, the mark follows document.activeElement every 200 ms; it stops on the way back
  let watch;
  window.addEventListener('blur', () => {
    setTimeout(markFrame);
    clearInterval(watch);
    watch = setInterval(markFrame, 200);
  });
  window.addEventListener('focus', () => {
    clearInterval(watch);
    markFrame();
  });
  document.addEventListener('focusin', markFrame);
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc) {
  import('./martech.js').then((m) => m.loadConsent());
  document.documentElement.lang = pageLanguage({
    meta: getMetadata('lang'), path: window.location.pathname, hostname: window.location.hostname,
  });
  decorateTemplateAndTheme();
  await runExperimentation(doc);
  // brand theme with its own stylesheet: Theme metadata `eurex` -> body.eurex -> styles/eurex.css
  if (document.body.classList.contains('eurex')) {
    await loadCSS(`${window.hlx.codeBasePath}/styles/eurex.css`).catch(() => {});
  }
  const main = doc.querySelector('main');
  if (main) {
    // main content in another language than the page (Content Language metadata, WCAG 3.1.2)
    const part = partLanguage(getMetadata('content-language'), document.documentElement.lang);
    if (part) main.lang = part;
    // the news lists' first /api/news request starts now, not after the block's modules (order
    // 177); copies of the blocks, since the block clears its rows when it decorates
    const feeds = [...main.querySelectorAll('div.news-feed')].map((b) => b.cloneNode(true));
    if (feeds.length) {
      const lang = document.documentElement.lang || 'de';
      import('./news-prefetch.js').then((m) => m.prefetchNews(feeds.map(m.feedRows), lang)).catch(() => {});
    }
    decorateMain(main);
    addSkipLink(main);
    document.body.classList.add('appear');
    await loadSection(main.querySelector('.section'), waitForFirstImage);
  }

  try {
    /* if desktop (proxy for fast connection) or fonts already loaded, load fonts.css */
    if (window.innerWidth >= 900 || sessionStorage.getItem('fonts-loaded')) {
      loadFonts();
    }
  } catch (e) {
    // do nothing
  }
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc) {
  loadHeader(doc.querySelector('body > header'));

  const main = doc.querySelector('main');
  await loadSections(main);
  // wide tables scroll sideways in their own box, reachable by keyboard (every page); Eurex pages
  // also get their header cells marked
  if (main.querySelector('.table-wrapper')) {
    const eurex = document.body.classList.contains('eurex');
    import('./eurex-tables.js').then(({ default: decorateWideTables }) => decorateWideTables(main, { headers: eurex })).catch(() => {});
  }

  const { hash } = window.location;
  const element = hash ? doc.getElementById(hash.substring(1)) : false;
  if (hash && element) element.scrollIntoView();

  loadFooter(doc.querySelector('body > footer'));

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  loadFonts();
  // the plugin's simulation panel (AEM Sidekick, preview hosts only), on experiment pages only
  if (experimentation) experimentation.plugin.loadLazy(doc, experimentation.config).catch(() => {});
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed() {
  import('./consent-check.js');
  // load anything that can be postponed to the latest here
  // showcase notice ("keine offizielle Website"), or the demo badge once acknowledged
  window.setTimeout(() => {
    import('./showcase-notice.js').then(({ default: showShowcaseNotice }) => showShowcaseNotice());
  }, 1500);
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();

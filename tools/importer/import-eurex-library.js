/* eslint-disable */
/* global WebImporter */
/**
 * The Eurex library documents (order 88), written by this import script so they can be made
 * again: the Library > Templates entries of dbg-eurex (a landing page and an article, existing
 * Eurex blocks, placeholder text, images from dbg-eurex DA media, Theme eurex) and the demo page
 * for content shared by both brands. The source page is not read: the address names the
 * document, https://www.eurex.com/ex-en/?ema-doc=<key> (urls-eurex-library.txt).
 */

const MEDIA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';

function el(document, tag, ...children) {
  const node = document.createElement(tag);
  children.forEach((c) => node.append(c));
  return node;
}

function link(document, href, text) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  return a;
}

function img(document, file) {
  const i = document.createElement('img');
  i.src = `${MEDIA}/${file}`;
  i.alt = '';
  return el(document, 'picture', i);
}

/** a cell of several nodes */
function cell(document, ...nodes) {
  return el(document, 'div', ...nodes);
}

const block = (document, name, rows) => WebImporter.DOMUtils.createTable([[name], ...rows], document);
const p = (document, ...c) => el(document, 'p', ...c);
const strongLink = (document, href, text) => p(document, el(document, 'strong', link(document, href, text)));
const list = (document, items) => el(document, 'ul', ...items.map(([href, text]) => el(document, 'li', href ? link(document, href, text) : text)));

/** the newsletter band that ends every Eurex page (Teaser (shapes), as the importer writes it) */
function footerTeaser(document) {
  return block(document, 'Teaser (shapes)', [[cell(document,
    p(document, '[Kicker, e.g. “Stay ahead of the curve”]'),
    el(document, 'h2', '[Call to action – heading]'),
    p(document, '[One or two sentences: what the reader gets.]'),
    strongLink(document, '/ex-en/find/newsletter-subscription', '[Button text]'))]]);
}

function metadata(document, title, description, extra = {}) {
  return WebImporter.Blocks.getMetadataBlock(document, {
    Title: title, Description: description, Theme: 'eurex', ...extra,
  });
}

const DOCS = {
  /** Eurex landing page: stage, a card row (link list, navy card, grey card), intro, highlight, links */
  landing: (document) => ({
    path: '/library/templates/eurex-landing-en',
    nodes: [
      block(document, 'Stage', [[img(document, 'eurex-water-visual-darker.jpg'), cell(document,
        el(document, 'h1', '[Page title: short, two lines at most]'),
        p(document, '[One sentence on what this page is about]'),
        strongLink(document, '/ex-en', '[Button text, e.g. “Learn more”]')), 'white left']]),
      el(document, 'hr'),
      el(document, 'h2', '[Subheading: the gist of the page in one sentence]'),
      p(document, '[Introduction: two or three sentences for readers who only read this paragraph. What does this section offer, and for whom?]'),
      block(document, 'Teaser-grid (cols-3, highlight-2)', [
        [cell(document, el(document, 'h3', '[Quick links – heading, e.g. “Find it fast”]'),
          list(document, [['/ex-en', '[Most-used link 1]'], ['/ex-en', '[Most-used link 2]'], ['/ex-en', '[Most-used link 3]']]))],
        [cell(document, el(document, 'h3', link(document, '/ex-en', '[Navy card: the one message of this row – as a link]')),
          p(document, '[One sentence that makes the reader click.]'),
          strongLink(document, '/ex-en', '[Read more]'))],
        [cell(document, el(document, 'h3', link(document, '/ex-en', '[Grey card – heading as a link]')),
          p(document, '[Two or three sentences.]'),
          strongLink(document, '/ex-en', '[Read more]'))],
      ]),
      block(document, 'Teaser-grid (cols-1, special, blue)', [[cell(document,
        el(document, 'h3', link(document, '/ex-en', '[Highlight: the one message of this page – as a link]')),
        p(document, '[One sentence that makes the reader click.]'),
        strongLink(document, '/ex-en', '[Read more]'))]]),
      block(document, 'Further-information', [[cell(document,
        el(document, 'h2', '[Further information]'),
        list(document, [['/ex-en', '[Further link 1, e.g. a product page]'], ['/ex-en', '[Further link 2, e.g. a document]']]))]]),
      el(document, 'hr'),
      footerTeaser(document),
      metadata(document, '[Page title for search engines and the browser tab, 60 characters at most]',
        '[Description for search results and teasers, 160 characters at most]'),
    ],
  }),

  /** Eurex article (news, circular): breadcrumb, date and category, title, text, picture, links */
  article: (document) => ({
    path: '/library/templates/eurex-article-en',
    nodes: [
      block(document, 'Breadcrumb', [[cell(document, list(document, [
        ['/ex-en', 'Eurex'], ['/ex-en/find/news-center', '[Section – link to the parent page]'], [null, '[Title of the article]']]))]]),
      block(document, 'Topline', [[cell(document, p(document, '[Date, e.g. Nov 30, 2026]'), p(document, '[Category, e.g. Eurex]'))]]),
      el(document, 'h1', '[Title of the article]'),
      p(document, el(document, 'strong', '[Introduction (bold): two or three sentences that sum up the article.]')),
      el(document, 'h2', '[Subheading]'),
      p(document, '[Body text: short paragraphs, one point per paragraph. Links with telling link text, not “here”.]'),
      p(document, img(document, 'eurex-newsletter-bridge.jpg')),
      el(document, 'h2', '[Another subheading]'),
      p(document, '[Body text: short paragraphs, one point per paragraph.]'),
      block(document, 'Further-information', [[cell(document,
        el(document, 'h2', 'Further information'),
        list(document, [['/ex-en', '[Attachment or related page – title as a link]'], ['/ex-en', '[Another attachment or related page]']]))]]),
      el(document, 'hr'),
      footerTeaser(document),
      metadata(document, '[Page title for search engines and the browser tab, 60 characters at most]',
        '[Description for search results and teasers, 160 characters at most]'),
    ],
  }),

  /** demo: the group's press contact, authored once in dbg-com, shown on a Eurex page */
  'shared-content': (document) => ({
    path: '/ex-en/demo/shared-content',
    nodes: [
      block(document, 'Breadcrumb', [[cell(document, list(document, [['/ex-en', 'Eurex'], [null, 'Shared content']]))]]),
      el(document, 'h1', 'Shared content'),
      p(document, 'The press contact below is maintained once, on the Deutsche Börse Group site, and appears here in the Eurex look.'),
      block(document, 'Fragment', [[link(document, 'https://deutsche-boerse.goeslive.today/fragments/shared/press-contact-en',
        'https://deutsche-boerse.goeslive.today/fragments/shared/press-contact-en')]]),
      // noindex, as the group's demo documents (/dbg-en/demo/*: Robots | noindex)
      metadata(document, 'Shared content | Eurex', 'Demo: a press contact maintained once on the Deutsche Börse Group site, shown on a Eurex page.',
        { Robots: 'noindex' }),
    ],
  }),
};

export default {
  transform: ({ document, params }) => {
    const key = new URL(params.originalURL).searchParams.get('ema-doc');
    const make = DOCS[key];
    if (!make) throw new Error(`unknown library document: ${key}`);
    const { path, nodes } = make(document);
    const main = document.createElement('div');
    nodes.forEach((n) => main.append(n));
    return [{ element: main, path, report: { title: key, template: 'eurex-library' } }];
  },
};

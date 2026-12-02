/**
 * GET /api/content/{path}: a published page as JSON for a separate (headless) frontend: page
 * metadata, then sections with default content (HTML) and blocks (name, variants, rows of cells).
 * Same content as the site renders, read from the brand's Edge Delivery origin. Since order 116
 * the most used blocks also carry `structured`, a form of their content that needs no knowledge
 * of the cell layout (block-data.js); the rows stay as they are.
 */
import { pageAlternates } from '../alternates.js';
import { ApiError, upstream } from './http.js';
import { decode, textOf } from './text.js';
import { originFor } from '../origins.js';
import { structuredBlocks } from './block-data.js';
import { contentPagePath } from '../paths.js';

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const CLOSED = ['/migration-status', '/drafts/', '/_dbg-auth', '/api/'];

/** Element tree of an HTML fragment, with source offsets (start, innerStart, innerEnd, end). */
function tree(html) {
  const root = { tag: '#root', children: [], innerStart: 0 };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g;
  let m = re.exec(html);
  while (m) {
    if (m[2]) {
      const tag = m[2].toLowerCase();
      if (m[1]) {
        const at = stack.map((n) => n.tag).lastIndexOf(tag);
        if (at > 0) {
          while (stack.length > at) {
            const node = stack.pop();
            node.innerEnd = m.index;
            node.end = re.lastIndex;
          }
        }
      } else {
        const node = {
          tag, attrs: m[3], start: m.index, innerStart: re.lastIndex, children: [],
        };
        stack[stack.length - 1].children.push(node);
        if (!VOID.has(tag) && !m[3].trim().endsWith('/')) stack.push(node);
        else node.end = re.lastIndex;
      }
    }
    m = re.exec(html);
  }
  return root;
}

const attr = (node, name) => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(node.attrs || '');
  return m ? decode(m[1]) : null;
};
const inner = (html, node) => html.slice(node.innerStart, node.innerEnd).trim();

/** Relative media and links (./media_..., /path) as absolute URLs of the page's host. */
function absolutize(fragment, pageUrl) {
  return fragment.replace(/\b(src|href|srcset)="([^"]*)"/g, (all, name, value) => {
    if (/^(https?:|mailto:|tel:|#)/.test(value) || !value) return all;
    const resolved = value.split(/,\s+/).map((part) => {
      const [u, ...rest] = part.split(' ');
      return [new URL(u, pageUrl).href, ...rest].join(' ');
    }).join(', ');
    return `${name}="${resolved}"`;
  });
}

/** The page as JSON (see the module comment). */
export function pageToJson(html, pageUrl) {
  const metadata = {};
  const title = /<title>([\s\S]*?)<\/title>/.exec(html);
  if (title) metadata.title = textOf(title[1]);
  [...html.matchAll(/<meta\s+(?:name|property)="([^"]+)"\s+content="([^"]*)"\s*\/?>/g)].forEach(([, k, v]) => {
    if (k !== 'viewport') metadata[k] = decode(v);
  });
  const lang = /<html[^>]*\blang="([^"]+)"/.exec(html);
  const start = html.indexOf('<main>');
  const end = html.lastIndexOf('</main>');
  const main = start >= 0 && end > start ? html.slice(start + 6, end) : '';
  const sections = tree(main).children.filter((n) => n.tag === 'div').map((section) => {
    const out = { metadata: {}, content: [] };
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const fragment = main.slice(run[0].start, run[run.length - 1].end);
      out.content.push({ type: 'default', html: absolutize(fragment, pageUrl) });
      run = [];
    };
    section.children.forEach((node) => {
      const cls = node.tag === 'div' ? attr(node, 'class') : null;
      if (!cls) {
        run.push(node);
        return;
      }
      flush();
      const [name, ...variants] = cls.split(/\s+/);
      const rows = node.children.filter((r) => r.tag === 'div')
        .map((r) => r.children.filter((c) => c.tag === 'div').map((c) => absolutize(inner(main, c), pageUrl)));
      if (name === 'section-metadata') {
        rows.forEach(([k, v]) => { if (k) out.metadata[textOf(k).toLowerCase()] = textOf(v || ''); });
        return;
      }
      out.content.push({
        type: 'block', name, variants, rows,
      });
    });
    flush();
    return out;
  });
  return {
    lang: lang ? lang[1] : null, metadata, sections,
  };
}

/**
 * the page's language (order 108): what its html says, else its language folder (/dbg-de, /dbg-en,
 * /ex-en, …: the showcase's pages carry no lang of their own), else null
 */
export function pageLanguage(htmlLang, path) {
  if (htmlLang && String(htmlLang).trim()) return String(htmlLang).trim();
  return /^\/[a-z]+-(de|en)(\/|$)/.exec(path || '')?.[1] ?? null;
}

export async function content(match, url, env, ctx) {
  // an encoded slash (%2F, as OpenAPI viewers send a path parameter) is a slash (order 99); one
  // normalised page path: no (encoded) dot segments, odd characters or other hosts (order 118)
  // order 135: a trailing slash names the folder's index page (/x/), not its sibling /x
  const path = contentPagePath(`/${match[1].replace(/%2f/gi, '/')}`.replace(/\/{2,}/g, '/'));
  if (!path || CLOSED.some((p) => `${path}/`.startsWith(p) || path.startsWith(p))) {
    throw new ApiError(404, 'not-found', `no content at ${path || 'this path'}`);
  }
  const origin = originFor(url.hostname, env);
  const page = `https://${url.hostname}${path}`;
  // the page and its twins from the language map (order 134) at once; a failed map: none
  const [html, alternates] = await Promise.all([
    upstream(`https://${origin}${path}`, 60, { accept: 'text/html', notFound: true }),
    pageAlternates(env, ctx, url.hostname, path),
  ]);
  const json = pageToJson(html, page);
  return {
    body: {
      path,
      url: page,
      ...json,
      lang: pageLanguage(json.lang, path),
      sections: structuredBlocks(json.sections, page),
      alternates,
    },
    meta: {
      source: 'Published page (Edge Delivery Services)', asOf: new Date().toISOString(), delayMinutes: null, mock: false,
    },
    maxAge: 60,
  };
}

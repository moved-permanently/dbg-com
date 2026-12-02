/**
 * GET /api/service-status?lang=de|en (order 144): the Service Status of the group site's IT pages
 * (www.deutsche-boerse.com/dbg-en/markets-services/ps-technology/service-status), from the three
 * public HTML fragments www's own widget loads (<page>/<id>!market-status-news, cached 60 s by
 * www): Reports (each report's distribution status per system), Systems (end-of-day and
 * availability times, each system's state) and Interfaces (test gateways and heartbeats). No key,
 * read with the Worker's Mozilla user agent through the Cloudflare cache (60 s), so www sees at
 * most three requests a minute per location. The status squares map to available (green),
 * pending (red) and stand-by (grey), as www's legend says.
 * Pure parsing: parseStatusFragment; tests: test/api-service-status.test.mjs.
 */
import { ApiError, upstream } from './http.js';
import { isOwnKey } from './own-key.js';
import { textOf } from './text.js';

const WWW = 'https://www.deutsche-boerse.com';
const PAGE = {
  en: '/dbg-en/markets-services/ps-technology/service-status',
  de: '/dbg-de/maerkte-services/ps-technologie/service-status',
};
/** www's three tabs, their content ids per language and names (as www's German page names them) */
export const STATUS_TABS = [
  { id: 'reports', ids: { en: 3788, de: 3820 }, name: { en: 'Reports', de: 'Reports' } },
  { id: 'systems', ids: { en: 3802, de: 3814 }, name: { en: 'Systems', de: 'Systeme' } },
  { id: 'interfaces', ids: { en: 3345338, de: 3345340 }, name: { en: 'Interfaces', de: 'Interfaces' } },
];
const LEGEND = {
  en: { available: 'Available', pending: 'Pending', 'stand-by': 'Stand-by' },
  de: { available: 'Verfügbar', pending: 'Ausstehend', 'stand-by': 'Stand-by' },
};
const SQUARES = { green: 'available', red: 'pending', grey: 'stand-by' };
const TTL = 60;

const statusOf = (html) => SQUARES[/status-square (\w+)/.exec(html || '')?.[1]] ?? null;

/** a table: { columns, rows: [{ status, cells }] } (a header row of th gives the columns) */
function tableOf(html) {
  const columns = [];
  const rows = [];
  [...String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].forEach(([, tr]) => {
    const heads = [...tr.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1]));
    if (heads.length) {
      columns.push(...heads);
      return;
    }
    const cells = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    if (cells.length) rows.push({ status: statusOf(cells[0]), cells: cells.map((c) => textOf(c)) });
  });
  return { columns, rows };
}

/** one group: a stand-alone table, or a <details> (its summary the title, with its status) */
function groupOf(block) {
  if (/^<table/.test(block)) {
    return {
      title: null, status: null, message: null, ...tableOf(block),
    };
  }
  const summary = /<summary\b[^>]*>([\s\S]*?)<\/summary>/.exec(block)?.[1] || '';
  const content = block.slice(block.indexOf('</summary>') + 10);
  const table = /<table\b[\s\S]*?<\/table>/.exec(content)?.[0];
  return {
    title: textOf(summary),
    status: statusOf(summary),
    message: table ? null : textOf(content) || null,
    ...(table ? tableOf(table) : { columns: [], rows: [] }),
  };
}

const BLOCKS = /<details\b[\s\S]*?<\/details>|<table\b[\s\S]*?<\/table>/g;

/**
 * a fragment as { notes: [text], sections: [{ heading, groups: [{ title, status, message,
 * columns, rows: [{ status, cells }] }] }] }: the paragraphs outside tables and accordions are its
 * notes; each <h3> starts a section (a fragment without one is a single section)
 */
export function parseStatusFragment(html) {
  const text = String(html || '');
  const notes = [...text.replace(BLOCKS, '').matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => textOf(m[1])).filter(Boolean);
  const parts = text.split(/(<h3\b[^>]*>[\s\S]*?<\/h3>)/);
  const sections = [];
  let current = null;
  parts.forEach((part) => {
    const heading = /^<h3\b[^>]*>([\s\S]*?)<\/h3>$/.exec(part);
    if (heading) {
      current = { heading: textOf(heading[1]), groups: [] };
      sections.push(current);
      return;
    }
    const groups = [...part.matchAll(BLOCKS)].map(([block]) => groupOf(block));
    if (!groups.length) return;
    if (!current) {
      current = { heading: null, groups: [] };
      sections.push(current);
    }
    current.groups.push(...groups);
  });
  return { notes, sections };
}

export async function serviceStatus(url) {
  const lang = url.searchParams.get('lang') || 'en';
  if (!isOwnKey(PAGE, lang)) throw new ApiError(400, 'bad-request', 'lang must be de or en');
  const tabs = await Promise.all(STATUS_TABS.map(async (t) => {
    // www's own RSS feed of the tab, linked beside it as on www (order 147)
    const base = { id: t.id, name: t.name[lang], rss: `${WWW}${PAGE[lang]}/${t.ids[lang]}!rssFeed` };
    try {
      const html = await upstream(`${WWW}${PAGE[lang]}/${t.ids[lang]}!market-status-news`, TTL, { accept: 'text/html' });
      return { ...base, ...parseStatusFragment(html) };
    } catch {
      return {
        ...base, notes: [], sections: [], error: 'not available right now',
      };
    }
  }));
  const failed = tabs.filter((t) => t.error).length;
  if (failed === tabs.length) throw new ApiError(502, 'upstream', 'www.deutsche-boerse.com did not answer the service status');
  return {
    body: {
      lang,
      legend: Object.entries(LEGEND[lang]).map(([status, label]) => ({ status, label })),
      tabs,
    },
    meta: {
      source: 'Service Status of www.deutsche-boerse.com (automatically generated messages; times CE(S)T)',
      asOf: new Date().toISOString(),
      delayMinutes: null,
      mock: false,
      ...(failed ? { partial: true } : {}),
    },
    maxAge: TTL,
  };
}

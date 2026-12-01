/**
 * audit-trail core, no DOM: the change log of both brands from GET /api/import/audit
 * (docs/api/README.md, "GET /api/import/audit"): filters in the address, the request (same origin
 * with the sign-in cookie, like the import routes), browser-side filtering, labels (German, English
 * when the page is English), Berlin time, page and archive links, results and error states.
 * Unit tests: test/audit-trail.test.mjs.
 */

export const SINCE = ['1h', '24h', '7d'];
export const BRANDS = ['all', 'dbg', 'eurex'];
export const ACTIONS = ['preview', 'delete preview', 'publish', 'unpublish', 'index', 'unindex', 'code', 'purge', 'config'];
export const REFRESH_MS = 30000;
export const SIGN_IN_HOST = 'https://deutsche-boerse.goeslive.today';
const LIMIT = 1000;
const SITES = {
  'dbg-com': { brand: 'dbg', host: 'https://deutsche-boerse.goeslive.today' },
  'dbg-eurex': { brand: 'eurex', host: 'https://eurex.goeslive.today' },
};

const LABELS = {
  de: {
    preview: 'Vorschau',
    'delete preview': 'Vorschau gelöscht',
    publish: 'Veröffentlicht',
    unpublish: 'Zurückgezogen',
    index: 'Indexiert',
    unindex: 'Aus Index entfernt',
    code: 'Code',
    purge: 'Cache geleert',
    config: 'Konfiguration',
    since: 'Zeitraum',
    '1h': '1 Stunde',
    '24h': '24 Stunden',
    '7d': '7 Tage',
    brand: 'Marke',
    all: 'Alle',
    dbg: 'Gruppe',
    eurex: 'Eurex',
    action: 'Aktion',
    allActions: 'Alle Aktionen',
    path: 'Pfad beginnt mit',
    pathHint: 'z. B. /dbg-de/media',
    person: 'Person',
    personHint: 'z. B. benp@adobe.com',
    apply: 'Anwenden',
    time: 'Zeit',
    page: 'Seite',
    user: 'Benutzer',
    result: 'Ergebnis',
    duration: 'Dauer (ms)',
    versions: 'Versionen',
    caption: 'Änderungsprotokoll beider Marken',
    loading: 'Protokoll wird geladen …',
    empty: 'Keine Einträge in diesem Zeitraum',
    ok: 'ok',
    refused: 'abgelehnt',
    updated: 'Stand',
    entry: 'Eintrag',
    entries: 'Einträge',
    'in-1h': 'in der letzten Stunde',
    'in-24h': 'in den letzten 24 Stunden',
    'in-7d': 'in den letzten 7 Tagen',
    signin: 'Das Änderungsprotokoll braucht die Adobe-Anmeldung. Melden Sie sich auf der Showcase-Website an:',
    unreachable: 'Das Protokoll ist gerade nicht erreichbar. Bitte versuchen Sie es gleich noch einmal.',
    error: 'Das Protokoll konnte nicht geladen werden',
  },
  en: {
    preview: 'Preview',
    'delete preview': 'Preview deleted',
    publish: 'Published',
    unpublish: 'Unpublished',
    index: 'Indexed',
    unindex: 'Removed from index',
    code: 'Code',
    purge: 'Cache purged',
    config: 'Configuration',
    since: 'Period',
    '1h': '1 hour',
    '24h': '24 hours',
    '7d': '7 days',
    brand: 'Brand',
    all: 'All',
    dbg: 'Group',
    eurex: 'Eurex',
    action: 'Action',
    allActions: 'All actions',
    path: 'Path starts with',
    pathHint: 'e.g. /dbg-de/media',
    person: 'Person',
    personHint: 'e.g. benp@adobe.com',
    apply: 'Apply',
    time: 'Time',
    page: 'Page',
    user: 'User',
    result: 'Result',
    duration: 'Duration (ms)',
    versions: 'Versions',
    caption: 'Change log of both brands',
    loading: 'Loading the log …',
    empty: 'No entries in this period',
    ok: 'ok',
    refused: 'refused',
    updated: 'Updated',
    entry: 'entry',
    entries: 'entries',
    'in-1h': 'in the last hour',
    'in-24h': 'in the last 24 hours',
    'in-7d': 'in the last 7 days',
    signin: 'The change log needs the Adobe sign-in. Sign in on the showcase website:',
    unreachable: 'The log cannot be reached right now. Please try again in a moment.',
    error: 'The log could not be loaded',
  },
};

/** true on the group brand host, the only place where the Adobe sign-in session lives */
export const isAuditHost = (hostname) => String(hostname || '').toLowerCase() === new URL(SIGN_IN_HOST).hostname;

const isEnglish = (lang) => String(lang || '').slice(0, 2).toLowerCase() === 'en';

/** a label in the page language (German unless English) */
export const label = (key, lang) => (isEnglish(lang) ? LABELS.en : LABELS.de)[key] ?? key;

/** the German (or English) word for an action; unknown actions as they are */
export const actionLabel = (action, lang) => (ACTIONS.includes(action) ? label(action, lang) : String(action || ''));

export const defaultState = () => ({
  since: '24h', brand: 'all', action: '', path: '', user: '',
});

function cleanPath(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  return v.startsWith('/') ? v : `/${v}`;
}

/** the filters of a query string; unknown values fall back to the defaults */
export function parseState(search) {
  const p = new URLSearchParams(search || '');
  const s = defaultState();
  if (SINCE.includes(p.get('since'))) s.since = p.get('since');
  if (BRANDS.includes(p.get('brand'))) s.brand = p.get('brand');
  if (ACTIONS.includes(p.get('action'))) s.action = p.get('action');
  s.path = cleanPath(p.get('path'));
  s.user = String(p.get('user') || '').trim().slice(0, 200);
  return s;
}

/** the query string of the filters, without the defaults ('' for all defaults) */
export function stateQuery(state) {
  const d = defaultState();
  const p = new URLSearchParams();
  ['since', 'brand', 'action', 'path', 'user'].forEach((k) => {
    if (state[k] && state[k] !== d[k]) p.set(k, state[k]);
  });
  const q = p.toString();
  return q ? `?${q}` : '';
}

/** { url, init } for GET /api/import/audit; the brand filter runs in the browser */
export function auditRequest(state) {
  const p = new URLSearchParams({ since: state.since });
  if (state.action) p.set('action', state.action);
  if (state.path) p.set('path', state.path);
  if (state.user) p.set('user', state.user);
  p.set('limit', String(LIMIT));
  return { url: `/api/import/audit?${p}`, init: { credentials: 'include', headers: { accept: 'application/json' } } };
}

/** the Person filter: part of the logged user, requester, approver or starter, in any case */
const personMatches = (i, person) => {
  const want = String(person || '').trim().toLowerCase();
  return !want || [i.user, i.requestedBy, i.approvedBy, i.startedBy]
    .some((who) => typeof who === 'string' && who.toLowerCase().includes(want));
};

/** the items for the filters (brand by site; action, path and person again, in case) */
export function filterItems(items, state) {
  return (Array.isArray(items) ? items : []).filter((i) => i
    && (state.brand === 'all' || SITES[i.site]?.brand === state.brand)
    && (!state.action || i.action === state.action)
    && (!state.path || String(i.path || '').startsWith(state.path))
    && personMatches(i, state.user));
}

const berlin = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const clock = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

/** "30.11.2026 21:52:13" in Berlin time; '' for no time */
export function formatBerlin(iso) {
  const ms = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(ms) ? '' : berlin.format(ms).replace(', ', ' ');
}

const isPagePath = (path) => typeof path === 'string' && /^\/[^*?#\s]*$/.test(path);

/** the page on the brand host of its row; null without a page path */
export function pageUrl(item) {
  const site = SITES[item?.site];
  return site && isPagePath(item.path) ? `${site.host}${item.path}` : null;
}

const ok = (status) => Number(status) >= 200 && Number(status) < 300;

/** the page archive for a group page that was published; null otherwise */
export function archiveUrl(item) {
  if (item?.site !== 'dbg-com' || item.action !== 'publish' || !ok(item.status) || !isPagePath(item.path)) return null;
  return `/dbg-de/demo/seitenarchiv?${new URLSearchParams({ path: item.path })}`;
}

/** { kind: ok | refused | error | unknown, text } */
export function resultView(status, lang) {
  if (status === null || status === undefined || status === '') return { kind: 'unknown', text: '–' };
  if (ok(status)) return { kind: 'ok', text: label('ok', lang) };
  if (Number(status) === 401 || Number(status) === 403) return { kind: 'refused', text: `${label('refused', lang)} (${status})` };
  return { kind: 'error', text: String(status) };
}

const PROVENANCE = {
  de: {
    approval: (a, b) => `Freigabe: angefragt von ${a}, freigegeben von ${b}`,
    scheduledApproval: (a, b) => `Zeitplan, Freigabe: angefragt von ${a}, freigegeben von ${b}`,
    schedule: 'Zeitplan',
    startedBy: (who) => `gestartet von ${who}`,
    token: 'gestartet mit dem Import-Token',
  },
  en: {
    approval: (a, b) => `Approval: requested by ${a}, approved by ${b}`,
    scheduledApproval: (a, b) => `Schedule, approval: requested by ${a}, approved by ${b}`,
    schedule: 'Schedule',
    startedBy: (who) => `started by ${who}`,
    token: 'started with the import token',
  },
};

/**
 * Where a publish the Worker made came from (the audit API's via, requestedBy, approvedBy, feed,
 * plan, startedBy), in the page language; null for everything a person did directly.
 */
export function provenanceLabel(item, lang) {
  const w = isEnglish(lang) ? PROVENANCE.en : PROVENANCE.de;
  if (item?.via === 'four-eyes') return w.approval(item.requestedBy || '–', item.approvedBy || '–');
  if (item?.via === 'scheduled-four-eyes') return w.scheduledApproval(item.requestedBy || '–', item.approvedBy || '–');
  if (item?.via === 'schedule') return w.schedule;
  if (item?.via !== 'import') return null;
  const what = `Import: ${item.feed || '–'}${item.plan ? ` (Plan ${item.plan})` : ''}`;
  const by = item.startedBy;
  if (!by || by === 'import plan') return what;
  return `${what}, ${by === 'import token' ? w.token : w.startedBy(by)}`;
}

/** the table rows for the filters */
export function auditRows(items, state, lang) {
  const num = new Intl.NumberFormat(isEnglish(lang) ? 'en-GB' : 'de-DE');
  return filterItems(items, state).map((i) => ({
    time: formatBerlin(i.at),
    datetime: i.at,
    brand: i.brand || i.site || '',
    action: actionLabel(i.action, lang),
    path: i.path || '–',
    href: pageUrl(i),
    archive: archiveUrl(i),
    user: provenanceLabel(i, lang) || i.user || '–',
    // the identity the log shows (the site key) under the people it stands for
    userDetail: provenanceLabel(i, lang) ? i.user || null : null,
    result: resultView(i.status, lang),
    ms: Number.isFinite(i.ms) ? num.format(i.ms) : '–',
  }));
}

/** what to show for a failed answer: { kind: signin | unreachable | other, message, href? } */
export function errorState(status, pathname = '/', body = {}, lang = 'de') {
  if (status === 401) return { kind: 'signin', message: label('signin', lang), href: `${SIGN_IN_HOST}${pathname}` };
  if (!status || status === 502 || status === 503) return { kind: 'unreachable', message: label('unreachable', lang) };
  return { kind: 'other', message: `${label('error', lang)} (${status}${body?.message ? `: ${body.message}` : ''}).` };
}

/** "Stand 21:58:03 · 37 Einträge in den letzten 24 Stunden" */
export function summaryLine(count, at, since, lang) {
  const n = new Intl.NumberFormat(isEnglish(lang) ? 'en-GB' : 'de-DE').format(count);
  const word = count === 1 ? label('entry', lang) : label('entries', lang);
  return `${label('updated', lang)} ${clock.format(new Date(at))} · ${n} ${word} ${label(`in-${since}`, lang)}`;
}

const defaultFetch = (...args) => window.fetch(...args);

/** GET the log; { items, since } or { status, body } (status 0 when unreachable) */
export async function loadAudit(state, { fetchFn = defaultFetch } = {}) {
  const req = auditRequest(state);
  let resp;
  try {
    resp = await fetchFn(req.url, req.init);
  } catch {
    return { status: 0 };
  }
  const body = await resp.json().catch(() => null);
  if (resp.ok && body) {
    return { items: Array.isArray(body.items) ? body.items : [], since: body.since };
  }
  return { status: resp.status, body };
}

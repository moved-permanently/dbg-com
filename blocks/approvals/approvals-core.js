/**
 * approvals core, no DOM: four-eyes publishing of group pages (/api/import/approvals,
 * docs/api/README.md "Four-eyes publishing"): the status filter in the address, the list, ask and
 * decide requests (same origin with the sign-in cookie, like the import routes), German messages
 * (English when the page is English), who may decide, row views with Berlin times and links.
 * Unit tests: test/approvals.test.mjs.
 */

export const HOST = 'https://deutsche-boerse.goeslive.today';
export const STATUSES = ['pending', 'scheduled', 'approved', 'rejected', 'stale', 'failed', 'all'];
export const REFRESH_MS = 30000;
export const NOTE_MAX = 500;
const GROUP_PAGE = /^\/dbg-(de|en)(\/|$)/;

const LABELS = {
  de: {
    pending: 'Offen',
    scheduled: 'Freigegeben, geplant',
    approved: 'Freigegeben',
    rejected: 'Abgelehnt',
    stale: 'Veraltet',
    failed: 'Fehlgeschlagen',
    all: 'Alle',
    askTitle: 'Freigabe anfordern',
    page: 'Seite',
    pageHint: '/dbg-de/…',
    note: 'Notiz (optional)',
    at: 'Veröffentlichen am (optional, Frankfurter Zeit)',
    publishAt: 'Geplant für',
    publishedAt: 'Veröffentlicht am',
    ask: 'Freigabe anfordern',
    asked: 'Anfrage gestellt.',
    listTitle: 'Anfragen',
    status: 'Status',
    requestedBy: 'Angefragt von',
    requestedAt: 'Angefragt am',
    preview: 'Vorschau vom',
    decidedBy: 'Entschieden von',
    decidedAt: 'Entschieden am',
    decisionNote: 'Notiz zur Entscheidung',
    publishStatus: 'Veröffentlichung',
    decisionField: 'Notiz zur Entscheidung (optional)',
    approve: 'Freigeben',
    reject: 'Ablehnen',
    live: 'Live-Seite',
    audit: 'Änderungsprotokoll',
    versions: 'Versionen',
    loading: 'Anfragen werden geladen …',
    empty: 'Keine Anfragen mit diesem Status.',
    updated: 'Stand',
    request: 'Anfrage',
    requests: 'Anfragen',
    own: 'Eigene Anfrage: eine zweite Person gibt frei.',
    ownPreview: 'Sie haben das Zeitplan-Sheet oder diese Seite in die Vorschau gestellt: eine zweite Person gibt frei.',
    noRequester: 'Anfrage ohne nachweisbaren Antragsteller: Freigeben geht erst, wenn das Admin-Protokoll die Person nennt.',
    sheetPreviewedBy: 'Zeitplan-Sheet in der Vorschau von',
    pagePreviewedBy: 'Seite in der Vorschau von',
    requesterNote: 'Angabe im Sheet („requested by“)',
    notApprover: 'Nur Freigebende entscheiden.',
    'bad-path': 'Nur Seiten unter /dbg-de oder /dbg-en.',
    'not-previewed': 'Diese Seite hat noch keine Vorschau. Bitte zuerst in DA die Vorschau erzeugen.',
    'ask-pending': 'Für diese Seite wartet schon eine Anfrage.',
    'bad-time': 'Die Zeit muss in der Zukunft liegen (Frankfurter Zeit).',
    'four-eyes': 'Eigene Anfrage: eine zweite Person gibt frei.',
    'no-requester': 'Anfrage ohne nachweisbaren Antragsteller: Freigeben geht erst, wenn das Admin-Protokoll die Person nennt.',
    'not-approver': 'Nur Freigebende entscheiden.',
    'person-required': 'Entscheiden kann nur eine angemeldete Person.',
    changed: 'Die Seite wurde nach der Anfrage geändert. Bitte neu anfordern.',
    decided: 'Diese Anfrage wurde bereits entschieden.',
    'not-found': 'Diese Anfrage wurde nicht gefunden.',
    failedPublish: 'Die Veröffentlichung ist fehlgeschlagen (Status {status}).',
    signin: 'Freigaben brauchen die Adobe-Anmeldung. Melden Sie sich auf der Showcase-Website an:',
    unreachable: 'Der Dienst ist gerade nicht erreichbar. Bitte versuchen Sie es gleich noch einmal.',
    error: 'Das hat nicht geklappt',
  },
  en: {
    pending: 'Pending',
    scheduled: 'Approved, scheduled',
    approved: 'Approved',
    rejected: 'Rejected',
    stale: 'Stale',
    failed: 'Failed',
    all: 'All',
    askTitle: 'Ask for approval',
    page: 'Page',
    pageHint: '/dbg-en/…',
    note: 'Note (optional)',
    at: 'Publish at (optional, Frankfurt time)',
    publishAt: 'Scheduled for',
    publishedAt: 'Published at',
    ask: 'Ask for approval',
    asked: 'Request sent.',
    listTitle: 'Requests',
    status: 'Status',
    requestedBy: 'Requested by',
    requestedAt: 'Requested at',
    preview: 'Preview of',
    decidedBy: 'Decided by',
    decidedAt: 'Decided at',
    decisionNote: 'Decision note',
    publishStatus: 'Publish',
    decisionField: 'Decision note (optional)',
    approve: 'Approve',
    reject: 'Reject',
    live: 'Live page',
    audit: 'Audit trail',
    versions: 'Versions',
    loading: 'Loading requests …',
    empty: 'No requests with this status.',
    updated: 'Updated',
    request: 'request',
    requests: 'requests',
    own: 'Your own request: a second person approves it.',
    ownPreview: 'You previewed the schedule sheet or this page: a second person approves it.',
    noRequester: 'Request without a provable requester: it can be approved once the admin log names the person.',
    sheetPreviewedBy: 'Schedule sheet previewed by',
    pagePreviewedBy: 'Page previewed by',
    requesterNote: 'Given in the sheet ("requested by")',
    notApprover: 'Only approvers decide.',
    'bad-path': 'Only pages under /dbg-de or /dbg-en.',
    'not-previewed': 'This page has no preview yet. Please preview it in DA first.',
    'ask-pending': 'A request for this page is already waiting.',
    'bad-time': 'The time must be in the future (Frankfurt time).',
    'four-eyes': 'Your own request: a second person approves it.',
    'no-requester': 'Request without a provable requester: it can be approved once the admin log names the person.',
    'not-approver': 'Only approvers decide.',
    'person-required': 'Only a signed-in person can decide.',
    changed: 'The page was changed after the request. Please ask again.',
    decided: 'This request has already been decided.',
    'not-found': 'This request was not found.',
    failedPublish: 'Publishing failed (status {status}).',
    signin: 'Approvals need the Adobe sign-in. Sign in on the showcase website:',
    unreachable: 'The service cannot be reached right now. Please try again in a moment.',
    error: 'That did not work',
  },
};

const isEnglish = (lang) => String(lang || '').slice(0, 2).toLowerCase() === 'en';

/** a label in the page language (German unless English) */
export const label = (key, lang) => (isEnglish(lang) ? LABELS.en : LABELS.de)[key] ?? key;

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** the status filter of a query string; pending by default */
export function parseStatus(search) {
  const s = new URLSearchParams(search || '').get('status');
  return STATUSES.includes(s) ? s : 'pending';
}

/** the query string of a status filter ('' for the default) */
export const statusQuery = (status) => (status && status !== 'pending' ? `?${new URLSearchParams({ status })}` : '');

const json = { accept: 'application/json', 'content-type': 'application/json' };

/** { url, init } for the list; "all" asks without a status */
export function listRequest(status) {
  const q = status && status !== 'all' ? `?${new URLSearchParams({ status })}` : '';
  return { url: `/api/import/approvals${q}`, init: { credentials: 'include', headers: { accept: 'application/json' } } };
}

/** { url, init } for asking */
export const askRequest = (path, note, at) => ({
  url: '/api/import/approvals',
  init: {
    method: 'POST', credentials: 'include', headers: json, body: JSON.stringify({ path, note, ...(at ? { at } : {}) }),
  },
});

/**
 * the time field (datetime-local "YYYY-MM-DDTHH:MM") as Frankfurt "YYYY-MM-DD HH:MM"; null when
 * empty, undefined when it is no time
 */
export function scheduleInput(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/.exec(v);
  return m ? `${m[1]} ${m[2]}` : undefined;
}

/** { url, init } for a decision */
export const decideRequest = (id, decision, note) => ({
  url: '/api/import/approvals/decide',
  init: {
    method: 'POST', credentials: 'include', headers: json, body: JSON.stringify({ id, decision, note }),
  },
});

/** { path, note[, at] } for a group page (a URL becomes its path), or { error, message } */
export function validateAsk(value, note, lang, time) {
  let path = String(value || '').trim();
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch {
    path = '';
  }
  path = path.replace(/[?#].*$/, '');
  if (path && !path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/+$/, '');
  if (!GROUP_PAGE.test(path)) return { error: 'bad-path', message: label('bad-path', lang) };
  const at = scheduleInput(time);
  if (at === undefined) return { error: 'bad-time', message: label('bad-time', lang) };
  return { path, note: String(note || '').trim().slice(0, NOTE_MAX), ...(at ? { at } : {}) };
}

function common(status, body, lang) {
  if (status === 401) return { kind: 'signin', message: label('signin', lang), href: HOST };
  if (!status || status === 503) return { kind: 'unreachable', message: label('unreachable', lang) };
  const detail = body?.message || body?.error;
  return { kind: 'other', message: `${label('error', lang)} (${status}${detail ? `: ${detail}` : ''}).` };
}

/** what to show when asking failed: { kind, message, href? } */
export function askError(status, body, lang) {
  const code = body?.error;
  if (['not-previewed', 'bad-path', 'bad-time'].includes(code)) return { kind: code, message: label(code, lang) };
  if (code === 'pending') return { kind: 'pending', message: label('ask-pending', lang) };
  return common(status, body, lang);
}

/** what to show when a decision failed: { kind, message, href? } */
export function decideError(status, body, lang) {
  const code = body?.error;
  if (['four-eyes', 'no-requester', 'not-approver', 'person-required', 'changed', 'decided', 'not-found'].includes(code)) {
    return { kind: code, message: label(code, lang) };
  }
  if (status === 502 && body?.item?.status === 'failed') {
    return { kind: 'failed', message: label('failedPublish', lang).replace('{status}', body.item.publishStatus ?? '–') };
  }
  return common(status, body, lang);
}

/**
 * whether this person may decide this request now (canDecide), and approve it (canApprove), else
 * the reason (pending requests only). A sheet request (order 92): whoever previewed the sheet or
 * the page does not decide; while the admin log names nobody, it can be rejected but not approved.
 */
export function decideView(item, context, lang) {
  const { me, canDecide } = context || {};
  const no = (reason) => ({ canDecide: false, canApprove: false, reason });
  if (item?.status !== 'pending') return no(null);
  if (same(item.requestedBy, me)) return no(label('own', lang));
  if (me && (same(item.sheetPreviewedBy, me) || same(item.pagePreviewedBy, me))) return no(label('ownPreview', lang));
  if (!canDecide) return no(label('notApprover', lang));
  if (item.requesterMissing) return { canDecide: true, canApprove: false, reason: label('noRequester', lang) };
  return { canDecide: true, canApprove: true, reason: null };
}

const berlin = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const clock = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

/** "30.11.2026 22:05" in Berlin time; '' for no time */
export function formatBerlin(iso) {
  const ms = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(ms) ? '' : berlin.format(ms).replace(', ', ' ');
}

const pageHref = (item) => (String(item.url || '').startsWith(`${HOST}/`) ? item.url : `${HOST}${item.path}`);

/** what a row shows: page, people, times, status, decision and (approved) the follow-up links */
export function rowView(item, lang) {
  const decided = item.decidedBy || item.decidedAt ? {
    by: item.decidedBy || '–',
    at: formatBerlin(item.decidedAt),
    note: item.decisionNote || '',
    publishStatus: item.publishStatus ?? null,
  } : null;
  const path = encodeURIComponent(item.path);
  return {
    id: item.id,
    path: item.path,
    href: pageHref(item),
    requestedBy: item.requestedBy || (item.requesterMissing ? label('noRequester', lang).split(':')[0] : '–'),
    sheetPreviewedBy: item.fromSheet ? (item.sheetPreviewedBy || '–') : null,
    pagePreviewedBy: item.fromSheet ? (item.pagePreviewedBy || '–') : null,
    requesterNote: item.requesterNote || '',
    requestedAt: formatBerlin(item.requestedAt),
    preview: formatBerlin(item.previewModified),
    note: item.note || '',
    status: item.status,
    statusLabel: label(item.status, lang),
    publishAt: item.publishAt ? formatBerlin(item.publishAt) : null,
    publishedAt: item.publishedAt ? formatBerlin(item.publishedAt) : null,
    decided,
    links: item.status === 'approved' ? {
      live: pageHref(item),
      audit: `/migration-status/${lang === 'en' ? 'change-log' : 'audit'}?path=${path}`,
      versions: `/dbg-de/demo/seitenarchiv?path=${path}`,
    } : null,
  };
}

/** /dbg-de and /dbg-en paths of a query index answer, sorted, without doubles */
export function pagePaths(index) {
  const paths = (Array.isArray(index?.data) ? index.data : [])
    .map((r) => r?.path)
    .filter((p) => typeof p === 'string' && GROUP_PAGE.test(p));
  return [...new Set(paths)].sort();
}

/** the list with a new request on top */
export const addItem = (items, item) => [item, ...(items || []).filter((i) => i.id !== item.id)];

/** the list with one request replaced (after a decision) */
export const replaceItem = (items, item) => (items || []).map((i) => (i.id === item.id ? item : i));

/** "Stand 22:20:05 · 3 Anfragen: Offen" */
export function summaryLine(count, at, status, lang) {
  const n = new Intl.NumberFormat(isEnglish(lang) ? 'en-GB' : 'de-DE').format(count);
  const word = count === 1 ? label('request', lang) : label('requests', lang);
  return `${label('updated', lang)} ${clock.format(new Date(at))} · ${n} ${word}: ${label(status, lang)}`;
}

/** true on the group brand host, the only place where the Adobe sign-in session lives */
export const isApprovalHost = (hostname) => String(hostname || '').toLowerCase() === new URL(HOST).hostname;

const defaultFetch = (...args) => window.fetch(...args);

async function call(req, fetchFn) {
  let resp;
  try {
    resp = await fetchFn(req.url, req.init);
  } catch {
    return { status: 0, body: null };
  }
  return { status: resp.status, ok: resp.ok, body: await resp.json().catch(() => null) };
}

/** the list: { me, canDecide, approvers, items } or { status, body } */
export async function loadApprovals(status, { fetchFn = defaultFetch } = {}) {
  const r = await call(listRequest(status), fetchFn);
  if (r.ok && r.body) {
    return {
      me: r.body.me,
      canDecide: Boolean(r.body.canDecide),
      approvers: r.body.approvers,
      items: r.body.items || [],
    };
  }
  return { status: r.status, body: r.body };
}

/** ask for approval: { item } or { error } (checked before asking) */
export async function ask(path, note, { fetchFn = defaultFetch, lang, at = '' } = {}) {
  const v = validateAsk(path, note, lang, at);
  if (v.error) return { error: { kind: v.error, message: v.message } };
  const r = await call(askRequest(v.path, v.note, v.at), fetchFn);
  if (r.status === 201 && r.body?.item) return { item: r.body.item };
  return { error: askError(r.status, r.body, lang) };
}

/** decide: { item } or { error } (a failed publish keeps its item too) */
export async function decide(id, decision, note, { fetchFn = defaultFetch, lang } = {}) {
  const r = await call(decideRequest(id, decision, String(note || '').trim().slice(0, NOTE_MAX)), fetchFn);
  if (r.ok && r.body?.item) return { item: r.body.item };
  return { item: r.body?.item, error: decideError(r.status, r.body, lang) };
}

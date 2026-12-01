import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SINCE, ACTIONS, REFRESH_MS, defaultState, parseState, stateQuery, auditRequest, filterItems,
  actionLabel, formatBerlin, pageUrl, archiveUrl, resultView, auditRows, errorState, summaryLine,
  loadAudit, label,
} from '../blocks/audit-trail/audit-core.js';

/* answers in the contract shape (docs/api/README.md, "GET /api/import/audit") */
const ITEMS = [
  {
    at: '2026-11-30T20:52:13.000Z', site: 'dbg-com', brand: 'Deutsche Börse Group', action: 'publish', path: '/dbg-de/media', user: 'someone@adobe.com', status: 200, ms: 1830,
  },
  {
    at: '2026-11-30T20:51:02.000Z', site: 'dbg-eurex', brand: 'Eurex', action: 'preview', path: '/ex-en/markets/productsearch', user: 'other@adobe.com', status: 200, ms: 712,
  },
  {
    at: '2026-11-30T20:40:00.000Z', site: 'dbg-com', brand: 'Deutsche Börse Group', action: 'unpublish', path: '/dbg-de/drafts/x', user: 'someone@adobe.com', status: 403, ms: 35,
  },
  {
    at: '2026-11-30T20:30:00.000Z', site: 'dbg-com', brand: 'Deutsche Börse Group', action: 'code', path: null, user: null, status: 200, ms: 4000,
  },
  {
    at: '2026-11-30T20:20:00.000Z', site: 'dbg-eurex', brand: 'Eurex', action: 'publish', path: '/ex-en', user: 'other@adobe.com', status: 401, ms: 12,
  },
];

function stub(status, body) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls };
}

test('periods, actions and refresh interval', () => {
  assert.deepEqual(SINCE, ['1h', '24h', '7d']);
  assert.deepEqual(ACTIONS, ['preview', 'delete preview', 'publish', 'unpublish', 'index', 'unindex', 'code', 'purge', 'config']);
  assert.equal(REFRESH_MS, 30000);
});

test('filters from the address, with defaults and unknown values dropped', () => {
  assert.deepEqual(defaultState(), {
    since: '24h', brand: 'all', action: '', path: '', user: '',
  });
  assert.deepEqual(parseState(''), defaultState());
  assert.deepEqual(parseState('?since=7d&brand=eurex&action=delete+preview&path=%2Fex-en%2F'), {
    since: '7d', brand: 'eurex', action: 'delete preview', path: '/ex-en/', user: '',
  });
  assert.deepEqual(parseState('?since=3d&brand=nasdaq&action=read&path=dbg-de'), {
    since: '24h', brand: 'all', action: '', path: '/dbg-de', user: '',
  }, 'a path without a leading slash gets one');
  assert.equal(parseState('?path=%20').path, '');
});

test('the address keeps only what differs from the defaults and reads back the same', () => {
  assert.equal(stateQuery(defaultState()), '');
  const s = parseState('?since=1h&brand=dbg&action=publish&path=/dbg-de/media');
  assert.equal(stateQuery(s), '?since=1h&brand=dbg&action=publish&path=%2Fdbg-de%2Fmedia');
  assert.deepEqual(parseState(stateQuery(s)), s);
});

test('the request: same origin with credentials; brand stays in the browser', () => {
  const r = auditRequest(parseState('?since=7d&brand=eurex&action=publish&path=/ex-en'));
  assert.equal(r.url, '/api/import/audit?since=7d&action=publish&path=%2Fex-en&limit=1000');
  assert.equal(r.init.credentials, 'include');
  assert.equal(auditRequest(defaultState()).url, '/api/import/audit?since=24h&limit=1000');
});

test('brand, action and path filter in the browser too', () => {
  assert.equal(filterItems(ITEMS, defaultState()).length, 5);
  assert.deepEqual(filterItems(ITEMS, { ...defaultState(), brand: 'dbg' }).map((i) => i.site), ['dbg-com', 'dbg-com', 'dbg-com']);
  assert.deepEqual(filterItems(ITEMS, { ...defaultState(), brand: 'eurex' }).map((i) => i.path), ['/ex-en/markets/productsearch', '/ex-en']);
  assert.equal(filterItems(ITEMS, { ...defaultState(), action: 'publish' }).length, 2);
  assert.equal(filterItems(ITEMS, { ...defaultState(), path: '/dbg-de' }).length, 2);
  assert.deepEqual(filterItems(undefined, defaultState()), []);
});

test('German action labels, English when asked', () => {
  assert.deepEqual(ACTIONS.map((a) => actionLabel(a)), [
    'Vorschau', 'Vorschau gelöscht', 'Veröffentlicht', 'Zurückgezogen', 'Indexiert', 'Aus Index entfernt', 'Code', 'Cache geleert', 'Konfiguration',
  ]);
  assert.equal(actionLabel('publish', 'en'), 'Published');
  assert.equal(actionLabel('later'), 'later');
  assert.equal(label('empty', 'de'), 'Keine Einträge in diesem Zeitraum');
  assert.equal(label('empty', 'en-GB'), 'No entries in this period');
});

test('Berlin time as dd.mm.yyyy HH:MM:SS, in winter and summer', () => {
  assert.equal(formatBerlin('2026-11-30T20:52:13.000Z'), '30.11.2026 21:52:13');
  assert.equal(formatBerlin('2026-07-01T10:00:05Z'), '01.07.2026 12:00:05');
  assert.equal(formatBerlin('2026-12-31T23:30:00Z'), '01.01.2027 00:30:00');
  assert.equal(formatBerlin(null), '');
  assert.equal(formatBerlin('soon'), '');
});

test('page links on the brand host of the row, archive link for published group pages', () => {
  assert.equal(pageUrl(ITEMS[0]), 'https://deutsche-boerse.goeslive.today/dbg-de/media');
  assert.equal(pageUrl(ITEMS[1]), 'https://eurex.goeslive.today/ex-en/markets/productsearch');
  assert.equal(pageUrl(ITEMS[3]), null, 'no path, no link');
  assert.equal(pageUrl({ site: 'dbg-com', path: '/*' }), null, 'a wildcard is no page');
  assert.equal(pageUrl({ site: 'other', path: '/x' }), null);
  assert.equal(archiveUrl(ITEMS[0]), '/dbg-de/demo/seitenarchiv?path=%2Fdbg-de%2Fmedia');
  assert.equal(archiveUrl(ITEMS[1]), null, 'only the group site is archived');
  assert.equal(archiveUrl(ITEMS[2]), null, 'only publish');
  assert.equal(archiveUrl(ITEMS[4]), null);
  assert.equal(archiveUrl({ ...ITEMS[0], status: 403 }), null, 'a refused publish changed nothing');
});

test('results: 2xx ok, 401/403 refused and marked, others as their status', () => {
  assert.deepEqual(resultView(200), { kind: 'ok', text: 'ok' });
  assert.deepEqual(resultView(204), { kind: 'ok', text: 'ok' });
  assert.deepEqual(resultView(403), { kind: 'refused', text: 'abgelehnt (403)' });
  assert.deepEqual(resultView(401, 'en'), { kind: 'refused', text: 'refused (401)' });
  assert.deepEqual(resultView(500), { kind: 'error', text: '500' });
  assert.deepEqual(resultView(null), { kind: 'unknown', text: '–' });
});

test('table rows', () => {
  const rows = auditRows(ITEMS, defaultState());
  assert.deepEqual(rows[0], {
    time: '30.11.2026 21:52:13',
    datetime: '2026-11-30T20:52:13.000Z',
    brand: 'Deutsche Börse Group',
    action: 'Veröffentlicht',
    path: '/dbg-de/media',
    href: 'https://deutsche-boerse.goeslive.today/dbg-de/media',
    archive: '/dbg-de/demo/seitenarchiv?path=%2Fdbg-de%2Fmedia',
    user: 'someone@adobe.com',
    userDetail: null,
    result: { kind: 'ok', text: 'ok' },
    ms: '1.830',
  });
  assert.equal(rows[2].result.kind, 'refused');
  assert.equal(rows[3].path, '–');
  assert.equal(rows[3].user, '–');
  assert.equal(rows[3].href, null);
  assert.equal(auditRows(ITEMS, { ...defaultState(), brand: 'eurex' }).length, 2);
});

test('error states: sign-in link to the brand host, log not reachable, other', () => {
  const signin = errorState(401, '/migration-status/audit');
  assert.equal(signin.kind, 'signin');
  assert.equal(signin.href, 'https://deutsche-boerse.goeslive.today/migration-status/audit');
  assert.match(signin.message, /Adobe/);
  assert.equal(errorState(503).kind, 'unreachable');
  assert.equal(errorState(502).kind, 'unreachable');
  assert.equal(errorState(0).kind, 'unreachable');
  assert.equal(errorState(400, '/', { message: 'since must be …' }).kind, 'other');
});

test('summary line above the table', () => {
  assert.equal(summaryLine(37, '2026-11-30T20:58:03Z', '24h'), 'Stand 21:58:03 · 37 Einträge in den letzten 24 Stunden');
  assert.equal(summaryLine(1, '2026-11-30T20:58:03Z', '1h'), 'Stand 21:58:03 · 1 Eintrag in der letzten Stunde');
  assert.equal(summaryLine(0, '2026-11-30T20:58:03Z', '7d', 'en'), 'Updated 21:58:03 · 0 entries in the last 7 days');
});

test('loadAudit against stubbed answers', async () => {
  const ok = stub(200, { since: '24h', items: ITEMS });
  const r = await loadAudit(defaultState(), { fetchFn: ok.fn });
  assert.equal(r.items.length, 5);
  assert.equal(ok.calls[0].url, '/api/import/audit?since=24h&limit=1000');
  assert.equal(ok.calls[0].init.credentials, 'include');
  assert.equal((await loadAudit(defaultState(), { fetchFn: stub(401, { error: 'unauthorized' }).fn })).status, 401);
  assert.equal((await loadAudit(defaultState(), { fetchFn: stub(503, { error: 'unavailable' }).fn })).status, 503);
  assert.equal((await loadAudit(defaultState(), { fetchFn: stub('offline').fn })).status, 0);
});

test('the log is read only on the group brand host, where the sign-in cookie lives', async () => {
  const { isAuditHost } = await import('../blocks/audit-trail/audit-core.js');
  assert.equal(isAuditHost('deutsche-boerse.goeslive.today'), true);
  assert.equal(isAuditHost('DEUTSCHE-BOERSE.goeslive.today'), true);
  assert.equal(isAuditHost('main--dbg-com--moved-permanently.aem.page'), false);
  assert.equal(isAuditHost('eurex.goeslive.today'), false);
  assert.equal(isAuditHost('localhost'), false);
  assert.equal(isAuditHost('deutsche-boerse.goeslive.today.evil.example'), false);
});

test('provenanceLabel: the people behind the Worker publishes, in the page language', async () => {
  const { provenanceLabel } = await import('../blocks/audit-trail/audit-core.js');
  const fourEyes = { via: 'four-eyes', requestedBy: 'anna@example.com', approvedBy: 'ben@example.com' };
  assert.equal(provenanceLabel(fourEyes, 'de'), 'Freigabe: angefragt von anna@example.com, freigegeben von ben@example.com');
  assert.equal(provenanceLabel(fourEyes, 'en'), 'Approval: requested by anna@example.com, approved by ben@example.com');
  assert.equal(provenanceLabel({ via: 'schedule' }, 'de'), 'Zeitplan');
  assert.equal(provenanceLabel({ via: 'schedule' }, 'en-GB'), 'Schedule');
  assert.equal(provenanceLabel({ via: 'import', feed: 'eqs', startedBy: 'ben@example.com' }, 'de'), 'Import: eqs, gestartet von ben@example.com');
  assert.equal(provenanceLabel({ via: 'import', feed: 'eqs', startedBy: 'import token' }, 'en'), 'Import: eqs, started with the import token');
  assert.equal(provenanceLabel({ via: 'import', feed: 'xetra', plan: 'xetra-taeglich', startedBy: 'import plan' }, 'de'), 'Import: xetra (Plan xetra-taeglich)');
  assert.equal(provenanceLabel({ via: 'import', feed: 'figures' }, 'en'), 'Import: figures');
  assert.equal(provenanceLabel({ user: 'x@y.z' }, 'de'), null);
});

test('auditRows: the user column shows where an automated publish came from, the log user below', () => {
  const rows = auditRows([
    {
      at: '2026-11-30T19:27:26.000Z', site: 'dbg-com', brand: 'Deutsche Börse Group', action: 'publish', path: '/dbg-de/demo/geplante-veroeffentlichung', user: 'helix@adobe.com', status: 200, ms: 900, via: 'schedule',
    },
    {
      at: '2026-11-30T19:15:38.000Z', site: 'dbg-com', brand: 'Deutsche Börse Group', action: 'preview', path: '/dbg-de/demo/geplante-veroeffentlichung', user: 'benp@adobe.com', status: 200, ms: 800,
    },
  ], defaultState(), 'de');
  assert.equal(rows[0].user, 'Zeitplan');
  assert.equal(rows[0].userDetail, 'helix@adobe.com');
  assert.equal(rows[1].user, 'benp@adobe.com');
  assert.equal(rows[1].userDetail, null);
});

test('the Person filter: from the address and back, sent to the API, matching part of any person of an entry', () => {
  const s = parseState('?user=%20benp%40adobe.com%20');
  assert.equal(s.user, 'benp@adobe.com');
  assert.equal(stateQuery({ ...defaultState(), user: 'benp' }), '?user=benp');
  assert.deepEqual(parseState(stateQuery(s)), s);
  assert.equal(new URLSearchParams(auditRequest({ ...defaultState(), user: 'benp' }).url.split('?')[1]).get('user'), 'benp');
  assert.equal(new URLSearchParams(auditRequest(defaultState()).url.split('?')[1]).has('user'), false);
  const items = [
    { site: 'dbg-com', action: 'publish', path: '/a', user: 'helix@adobe.com', via: 'four-eyes', requestedBy: 'anna@example.com', approvedBy: 'BenP@adobe.com' },
    { site: 'dbg-com', action: 'preview', path: '/b', user: 'benp@adobe.com' },
    { site: 'dbg-com', action: 'publish', path: '/c', user: 'helix@adobe.com', via: 'import', feed: 'eqs', startedBy: 'benp@adobe.com' },
    { site: 'dbg-eurex', action: 'preview', path: '/d', user: 'someone@adobe.com' },
  ];
  assert.deepEqual(filterItems(items, { ...defaultState(), user: 'benp' }).map((i) => i.path), ['/a', '/b', '/c'], 'logged user, approver and starter; any case');
  assert.deepEqual(filterItems(items, { ...defaultState(), user: 'anna@' }).map((i) => i.path), ['/a'], 'the requester');
  assert.equal(filterItems(items, defaultState()).length, 4);
  assert.equal(label('person', 'de'), 'Person');
  assert.equal(label('person', 'en'), 'Person');
});

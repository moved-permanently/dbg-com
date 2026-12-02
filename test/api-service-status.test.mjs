/* order 144: Service Status live data: www's three public status fragments (Reports, Systems, Interfaces) parsed, served at /api/service-status and rendered by the service-status block */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parseStatusFragment, STATUS_TABS } from '../tools/workers/dbg-edge/src/api/service-status.js';
import { PUBLIC_ROUTES } from '../tools/workers/dbg-edge/src/api/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { serviceStatusProblems } from '../tools/smoke/checks.mjs';
import { serviceStatusView, statusText } from '../blocks/service-status/view.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/service-status/${name}.html`, import.meta.url), 'utf8');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const G = 'https://deutsche-boerse.goeslive.today';

test('STATUS_TABS: www\'s three tabs with their content ids per language', () => {
  assert.deepEqual(STATUS_TABS.map((t) => [t.id, t.ids.en, t.ids.de, t.name.en, t.name.de]), [
    ['reports', 3788, 3820, 'Reports', 'Reports'],
    ['systems', 3802, 3814, 'Systems', 'Systeme'],
    ['interfaces', 3345338, 3345340, 'Interfaces', 'Interfaces'],
  ]);
});

test('parseStatusFragment (Reports): the note, the pending reports, the eight tables of the selected reports with each report\'s status', () => {
  const tab = parseStatusFragment(fixture('en-reports'));
  assert.match(tab.notes[0], /^Up until 16:00 on any given day/);
  assert.deepEqual(tab.sections.map((s) => s.heading), ['Pending reports', 'Selected reports']);
  assert.deepEqual(tab.sections[0].groups, [{
    title: 'Affected Reports', status: null, message: 'Currently no delayed reports.', columns: [], rows: [],
  }]);
  const groups = tab.sections[1].groups;
  assert.deepEqual(groups.map((g) => g.title), ['Boerse Frankfurt-T7', 'CCP', 'Eurex', 'Eurex-C7', 'Eurex-T7', 'OTC', 'Regulatory Reports', 'Xetra-T7']);
  assert.deepEqual(groups[0].columns, ['Report status', 'Information', 'ETA']);
  assert.equal(groups.reduce((n, g) => n + g.rows.length, 0), 201, '209 rows less the eight header rows');
  assert.deepEqual(groups[0].rows[0], { status: 'available', cells: ['TRPTTL001', '02.12.2026 - 04:42 h Report is available.', ''] });
  assert.ok(groups.flatMap((g) => g.rows).some((r) => r.status === 'stand-by'));
  const de = parseStatusFragment(fixture('de-reports'));
  assert.deepEqual(de.sections.map((s) => s.heading), ['Ausstehende Reports', 'Ausgewählte Reports']);
  assert.deepEqual(de.sections[1].groups[0].columns, ['Report-Status', 'Information', 'ETA']);
});

test('parseStatusFragment (Systems): the overview of end-of-day and availability times, then each system with its status and last message', () => {
  const tab = parseStatusFragment(fixture('en-systems'));
  assert.equal(tab.notes[0], 'Information on delays during the technical start-of-day or end-of-day process.');
  assert.equal(tab.sections.length, 1);
  const [overview, ...systems] = tab.sections[0].groups;
  assert.deepEqual([overview.title, overview.status, overview.columns], [null, null, ['System', 'End-of-day processing', 'Availability']]);
  assert.deepEqual(overview.rows[0], { status: null, cells: ['C7-BRS', '22:05 h', '05:00 h'] });
  assert.equal(systems.length, 8);
  assert.deepEqual([systems[0].title, systems[0].status, systems[0].rows[0].cells], ['Boerse Frankfurt-T7', 'available', ['01.12.2026 23:25 h', 'System is available.', '']]);
});

test('parseStatusFragment (Interfaces): every interface with its status and message; quotes decoded', () => {
  const tab = parseStatusFragment(fixture('en-interfaces'));
  assert.match(tab.notes[0], /^Please note: The data for Market Data Technical Heartbeats/);
  assert.deepEqual(tab.sections.map((s) => s.heading), ['Interfaces']);
  const items = tab.sections[0].groups;
  assert.equal(items.length, 15);
  assert.deepEqual([items[0].title, items[0].status, items[0].rows[0].cells], ['"Connection Test Gateway for MICs: "', 'pending', ['28.11.2026 03:11 h', 'Interface is not available']]);
  assert.equal(items.filter((i) => i.status === 'available').length, 1);
  assert.equal(parseStatusFragment('<p>nothing</p>').sections.length, 0);
});

function www({ failing = null } = {}) {
  const asked = [];
  globalThis.fetch = async (req) => {
    const url = new URL(typeof req === 'string' ? req : req.url);
    asked.push(`${url.pathname}`);
    const m = /\/service-status\/(\d+)!market-status-news$/.exec(url.pathname);
    if (!m || url.hostname !== 'www.deutsche-boerse.com') return new Response('', { status: 404 });
    if (failing === Number(m[1])) return new Response('', { status: 503 });
    const name = {
      3788: 'en-reports', 3802: 'en-systems', 3345338: 'en-interfaces', 3820: 'de-reports', 3814: 'de-systems', 3345340: 'de-interfaces',
    }[m[1]];
    return new Response(fixture(name), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  return asked;
}
const get = (path) => worker.fetch(new Request(`${G}${path}`), { ORIGINS }, { waitUntil: () => {} });

test('GET /api/service-status: the three tabs in the page language, the legend, source and asOf; German from the German fragments', async () => {
  const asked = www();
  const res = await get('/api/service-status?lang=de');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /max-age=60/);
  assert.ok(res.headers.get('etag'));
  const body = await res.json();
  assert.equal(body.lang, 'de');
  assert.deepEqual(body.legend, [{ status: 'available', label: 'Verfügbar' }, { status: 'pending', label: 'Ausstehend' }, { status: 'stand-by', label: 'Stand-by' }]);
  assert.deepEqual(body.tabs.map((t) => [t.id, t.name, t.sections.length]), [['reports', 'Reports', 2], ['systems', 'Systeme', 1], ['interfaces', 'Interfaces', 1]]);
  assert.match(body.meta.source, /Service Status of www\.deutsche-boerse\.com/);
  assert.ok(body.meta.asOf);
  assert.deepEqual(asked.sort(), [3820, 3814, 3345340].map((id) => `/dbg-de/maerkte-services/ps-technologie/service-status/${id}!market-status-news`).sort());
  const en = await (await get('/api/service-status')).json();
  assert.deepEqual([en.lang, en.tabs[1].name, en.legend[0].label], ['en', 'Systems', 'Available']);
  assert.equal((await get('/api/service-status?lang=fr')).status, 400);
});

test('a fragment that does not answer: its tab says so, the others answer, meta.partial; none answering: 502', async () => {
  www({ failing: 3802 });
  const body = await (await get('/api/service-status?lang=en')).json();
  assert.equal(body.meta.partial, true);
  const systems = body.tabs.find((t) => t.id === 'systems');
  assert.deepEqual([systems.sections, systems.error], [[], 'not available right now']);
  assert.equal(body.tabs.find((t) => t.id === 'reports').sections.length, 2);
  globalThis.fetch = async () => new Response('', { status: 503 });
  assert.equal((await get('/api/service-status?lang=en&x=1')).status, 502);
});

test('OpenAPI, public route, readiness helper', () => {
  assert.ok(PUBLIC_ROUTES.includes('GET /api/service-status'));
  const op = OPENAPI.paths['/api/service-status'].get;
  assert.ok(op.responses[200].content['application/json'].schema.$ref.endsWith('/ServiceStatus'));
  assert.ok(OPENAPI.components.schemas.ServiceStatus);
  const body = {
    tabs: [{ id: 'reports', sections: [{ groups: [{ rows: [{}] }, { rows: [{}] }] }] }, { id: 'systems', sections: [{ groups: [{ rows: [{}] }] }] }, { id: 'interfaces', sections: [{ groups: [{ rows: [] }] }] }],
    meta: { asOf: 'x' },
  };
  assert.deepEqual(serviceStatusProblems(body), []);
  assert.deepEqual(serviceStatusProblems({ tabs: [{ id: 'reports', sections: [] }], meta: {} }), ['3 tabs expected, 1', 'reports: no tables', 'no asOf']);
  assert.deepEqual(serviceStatusProblems(null), ['not JSON']);
});

test('the block\'s view: tabs with the first selected, status words for the squares (never colour alone), the legend in the page language', () => {
  const body = {
    lang: 'en',
    legend: [{ status: 'available', label: 'Available' }],
    tabs: [{ id: 'reports', name: 'Reports', notes: ['n'], sections: [] }, { id: 'systems', name: 'Systems', notes: [], sections: [], error: 'not available right now' }],
  };
  const view = serviceStatusView(body, 'de');
  assert.deepEqual(view.tabs.map((t) => [t.id, t.name, t.selected]), [['reports', 'Reports', true], ['systems', 'Systems', false]]);
  assert.equal(view.tabs[1].error, 'Zurzeit nicht verfügbar.');
  assert.equal(statusText('available', 'en'), 'Available');
  assert.equal(statusText('pending', 'de'), 'Ausstehend');
  assert.equal(statusText('stand-by', 'de'), 'Stand-by');
  assert.equal(statusText(null, 'en'), '');
  assert.deepEqual(view.legend, [{ status: 'available', label: 'Verfügbar' }, { status: 'pending', label: 'Ausstehend' }, { status: 'stand-by', label: 'Stand-by' }]);
});

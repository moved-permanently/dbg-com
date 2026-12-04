import { test, afterEach } from 'node:test';
import { showcaseVendorFiles, showcaseMasterFile } from '../tools/workers/dbg-edge/src/import/showcase-files.js';
import { publicVendors } from '../tools/workers/dbg-edge/src/import/mds-public.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { SCHEMA } from '../tools/workers/dbg-edge/src/import/index.js';
import { runPlan, planRows } from '../tools/workers/dbg-edge/src/plans.js';
import { parseMapping } from '../tools/workers/dbg-edge/src/import/mapping.js';
import { CONNECTORS } from '../tools/workers/dbg-edge/src/import/connectors.js';

// order 162: the three plans end to end, as a dropped file runs them (runPlan with a file): the
// vendor list (plans 367 and 250, csv connector), suspensions (plan 394, xls connector) and the
// daily notice kept as it is (pdf-as-is). Invented rows (Testdaten); D1 on node:sqlite.
function wrap(db) {
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
const env = () => {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  return {
    ORIGINS: 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live',
    IMPORTS: wrap(db),
    ADMIN_API_KEY: 'admin-key',
    OVERLAY_TOKEN: 'overlay-token',
  };
};
const realFetch = globalThis.fetch;
const admin = [];
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  admin.push(`${init?.method || 'GET'} ${url}`);
  return new Response('ok', { status: 200 });
};
afterEach(() => { admin.length = 0; });
process.on('exit', () => { globalThis.fetch = realFetch; });

const plan = (number, connector, target, columns, extra = {}) => ({
  plan: `Test ${number}`, number, connector, target, mapping: parseMapping(columns), source: { kind: 'drop' }, feed: 'connector', active: true, ...extra,
});
const drop = (e, p, name, bytes) => runPlan(e, p, 'test', new Date('2026-12-03T09:15:00Z'), { file: { name, bytes } });
const get = async (e, path) => {
  const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today${path}`), e);
  return { res, body: /json/.test(res.headers.get('content-type') || '') ? await res.json() : new Uint8Array(await res.arrayBuffer()) };
};
const cp1252 = (text) => Uint8Array.from([...text].map((c) => (c === '®' ? 0xae : c.charCodeAt(0))));

test('the registry: xls and pdf-as-is are built now; a plan row may name its sheet', () => {
  assert.equal(CONNECTORS.xls.ready, true);
  assert.equal(CONNECTORS['pdf-as-is'].ready, true);
  const [row] = planRows({
    data: [{
      plan: 'Suspensions', number: '394', connector: 'xls', target: 'suspensions', sheet: 'Meta data', source: 'drop', columns: 'ISIN=isin; Name=name', active: 'yes',
    }],
  });
  assert.equal(row.error, null);
  assert.equal(row.sheet, 'Meta data');
});

test('plans 367 and 250: the vendor list in the API, names only where the product set is unique', async () => {
  const e = env();
  const products = cp1252('ID;IPRODUCT;SORTORDER\r\n101;Testbörse® Level 1/Real-time;1\r\n102;Testbörse® Level 1/Delayed;2\r\n103;Testindizes/Real-time;3\r\n');
  const r1 = await drop(e, plan(367, 'csv', 'md-products', 'ID=id; IPRODUCT=name; SORTORDER=sort'), '091500_367_iproduct.csv', products);
  assert.equal(r1.ok, true, r1.error);
  assert.deepEqual(r1.summary, {
    checked: 3, added: 3, changed: 0, removed: 0,
  });
  const pairs = new TextEncoder().encode('ID_VENDOR;ID_IPRODUCT\n7001;101\n7001;102\n7002;103\n');
  const r2 = await drop(e, plan(250, 'csv', 'md-vendors', 'ID_VENDOR=vendor; ID_IPRODUCT=product'), '091501_250_ip_vendorlist.csv', pairs);
  assert.equal(r2.ok, true, r2.error);
  const { res, body } = await get(e, '/api/vendors');
  assert.equal(res.status, 200);
  assert.deepEqual(body.counts, {
    vendors: 2, named: 0, fromMaster: 0, fromPublic: 0, products: 3, pairs: 3, contracts: 0,
  });
  assert.equal(body.products[0].name, 'Testbörse® Level 1/Real-time');
  assert.equal(body.products[0].vendors, 1);
  assert.equal(body.vendors[0].match, 'none');
  assert.deepEqual(body.sources.files.map((f) => f.file), ['091501_250_ip_vendorlist.csv', '091500_367_iproduct.csv']);
  const one = await get(e, '/api/vendors/7001');
  assert.equal(one.res.status, 200);
  assert.deepEqual(one.body.products.map((p) => p.access), ['Real-time', 'Delayed']);
  assert.equal((await get(e, '/api/vendors/9999')).res.status, 404);
  const again = await drop(e, plan(367, 'csv', 'md-products', 'ID=id; IPRODUCT=name; SORTORDER=sort'), '101500_367_iproduct.csv', cp1252('ID;IPRODUCT;SORTORDER\n101;Testbörse® Level 1/Real-time;1\n104;Neu/Delayed;4\n'));
  assert.deepEqual(again.summary, {
    checked: 2, added: 1, changed: 0, removed: 2,
  });
  const bad = await drop(e, plan(250, 'csv', 'md-vendors', 'ID_VENDOR=vendor; ID_IPRODUCT=product'), '101501_250_ip_vendorlist.csv', new TextEncoder().encode('ID_VENDOR;ID_IPRODUCT\nARIVA;101\n'));
  assert.equal(bad.ok, false);
  assert.match(bad.error, /row 2: ID_VENDOR "ARIVA" is no number/);
  assert.equal((await get(e, '/api/vendors')).body.counts.pairs, 3, 'a refused file writes nothing');
});

const susPlan = plan(394, 'xls', 'suspensions', 'Nr.=nr; ISIN=isin; Name=name; Marktsegment=segment; Wertpapierart=type; Antragstyp=request', { sheet: 'Meta data' });
const fx = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/import/${name}`, import.meta.url)));

test('plan 394: the xls file read, checked, its notice page published, the current list in the API', async () => {
  const e = env();
  const r = await drop(e, susPlan, '193730_394_Web_Sus_Announcement_261202_1.xls', fx('sus-testdaten.xls'));
  assert.equal(r.ok, true, r.error);
  assert.equal(r.path, '/dbg-de/feeds/aussetzung/2026-12-02-1');
  assert.ok(admin.some((a) => a === 'POST https://admin.hlx.page/preview/moved-permanently/dbg-com/main/dbg-de/feeds/aussetzung/2026-12-02-1'));
  assert.ok(admin.some((a) => a === 'POST https://admin.hlx.page/live/moved-permanently/dbg-com/main/dbg-de/feeds/aussetzung/2026-12-02-1'));
  assert.equal(admin.filter((a) => a.startsWith('POST')).length, 2, 'the import\'s own preview and publish only');
  const { body } = await get(e, '/api/suspensions');
  assert.equal(body.date, '2026-12-02');
  assert.deepEqual(body.rows.map((x) => x.name), ['TESTDATEN ALPHA AG', 'TESTDATEN BETA SE', 'Testdaten Gamma Größe Ü']);
  assert.equal(body.notices[0].url, 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/aussetzung/2026-12-02-1');
  const x = await drop(e, susPlan, '193731_394_Web_Sus_Announcement_261202_2.xlsx', fx('sus-testdaten.xlsx'));
  assert.equal(x.ok, true, x.error);
});

test('plan 394: one bad check digit refuses the file; nothing is written or published', async () => {
  const e = env();
  const r = await drop(e, susPlan, '193730_394_Web_Sus_Announcement_261202_1.xls', fx('sus-bad-isin.xls'));
  assert.equal(r.ok, false);
  assert.match(r.error, /row 3: XT000TEST025 is no valid ISIN \(format or check digit\)/);
  assert.equal(admin.filter((a) => a.startsWith('POST')).length, 0);
  assert.deepEqual((await get(e, '/api/suspensions')).body.rows, []);
  const csv = await drop(e, susPlan, '193730_394_Web_Sus_Announcement_261202_1.xls', new TextEncoder().encode('Nr.;ISIN\n1;XT000TEST016'));
  assert.match(csv.error, /no Excel file/);
});

test('pdf-as-is: the notice kept unchanged, served on the group host with its date, linked from the list', async () => {
  const e = env();
  const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Creator (Testdaten) /CreationDate (D:20261202082113+01\'00\') >> endobj\n%%EOF\n');
  const p = plan(9394, 'pdf-as-is', 'file-as-is', '', { source: { kind: 'url', url: 'https://www.cashmarket.deutsche-boerse.com/x/Sus_Announcement.pdf' } });
  const r = await drop(e, p, 'Sus_Announcement.pdf', pdf);
  assert.equal(r.ok, true, r.error);
  const served = await get(e, '/dbg-de/feeds/dokumente/sus-announcement.pdf');
  assert.equal(served.res.status, 200);
  assert.equal(served.res.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(served.body, pdf);
  const again = await drop(e, p, 'Sus_Announcement.pdf', pdf);
  assert.match(again.title, /unverändert \(2026-12-02\)/);
  const { body } = await get(e, '/api/suspensions');
  assert.deepEqual([body.pdf.date, body.pdf.url], ['2026-12-02', 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/dokumente/sus-announcement.pdf']);
  const html = await drop(e, p, 'Sus_Announcement.pdf', new TextEncoder().encode('<html>'));
  assert.match(html.error, /no PDF/);
});

test('the showcase files for the drop: downloads in DBG\'s names that the plans read', async () => {
  const e = env();
  const names = [];
  for (const sample of ['vendor-products', 'vendor-pairs', 'suspensions']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/import/sample/${sample}`), e);
    assert.equal(res.status, 200);
    names.push(res.headers.get('x-file-name'));
    assert.match(res.headers.get('content-disposition'), /^attachment; filename="\d{6}_(367|250|394)_/);
  }
  assert.match(names[0], /^\d{6}_367_iproduct\.csv$/);
  assert.match(names[1], /^\d{6}_250_ip_vendorlist\.csv$/);
  assert.equal(names[2], '090000_394_Web_Sus_Announcement_261202_1.xls');
  const xls = new Uint8Array(await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/import/sample/suspensions'), e)).arrayBuffer());
  const r = await drop(e, susPlan, names[2], xls);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual((await get(e, '/api/suspensions')).body.rows.map((x) => [x.isin, x.name]), [['SG1Q02920318', 'PLACE HOLDINGS SD -,05']]);
});

// order 166b: a faulty showcase file beside the three (plan 394, DBG's naming): the public row of
// 2 Dec plus invented rows (Testdaten), one with a wrong ISIN check digit. Dropping it is refused
// with the row and the reason, and the current suspensions stay exactly as they were.
test('the faulty showcase file: offered, refused with its row and reason, the suspension list unchanged', async () => {
  const e = env();
  const sample = async (name) => {
    const res = await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/import/sample/${name}`), e);
    return { res, bytes: new Uint8Array(await res.arrayBuffer()) };
  };
  const good = await sample('suspensions');
  assert.equal((await drop(e, susPlan, good.res.headers.get('x-file-name'), good.bytes)).ok, true);
  const before = (await get(e, '/api/suspensions')).body;
  const posts = admin.filter((a) => a.startsWith('POST')).length;
  const faulty = await sample('suspensions-faulty');
  assert.equal(faulty.res.status, 200);
  const name = faulty.res.headers.get('x-file-name');
  assert.match(name, /^\d{6}_394_Web_Sus_Announcement_\d{6}_\d+\.xls$/);
  assert.match(faulty.res.headers.get('content-disposition'), new RegExp(`filename="${name}"`));
  const r = await drop(e, susPlan, name, faulty.bytes);
  assert.equal(r.ok, false);
  assert.match(r.error, /row 4: XT000TEST058 is no valid ISIN \(format or check digit\)/);
  // the list, not the request's timing (meta.tookMs is 0 or 1 ms by chance: the deploy's tests
  // failed on it 2 runs in 6 on 3 Dec 2026)
  const untimed = ({ meta: { tookMs, ...meta } = {}, ...rest }) => ({ ...rest, meta });
  assert.deepEqual(untimed((await get(e, '/api/suspensions')).body), untimed(before), 'the list exactly as before');
  assert.equal(admin.filter((a) => a.startsWith('POST')).length, posts, 'nothing published');
});

// order 198: plan 187, the vendor master: names and addresses for the vendor numbers, contracts,
// where each name comes from; a bad row refuses the file and nothing is written; the same file
// again changes nothing
test('plan 187: the vendor master names the vendor list; a refused file writes nothing', async () => {
  const e = env();
  const master = plan(187, 'csv', 'md-vendor-master', 'ID=id; ID_P_CONTRACT=contract; NAME=name; URL=url; STRASSE_POSTFACH=street; PLZ_ORT=city; PLZ_LAND=country; PHONE=phone; FAX=fax');
  await drop(e, plan(367, 'csv', 'md-products', 'ID=id; IPRODUCT=name; SORTORDER=sort'), '091500_367_iproduct.csv', cp1252('ID;IPRODUCT;SORTORDER\r\n101;Testbörse® Level 1/Real-time;1\r\n102;Testindizes/Real-time;2\r\n'));
  await drop(e, plan(250, 'csv', 'md-vendors', 'ID_VENDOR=vendor; ID_IPRODUCT=product'), '091501_250_ip_vendorlist.csv', new TextEncoder().encode('ID_VENDOR;ID_IPRODUCT\n7001;101\n7002;102\n'));
  const file = cp1252('ID;ID_P_CONTRACT;NAME;URL;STRASSE_POSTFACH;PLZ_ORT;PLZ_LAND;PHONE;FAX\r\n7001;501;Alpha Testdaten GmbH ;;Teststraße 1;60311 Frankfurt am Main;Germany;;\r\n7001;502;Alpha Testdaten GmbH;;Teststraße 1;60311 Frankfurt am Main;Germany;;\r\n7009;501;Omega Testdaten SE;;Testweg 9;10115 Berlin;Germany;;\r\n');
  const r = await drop(e, master, '091502_187_vendor.csv', file);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.summary, {
    checked: 2, added: 2, changed: 0, removed: 0,
  });
  const { body } = await get(e, '/api/vendors');
  assert.deepEqual(body.counts, {
    vendors: 3, named: 2, fromMaster: 2, fromPublic: 0, products: 2, pairs: 2, contracts: 2,
  });
  const alpha = body.vendors.find((v) => v.id === 7001);
  assert.equal(alpha.name, 'Alpha Testdaten GmbH');
  assert.equal(alpha.nameSource, 'master');
  assert.deepEqual(alpha.contracts, [501, 502]);
  assert.equal(alpha.city, '60311 Frankfurt am Main');
  assert.deepEqual(body.vendors.find((v) => v.id === 7009).products, [], 'a master vendor without products');
  assert.equal(body.vendors.find((v) => v.id === 7002).nameSource, 'none');
  assert.ok(body.sources.files.some((f) => f.file === '091502_187_vendor.csv' && f.plan === 187));
  const one = await get(e, '/api/vendors/7001');
  assert.equal(one.body.nameSource, 'master');
  assert.deepEqual(one.body.contracts, [501, 502]);
  const again = await drop(e, master, '101502_187_vendor.csv', file);
  assert.deepEqual(again.summary, {
    checked: 2, added: 0, changed: 0, removed: 0,
  });
  const bad = await drop(e, master, '111502_187_vendor.csv', cp1252('ID;ID_P_CONTRACT;NAME;URL;STRASSE_POSTFACH;PLZ_ORT;PLZ_LAND;PHONE;FAX\r\n7003;503;Gamma Testdaten AG;;A;B;C;;\r\n7003;503;Gamma Testdaten AG;;A;B;C;;\r\n'));
  assert.equal(bad.ok, false);
  assert.match(bad.error, /row 3: ID 7003 with contract 503 is there twice/);
  assert.equal((await get(e, '/api/vendors')).body.counts.fromMaster, 2, 'the refused file wrote nothing');
});

// order 198: the showcase's own 187 file, read by the csv connector as it is, names every vendor
// number of the showcase's 250 file
test('plan 187: the showcase file through the csv connector: 136 vendors, all named from the master', async () => {
  const e = env();
  const master = plan(187, 'csv', 'md-vendor-master', 'ID=id; ID_P_CONTRACT=contract; NAME=name; URL=url; STRASSE_POSTFACH=street; PLZ_ORT=city; PLZ_LAND=country; PHONE=phone; FAX=fax');
  const files = showcaseVendorFiles(publicVendors(), '091500');
  await drop(e, plan(367, 'csv', 'md-products', 'ID=id; IPRODUCT=name; SORTORDER=sort'), files.products.name, files.products.bytes);
  await drop(e, plan(250, 'csv', 'md-vendors', 'ID_VENDOR=vendor; ID_IPRODUCT=product'), files.pairs.name, files.pairs.bytes);
  const m = showcaseMasterFile(publicVendors(), '091502');
  const r = await drop(e, master, m.name, m.bytes);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.summary.added, 136);
  const { body } = await get(e, '/api/vendors');
  assert.equal(body.counts.vendors, 136);
  assert.equal(body.counts.fromMaster, 136);
  assert.equal(body.counts.fromPublic, 0);
  assert.equal(body.vendors.filter((v) => !v.products.length).length, 7, 'the seven public vendors without products');
  assert.ok(body.vendors.every((v) => v.name === v.name.trim()));
});

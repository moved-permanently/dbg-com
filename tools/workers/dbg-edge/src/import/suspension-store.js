/**
 * Suspensions and the daily notice PDF (order 162): two import plan targets, their D1 tables
 * (IMPORTS) and the public answers.
 *
 *   suspensions  plan 394 (xls connector, sheet "Meta data"; mapping Nr.=nr; ISIN=isin;
 *                Name=name; Marktsegment=segment; Wertpapierart=type; Antragstyp=request):
 *                checks every row (suspensions.js), keeps the file's rows in sus_files and
 *                publishes its notice page under /dbg-de/feeds/aussetzung/ (publish.js)
 *   file-as-is   a pdf-as-is plan (the public daily notice "Bekanntmachung Freiverkehr (Open
 *                Market) - Aussetzung der Preisfeststellung", once a day, one request): the file
 *                unchanged in files, served at /dbg-de/feeds/dokumente/<name>.pdf
 *
 * GET /api/suspensions answers the current suspensions (the latest day's files), the notice pages
 * and the daily PDF with its date. Tests: test/dbg-edge-suspension-store.test.mjs.
 */
import { ApiError } from '../api/http.js';
import {
  suspensionRows, suspensionFile, noticePage, currentSuspensions,
} from './suspensions.js';
import { isPdf, pdfDate } from './pdf.js';
import { publishPage } from './publish.js';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS sus_files (file TEXT PRIMARY KEY, date TEXT NOT NULL, seq INTEGER NOT NULL,
    at TEXT NOT NULL, path TEXT, rows TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, name TEXT NOT NULL, content_type TEXT NOT NULL,
    bytes BLOB NOT NULL, size INTEGER NOT NULL, sha TEXT NOT NULL, date TEXT, at TEXT NOT NULL, source TEXT)`,
  // order 210: when a kept file was last checked at its source (also when it was unchanged)
  'CREATE TABLE IF NOT EXISTS file_checks (path TEXT PRIMARY KEY, at TEXT NOT NULL, source TEXT)',
];
const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.batch(TABLES.map((sql) => db.prepare(sql)));
  ready.add(db);
}

const HOST = 'https://deutsche-boerse.goeslive.today';
export const FILES_PREFIX = '/dbg-de/feeds/dokumente/';
const PDF_PATH = `${FILES_PREFIX}sus-announcement.pdf`;
const LIST_DE = '/dbg-de/maerkte-services/handel/aussetzung-der-preisfeststellung';

async function sha256(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function latestPdf(db) {
  return db.prepare(`SELECT f.path, f.name, f.size, f.sha, f.date, f.at, f.source, c.at AS checked
    FROM files f LEFT JOIN file_checks c ON c.path = f.path WHERE f.path = ?`).bind(PDF_PATH).first();
}
// read: when the kept notice last changed; checked (order 210): when the plan last looked at www
const pdfLink = (row) => (row ? {
  url: `${HOST}${row.path}`, date: row.date, read: row.at, checked: row.checked || row.at, size: row.size, source: row.source,
} : null);

/** target suspensions (plan 394) */
export async function writeSuspensions(env, {
  rows, files, plan, step = () => {},
}) {
  const file = files[0]?.name || '';
  const { date, seq } = suspensionFile(file);
  const checked = suspensionRows(rows);
  await ensure(env.IMPORTS);
  const pdf = pdfLink(await latestPdf(env.IMPORTS));
  const page = noticePage({
    rows: checked, date, seq, file, pdf,
  });
  const before = await env.IMPORTS.prepare('SELECT rows FROM sus_files WHERE file = ?').bind(file).first();
  await env.IMPORTS.prepare(`INSERT INTO sus_files (file, date, seq, at, path, rows) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(file) DO UPDATE SET date = excluded.date, seq = excluded.seq, at = excluded.at, path = excluded.path,
    rows = excluded.rows`).bind(file, date, seq, new Date().toISOString(), page.path, JSON.stringify(checked)).run();
  step('write', { rows: checked.length });
  const published = await publishPage(env, page, `plan-${plan.number ?? 394}`, step);
  return {
    ok: published.ok,
    summary: {
      checked: checked.length,
      added: before ? 0 : checked.length,
      changed: before ? checked.length : 0,
      removed: 0,
    },
    title: page.title,
    path: page.path,
    ...(published.ok ? {} : { error: `the notice page was not published (preview ${published.preview}, publish ${published.publish})` }),
  };
}

/**
 * target file-as-is: the file unchanged (pdf-as-is: the daily notice). Order 210: every run counts
 * as a check (file_checks); a notice older than the one kept (by its own date) never replaces it;
 * the source kept is the file's own URL (the link a page gave), else the plan's
 */
export async function writeFileAsIs(env, { files, plan }) {
  const f = files.find((x) => x.bytes);
  if (!f) throw new ApiError(400, 'refused', 'the plan read no file to keep');
  await ensure(env.IMPORTS);
  const sha = await sha256(f.bytes);
  const date = f.contentType === 'application/pdf' ? pdfDate(f.bytes) : null;
  const before = await latestPdf(env.IMPORTS);
  const source = f.url || plan.source?.url || null;
  const at = new Date().toISOString();
  await env.IMPORTS.prepare(`INSERT INTO file_checks (path, at, source) VALUES (?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET at = excluded.at, source = excluded.source`).bind(PDF_PATH, at, source).run();
  const unchanged = (title) => ({
    ok: true,
    summary: {
      checked: 1, added: 0, changed: 0, removed: 0,
    },
    title,
    path: LIST_DE,
  });
  if (before?.sha === sha) return unchanged(`${f.name} unverändert (${date || 'ohne Datum'})`);
  if (before?.date && date && date < before.date) {
    return unchanged(`${f.name} vom ${date} ist älter als die gehaltene Bekanntmachung vom ${before.date}: behalten`);
  }
  await env.IMPORTS.prepare(`INSERT INTO files (path, name, content_type, bytes, size, sha, date, at, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET name = excluded.name,
    content_type = excluded.content_type, bytes = excluded.bytes, size = excluded.size, sha = excluded.sha,
    date = excluded.date, at = excluded.at, source = excluded.source`)
    .bind(PDF_PATH, f.name, f.contentType, f.bytes, f.bytes.length, sha, date, at, source)
    .run();
  return {
    ok: true,
    summary: {
      checked: 1, added: before ? 0 : 1, changed: before ? 1 : 0, removed: 0,
    },
    title: `${f.name} vom ${date || 'unbekannten Datum'} veröffentlicht`,
    path: LIST_DE,
  };
}

/** the pdf-as-is connector: a PDF kept as it is (only its header is checked) */
export const pdfAsIs = {
  ready: true,
  accepts: ['.pdf'],
  description: 'PDF kept as it is: the header checked, the date read from its info; published unchanged',
  read: async ({ name, bytes }) => {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!isPdf(b)) throw new ApiError(400, 'refused', `${name}: the file is no PDF`);
    if (b.length > 10 * 1024 * 1024) throw new ApiError(400, 'refused', `${name}: more than 10 MB`);
    return { files: [{ name, bytes: b, contentType: 'application/pdf' }] };
  },
};

/** GET /dbg-de/feeds/dokumente/<name>.pdf: a kept file, as it came */
export async function servedFile(path, env) {
  if (!env.IMPORTS) return null;
  await ensure(env.IMPORTS);
  const row = await env.IMPORTS.prepare('SELECT name, content_type, bytes, sha, date FROM files WHERE path = ?').bind(path).first();
  if (!row) return null;
  return new Response(row.bytes instanceof Uint8Array ? row.bytes : new Uint8Array(row.bytes), {
    headers: {
      'content-type': row.content_type,
      'content-disposition': `inline; filename="${row.name.replace(/"/g, '')}"`,
      'cache-control': 'public, max-age=300',
      etag: `"${row.sha}"`,
      ...(row.date ? { 'last-modified': new Date(`${row.date}T00:00:00Z`).toUTCString() } : {}),
      'x-robots-tag': 'noindex',
    },
  });
}

/** GET /api/suspensions */
export async function suspensionsApi(env) {
  if (!env.IMPORTS) throw new ApiError(503, 'unavailable', 'the suspension list is not set up');
  await ensure(env.IMPORTS);
  const { results } = await env.IMPORTS.prepare('SELECT file, date, seq, at, path, rows FROM sus_files ORDER BY date DESC, seq DESC LIMIT 60').bind().all();
  const files = (results || []).map((r) => ({ ...r, rows: JSON.parse(r.rows) }));
  const current = currentSuspensions(files);
  const pdf = pdfLink(await latestPdf(env.IMPORTS));
  return {
    body: {
      date: current.date,
      rows: current.rows,
      notices: files.slice(0, 20).map((f) => ({
        date: f.date, seq: f.seq, file: f.file, path: f.path, url: f.path ? `${HOST}${f.path}` : null, rows: f.rows.length,
      })),
      pdf,
    },
    meta: {
      source: 'DBG Import Center, plan 394 (suspension files) and the public daily notice PDF (Bekanntmachung Freiverkehr)',
      asOf: files[0]?.at || pdf?.read || null,
      delayMinutes: null,
      mock: false,
    },
    maxAge: 60,
  };
}

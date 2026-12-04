/**
 * The file drop's routes (order 202): dropped files are stored in R2 (binding DROPS, bucket
 * dbg-import-drops, EU jurisdiction) and the import reads them from there, so a file is never
 * read into memory whole. The rules (sizes, parts, keys, retention) are in drop-store.js.
 *
 *   POST /api/import/drop                  the file as the body (at most 100 MB), its name in
 *                                          x-file-name: stored as it streams in, then imported
 *   POST /api/import/drop/start            x-file-name (x-file-size optional): a part-wise upload
 *   PUT  /api/import/drop/part?key=&upload=&part=n   one part (1 to 10,000, at most 100 MB)
 *   POST /api/import/drop/complete?key=&upload=      the parts put together, then imported
 *   POST /api/import/drop/abort?key=&upload=         the upload given up (its parts deleted)
 *   POST /api/import/drop/retry?key=       a kept drop imported again from the stored copy
 *   GET  /api/import/drops                 the drops of the last 7 days and the retention
 *
 * The file name picks the plan before anything is stored (plans.js planForFile), so a file for an
 * unknown plan is never kept. After the import a drop is deleted when it finished ok; any other
 * is kept for a retry until the bucket's lifecycle rule removes it 7 days after it was stored
 * (unfinished part-wise uploads are aborted after 1 day). D1 (IMPORTS) keeps a row per drop
 * (drops) and the parts of an upload until it completes (drop_parts).
 */
import { ApiError } from '../api/http.js';
import {
  DROP_LIMITS, PARTS_ROUTE, dropSizeAnswer, partCheck, partsCheck, dropKey, isDropKey, retention,
} from './drop-store.js';
import { r2Source } from './sources.js';
import { planForFile, dropFile } from '../plans.js';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS drops (key TEXT PRIMARY KEY, name TEXT NOT NULL, plan INTEGER NOT NULL,
    size INTEGER, parts INTEGER, upload_id TEXT, state TEXT NOT NULL, at TEXT NOT NULL, by TEXT,
    claimed_at TEXT, done_at TEXT, ok INTEGER, error TEXT, kept_until TEXT, tries INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS drop_parts (key TEXT NOT NULL, part INTEGER NOT NULL, size INTEGER NOT NULL,
    etag TEXT NOT NULL, PRIMARY KEY (key, part))`,
];
const ready = new WeakSet();
export async function ensureDropTables(db) {
  if (ready.has(db)) return;
  await db.batch(TABLES.map((sql) => db.prepare(sql)));
  ready.add(db);
}

/** how the answers and the monitor say how long a failed drop is kept */
export const RETENTION = {
  keptDays: DROP_LIMITS.keptDays,
  rule: `a drop is deleted as soon as its import finished ok; any other is kept for a retry and deleted ${DROP_LIMITS.keptDays} days after it was stored; an unfinished part-wise upload is given up after 1 day`,
};

/** a run still importing after this long was cut off (the Worker's limits): it may be retried */
const STALE_MS = 15 * 60 * 1000;

const answer = (status, body) => ({ status, body });
const refusal = (status, error, message) => answer(status, { error, message });

function fileName(request) {
  const name = request.headers.get('x-file-name') || '';
  try {
    return decodeURIComponent(name);
  } catch {
    return name; // refused as a name off the rule
  }
}

/** a drop as the answers show it */
export function storedView(row) {
  if (!row) return null;
  return {
    key: row.key,
    name: row.name,
    plan: row.plan,
    size: row.size,
    parts: row.parts || null,
    state: row.state,
    at: row.at,
    kept: row.state === 'kept',
    keptUntil: row.kept_until || null,
    keptDays: DROP_LIMITS.keptDays,
    tries: row.tries || 0,
  };
}

const getRow = (db, key) => db.prepare('SELECT * FROM drops WHERE key = ?').bind(key).first();

/** a run's answer: 200 when ok, else the refusal's status (400) or 502 */
function runAnswer(result) {
  if (result.ok) return answer(200, result);
  return answer(result.status || 502, { ...result, error: result.code || 'failed', message: result.error });
}

/** the import of a stored drop, then its retention: deleted when it finished ok, else kept */
async function importStored(env, key, by, { storeMs = null } = {}) {
  const db = env.IMPORTS;
  const now = new Date();
  const stale = new Date(now.getTime() - STALE_MS).toISOString();
  const row = await db.prepare(`UPDATE drops SET state = 'importing', claimed_at = ?, tries = tries + 1
    WHERE key = ? AND (state IN ('stored', 'kept') OR (state = 'importing' AND claimed_at < ?)) RETURNING *`)
    .bind(now.toISOString(), key, stale).first();
  if (!row) throw new ApiError(409, 'busy', `${key} is being imported or cannot be imported now`);
  let result;
  try {
    result = await dropFile(env, row.name, {
      source: r2Source(env.DROPS, key, row.name, row.size), key, parts: row.parts || null, storeMs,
    }, by, now);
  } catch (e) {
    // refused before the run (the plan left the sheet): kept, as a failed run
    const kept = retention({ ok: false, at: row.at });
    await db.prepare('UPDATE drops SET state = ?, ok = 0, error = ?, done_at = ?, kept_until = ? WHERE key = ?')
      .bind(kept.state, e.message || 'failed', new Date().toISOString(), kept.keptUntil, key).run();
    throw e;
  }
  const r = retention({ ok: result.ok, at: row.at });
  if (!r.keep) await env.DROPS.delete(key);
  const doneAt = new Date().toISOString();
  await db.prepare('UPDATE drops SET state = ?, ok = ?, error = ?, done_at = ?, kept_until = ? WHERE key = ?')
    .bind(r.state, result.ok ? 1 : 0, result.error ?? null, doneAt, r.keptUntil, key)
    .run();
  return runAnswer({
    ...result,
    stored: storedView({
      ...row, state: r.state, kept_until: r.keptUntil, tries: row.tries,
    }),
    retention: RETENTION,
  });
}

/** POST /api/import/drop: stored as the body streams in, then imported from R2 */
async function dropOne(request, env, by) {
  const length = request.headers.get('content-length');
  const tooLarge = dropSizeAnswer(length);
  if (tooLarge) return tooLarge;
  const name = fileName(request);
  const size = Number(length);
  const { parts } = await planForFile(name, size);
  const at = new Date();
  const key = dropKey({ number: parts.number, name, at });
  const started = Date.now();
  await env.DROPS.put(key, request.body, {
    httpMetadata: { contentType: request.headers.get('content-type') || 'application/octet-stream' },
    customMetadata: { name, plan: String(parts.number), by },
  });
  const storeMs = Date.now() - started;
  await env.IMPORTS.prepare('INSERT INTO drops (key, name, plan, size, state, at, by) VALUES (?, ?, ?, ?, \'stored\', ?, ?)')
    .bind(key, name, parts.number, size, at.toISOString(), by).run();
  return importStored(env, key, by, { storeMs });
}

const next = (key, upload) => {
  const q = `key=${encodeURIComponent(key)}&upload=${encodeURIComponent(upload)}`;
  return {
    part: `PUT /api/import/drop/part?${q}&part=<n>`,
    complete: `POST /api/import/drop/complete?${q}`,
    abort: `POST /api/import/drop/abort?${q}`,
  };
};

/** POST /api/import/drop/start: the plan check, then a multipart upload in R2 */
async function start(request, env, by) {
  const name = fileName(request);
  const sizeHeader = request.headers.get('x-file-size');
  const size = /^\d+$/.test(sizeHeader || '') ? Number(sizeHeader) : null;
  const { plan, parts } = await planForFile(name, size);
  const at = new Date();
  const key = dropKey({ number: parts.number, name, at });
  const upload = await env.DROPS.createMultipartUpload(key, {
    httpMetadata: { contentType: request.headers.get('content-type') || 'application/octet-stream' },
    customMetadata: { name, plan: String(parts.number), by },
  });
  await env.IMPORTS.prepare(`INSERT INTO drops (key, name, plan, size, upload_id, state, at, by)
    VALUES (?, ?, ?, ?, ?, 'uploading', ?, ?)`).bind(key, name, parts.number, size, upload.uploadId, at.toISOString(), by).run();
  return answer(200, {
    key,
    uploadId: upload.uploadId,
    plan: {
      number: parts.number, plan: plan.plan, connector: plan.connector, target: plan.target,
    },
    rules: PARTS_ROUTE,
    next: next(key, upload.uploadId),
    retention: RETENTION,
  });
}

/** the upload a part, complete or abort names: its drops row (404 when there is none) */
async function uploadRow(env, url) {
  const key = url.searchParams.get('key');
  const upload = url.searchParams.get('upload') || '';
  if (!isDropKey(key)) throw new ApiError(400, 'bad-key', 'key: give the key the start answered');
  const row = await getRow(env.IMPORTS, key);
  if (!row || row.upload_id !== upload) throw new ApiError(404, 'no-upload', `no part-wise upload ${upload} of ${key}`);
  if (row.state !== 'uploading') throw new ApiError(409, 'not-uploading', `${key} is ${row.state}, no longer uploading`);
  return row;
}

/** PUT /api/import/drop/part: one part, stored as it streams in */
async function part(request, env, url) {
  const number = url.searchParams.get('part');
  const length = request.headers.get('content-length');
  const bad = partCheck(number, length);
  if (bad) return bad;
  const row = await uploadRow(env, url);
  const upload = env.DROPS.resumeMultipartUpload(row.key, row.upload_id);
  const uploaded = await upload.uploadPart(Number(number), request.body);
  await env.IMPORTS.prepare('INSERT OR REPLACE INTO drop_parts (key, part, size, etag) VALUES (?, ?, ?, ?)')
    .bind(row.key, Number(number), Number(length), uploaded.etag).run();
  return answer(200, {
    key: row.key, part: Number(number), size: Number(length), etag: uploaded.etag,
  });
}

/** POST /api/import/drop/complete: the parts checked and put together, then imported */
async function complete(env, url, by) {
  const row = await uploadRow(env, url);
  const db = env.IMPORTS;
  const { results } = await db.prepare('SELECT part, size, etag FROM drop_parts WHERE key = ? ORDER BY part').bind(row.key).all();
  const checked = partsCheck(results);
  const upload = env.DROPS.resumeMultipartUpload(row.key, row.upload_id);
  await upload.complete(checked.parts.map((p) => ({ partNumber: p.part, etag: p.etag })));
  // kept for 7 days from now: the lifecycle rule counts from the object, made at completion
  const at = new Date().toISOString();
  await db.batch([
    db.prepare('UPDATE drops SET state = \'stored\', size = ?, parts = ?, at = ? WHERE key = ?').bind(checked.size, checked.count, at, row.key),
    db.prepare('DELETE FROM drop_parts WHERE key = ?').bind(row.key),
  ]);
  return importStored(env, row.key, by);
}

/** POST /api/import/drop/abort: the upload given up; R2 deletes its parts */
async function abort(env, url) {
  const row = await uploadRow(env, url);
  await env.DROPS.resumeMultipartUpload(row.key, row.upload_id).abort();
  const db = env.IMPORTS;
  await db.batch([
    db.prepare('UPDATE drops SET state = \'aborted\', done_at = ? WHERE key = ?').bind(new Date().toISOString(), row.key),
    db.prepare('DELETE FROM drop_parts WHERE key = ?').bind(row.key),
  ]);
  return answer(200, { ok: true, aborted: true, key: row.key });
}

/** POST /api/import/drop/retry: a kept drop imported again from its stored copy */
async function retry(env, url, by) {
  const key = url.searchParams.get('key');
  if (!isDropKey(key)) throw new ApiError(400, 'bad-key', 'key: give the key of a stored drop');
  const row = await getRow(env.IMPORTS, key);
  if (!row) return refusal(404, 'not-found', `no drop ${key}`);
  if (row.state === 'deleted') return refusal(409, 'imported', `${row.name} was imported ok; its stored copy was deleted`);
  if (row.state === 'uploading' || row.state === 'aborted') return refusal(409, row.state, `${row.name} was never stored whole (${row.state})`);
  if (!await env.DROPS.head(key)) {
    await env.IMPORTS.prepare('UPDATE drops SET state = \'gone\' WHERE key = ?').bind(key).run();
    return refusal(410, 'gone', `${row.name} is no longer stored: the bucket deletes a drop ${DROP_LIMITS.keptDays} days after it was stored`);
  }
  return importStored(env, key, by);
}

/** GET /api/import/drops: the drops of the last 7 days, newest first, and the retention */
async function list(env) {
  const since = new Date(Date.now() - (DROP_LIMITS.keptDays + 1) * 86400000).toISOString();
  const { results } = await env.IMPORTS.prepare('SELECT * FROM drops WHERE at >= ? ORDER BY at DESC LIMIT 50').bind(since).all();
  return answer(200, {
    retention: RETENTION,
    limits: {
      request: DROP_LIMITS.request,
      partMin: DROP_LIMITS.partMin,
      parts: DROP_LIMITS.parts,
      whole: DROP_LIMITS.whole,
    },
    items: results.map(storedView),
  });
}

/** the drops of these keys as the recent imports show them: { key: view } */
export async function dropsByKey(env, keys) {
  const wanted = [...new Set(keys.filter(isDropKey))];
  if (!wanted.length) return {};
  await ensureDropTables(env.IMPORTS);
  const { results } = await env.IMPORTS.prepare(`SELECT * FROM drops WHERE key IN (${wanted.map(() => '?').join(', ')})`)
    .bind(...wanted).all();
  return Object.fromEntries(results.map((r) => [r.key, storedView(r)]));
}

const ROUTES = {
  '': ['POST', (request, env, url, by) => dropOne(request, env, by)],
  start: ['POST', (request, env, url, by) => start(request, env, by)],
  part: ['PUT', (request, env, url) => part(request, env, url)],
  complete: ['POST', (request, env, url, by) => complete(env, url, by)],
  abort: ['POST', (request, env, url) => abort(env, url)],
  retry: ['POST', (request, env, url, by) => retry(env, url, by)],
};

/** the sub-routes /api/import/drop/<sub> (none: the drop itself) */
export const DROP_ROUTES = Object.keys(ROUTES).filter(Boolean);

/** /api/import/drop[/<sub>] and /api/import/drops: { status, body } */
export async function dropsApi(request, env, by, what, sub) {
  if (!env.DROPS) return refusal(503, 'unavailable', 'the drop store (R2) is not set up');
  await ensureDropTables(env.IMPORTS);
  const url = new URL(request.url);
  if (what === 'drops') {
    if (request.method !== 'GET') return refusal(405, 'method-not-allowed', 'only GET');
    return list(env);
  }
  const [method, run] = ROUTES[sub || ''];
  if (request.method !== method) return refusal(405, 'method-not-allowed', `only ${method}`);
  return run(request, env, url, by);
}

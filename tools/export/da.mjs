/**
 * Content export from Document Authoring (order 103), read only: every document (HTML as DA
 * stores it), sheet (JSON) and media file of a site, under its DA path, plus manifest.json (path,
 * type, size, lastModified, sha256). The CLIs are tools/export/export.mjs and restore.mjs (a dry
 * run, and since order 129 a real restore into a prefix under /drafts/); the guide is
 * docs/export.md. Unit tests: test/export-da.test.mjs, test/export-restore.test.mjs (a fake DA).
 */
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';

const DA = 'https://admin.da.live';

/** document (html), sheet (json) or media (everything else) */
export const typeOf = (ext) => ({ html: 'document', json: 'sheet' }[String(ext).toLowerCase()] || 'media');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** a request queue: at most `concurrency` at a time, starts at least spacingMs apart, retries */
function requester({
  fetchFn, token, spacingMs, retries, retryBaseMs,
}) {
  let last = 0;
  const auth = token ? { authorization: `Bearer ${token}` } : {};
  // `make` (since order 129): the method and body of a write, made anew for every attempt (a
  // multipart body can be sent only once)
  return async function request(url, headers = {}, make = null) {
    for (let attempt = 0; ; attempt += 1) {
      const wait = last + spacingMs - Date.now();
      last = Math.max(Date.now(), last + spacingMs);
      // eslint-disable-next-line no-await-in-loop
      if (wait > 0) await sleep(wait);
      let res = null;
      let error = null;
      try {
        // eslint-disable-next-line no-await-in-loop
        res = await fetchFn(url, { ...(make ? make() : {}), headers: { ...auth, ...headers } });
      } catch (e) {
        error = e;
      }
      const retry = error || res.status === 429 || res.status >= 500;
      if (!retry) return res;
      if (attempt >= retries) {
        if (error) throw error;
        return res;
      }
      const after = Number(res?.headers.get('retry-after'));
      // eslint-disable-next-line no-await-in-loop
      await sleep(Number.isFinite(after) && after >= 0 && res?.headers.get('retry-after') !== null ? after * 1000 : retryBaseMs * 2 ** attempt);
    }
  };
}

/** every file of the site: [{ path, ext, lastModified }] and the number of folders */
async function walk(request, org, site) {
  const files = [];
  let folders = 0;
  const prefix = `/${org}/${site}`;
  const visit = async (path) => {
    let token = null;
    const entries = [];
    do {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(`${DA}/list/${org}/${site}${path}`, token ? { 'da-continuation-token': token } : {});
      if (res.status === 401 || res.status === 403) {
        const e = new Error(`DA answered ${res.status} for the list of ${path || '/'}: the token is missing, expired or has no access`);
        e.code = 'auth';
        throw e;
      }
      if (!res.ok) throw new Error(`DA answered ${res.status} for the list of ${path || '/'}`);
      // eslint-disable-next-line no-await-in-loop
      entries.push(...await res.json());
      token = res.headers.get('da-continuation-token');
    } while (token);
    for (const entry of entries) {
      const rel = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path;
      if (entry.ext) files.push({ path: rel, ext: entry.ext, lastModified: entry.lastModified ?? null });
      else {
        folders += 1;
        // eslint-disable-next-line no-await-in-loop
        await visit(rel);
      }
    }
  };
  await visit('');
  return { files, folders };
}

/**
 * Export a site into `out`. Resumes: a file already exported with the same lastModified and
 * sha256 is not fetched again (manifest.json, or .export-state.jsonl of an interrupted run).
 */
export async function exportSite({
  org, site, out, fetchFn = fetch, token = null, log = console.log, spacingMs = 100, retries = 4, retryBaseMs = 1000, concurrency = 3,
}) {
  const started = Date.now();
  const request = requester({
    fetchFn, token, spacingMs, retries, retryBaseMs,
  });
  mkdirSync(out, { recursive: true });
  const statePath = join(out, '.export-state.jsonl');
  const known = new Map();
  if (existsSync(join(out, 'manifest.json'))) {
    JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')).files.forEach((f) => known.set(f.path, f));
  }
  if (existsSync(statePath)) {
    readFileSync(statePath, 'utf8').split('\n').filter(Boolean).forEach((l) => { const f = JSON.parse(l); known.set(f.path, f); });
  }
  const { files, folders } = await walk(request, org, site);
  log(`${files.length} files in ${folders} folders`);
  const entries = [];
  const errors = [];
  let skipped = 0;
  let done = 0;
  const one = async (file) => {
    const local = join(out, file.path);
    const before = known.get(file.path);
    if (before && before.lastModified === file.lastModified && existsSync(local) && sha256(readFileSync(local)) === before.sha256) {
      entries.push(before);
      skipped += 1;
      return;
    }
    const res = await request(`${DA}/source/${org}/${site}${file.path}`);
    if (!res.ok) {
      errors.push({ path: file.path, status: res.status });
      return;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, buf);
    const entry = {
      path: file.path, type: typeOf(file.ext), size: buf.length, lastModified: file.lastModified, sha256: sha256(buf),
    };
    entries.push(entry);
    appendFileSync(statePath, `${JSON.stringify(entry)}\n`);
    done += 1;
    if (done % 100 === 0) log(`${done} fetched, ${skipped} unchanged`);
  };
  const queue = [...files];
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (queue.length) {
      const file = queue.shift();
      try {
        // eslint-disable-next-line no-await-in-loop
        await one(file);
      } catch (e) {
        errors.push({ path: file.path, error: e.message });
      }
    }
  });
  await Promise.all(workers);
  entries.sort((a, b) => a.path.localeCompare(b.path));
  const counts = { document: 0, sheet: 0, media: 0 };
  entries.forEach((e) => { counts[e.type] += 1; });
  const bytes = entries.reduce((s, e) => s + e.size, 0);
  const manifest = {
    org, site, exportedAt: new Date(started).toISOString(), folders, counts, bytes, files: entries, errors,
  };
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
  if (!errors.length) rmSync(statePath, { force: true });
  return {
    counts, folders, files: entries.length, bytes, skipped, fetched: done, errors, seconds: Math.round((Date.now() - started) / 100) / 10,
  };
}

/**
 * the target prefix of a restore (order 129): under /drafts/ (never previewed or published by the
 * site, not listed by the query index), plain segments only; a TypeError otherwise
 */
export function restorePrefix(value) {
  const p = String(value ?? '').replace(/\/+$/, '');
  const segments = p.split('/').slice(1);
  if (!p.startsWith('/drafts/') || segments.length < 2
    || segments.some((seg) => !/^[a-z0-9][a-z0-9._-]*$/i.test(seg) || seg === '.' || seg === '..')) {
    throw new TypeError(`the prefix must be a folder under /drafts/ with plain names (found ${JSON.stringify(value)})`);
  }
  return p;
}

/** a file's path under the prefix; a TypeError for a path that would leave it */
export function restoreTarget(prefix, path) {
  const p = String(path ?? '');
  if (!p.startsWith('/') || p.includes('//') || p.split('/').some((seg) => seg === '..' || seg === '.')) {
    throw new TypeError(`not a restorable path, it would end outside ${prefix}: ${JSON.stringify(path)}`);
  }
  const target = `${prefix}${p}`;
  if (!target.startsWith(`${prefix}/`)) throw new TypeError(`outside ${prefix}: ${path}`);
  return target;
}

/** what a restore would upload where; and the exported files that no longer match the manifest */
export function restorePlan(manifest, {
  org = manifest.org, site = manifest.site, read, prefix = null,
}) {
  const uploads = manifest.files.map((f) => ({
    method: 'POST', url: `${DA}/source/${org}/${site}${prefix ? restoreTarget(prefix, f.path) : f.path}`, path: f.path, size: f.size, type: f.type,
  }));
  const mismatches = manifest.files.filter((f) => {
    try {
      return sha256(read(f.path)) !== f.sha256;
    } catch (e) {
      return true;
    }
  }).map((f) => f.path);
  return { uploads, mismatches };
}

const WWW = /^https?:\/\/(www\.)?(deutsche-boerse|eurex)\.com\//i;
const MEDIA_KEY = /image|video|media|poster|thumbnail|icon|logo|audio/i;
const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();

/** www images or media in a DA document's metadata block: [{ key, value }] */
export function metadataWww(html) {
  const s = String(html);
  const at = s.indexOf('<div class="metadata">');
  if (at < 0) return [];
  const hits = [];
  for (const [, keyHtml, valueHtml] of s.slice(at).matchAll(/<div><div>(.*?)<\/div><div>(.*?)<\/div><\/div>/gs)) {
    const key = text(keyHtml);
    if (MEDIA_KEY.test(key)) {
      const urls = [...valueHtml.matchAll(/(?:src|srcset|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1].split(/\s+/)[0])
        .concat([...text(valueHtml).matchAll(/https?:\/\/\S+/g)].map((m) => m[0]));
      [...new Set(urls)].filter((u) => WWW.test(u)).forEach((value) => hits.push({ key, value }));
    }
  }
  return hits;
}

const MIME = {
  html: 'text/html', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', mp4: 'video/mp4',
};
const ORDER = { media: 0, sheet: 1, document: 2 };

/**
 * A real restore into a prefix (order 129): every file of the export's manifest, media first,
 * then sheets, then documents, POSTed to the DA source API as multipart `data` at
 * <prefix><path> (restoreTarget refuses anything that would end outside the prefix), then read
 * back and compared with the manifest's sha256. The export's polite limits (at most
 * `concurrency` at a time, starts `spacingMs` apart, retries after 429 or 5xx). Resumes: a file
 * verified under the same prefix (.restore-state.jsonl) is not written again. Refuses an export
 * whose files no longer match its manifest, before writing anything. DA only: nothing is
 * previewed or published.
 */
export async function restoreSite({
  folder, org, site, prefix: wanted, fetchFn = fetch, token = null, log = console.log, spacingMs = 100, retries = 4, retryBaseMs = 1000, concurrency = 3,
}) {
  const started = Date.now();
  const prefix = restorePrefix(wanted);
  const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8'));
  const read = (p) => readFileSync(join(folder, p));
  const { mismatches } = restorePlan(manifest, { org, site, read });
  if (mismatches.length) {
    throw new Error(`${mismatches.length} ${mismatches.length === 1 ? 'file no longer matches' : 'files no longer match'} the manifest: ${mismatches.slice(0, 10).join(', ')}`);
  }
  let requests = 0;
  const counted = (url, init) => { requests += 1; return fetchFn(url, init); };
  const request = requester({
    fetchFn: counted, token, spacingMs, retries, retryBaseMs,
  });
  const statePath = join(folder, '.restore-state.jsonl');
  const done = new Map();
  if (existsSync(statePath)) {
    readFileSync(statePath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
      .filter((e) => e.prefix === prefix).forEach((e) => done.set(e.path, e.sha256));
  }
  const files = [...manifest.files].sort((a, b) => ORDER[a.type] - ORDER[b.type] || a.path.localeCompare(b.path));
  const targets = files.map((f) => restoreTarget(prefix, f.path));
  let uploaded = 0;
  let verified = 0;
  let skipped = 0;
  const failed = [];
  const one = async (file, target) => {
    if (done.get(file.path) === file.sha256) {
      skipped += 1;
      return;
    }
    const buf = read(file.path);
    const name = file.path.split('/').pop();
    const type = MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream';
    const url = `${DA}/source/${org}/${site}${target}`;
    const res = await request(url, {}, () => {
      const body = new FormData();
      body.append('data', new Blob([buf], { type }), name);
      return { method: 'POST', body };
    });
    if (!res.ok) {
      failed.push({ path: file.path, reason: `upload answered ${res.status}` });
      return;
    }
    uploaded += 1;
    const back = await request(url);
    const got = back.ok ? sha256(Buffer.from(await back.arrayBuffer())) : null;
    if (got !== file.sha256) {
      failed.push({ path: file.path, reason: back.ok ? 'read back with another sha256' : `read back answered ${back.status}` });
      return;
    }
    verified += 1;
    appendFileSync(statePath, `${JSON.stringify({ prefix, path: file.path, sha256: file.sha256 })}\n`);
    if ((verified + skipped) % 50 === 0) log(`${verified} written and verified, ${skipped} already there`);
  };
  // in order (media, sheets, documents): each type finishes before the next starts
  for (const kind of ['media', 'sheet', 'document']) {
    const queue = files.map((f, i) => [f, targets[i]]).filter(([f]) => f.type === kind);
    // eslint-disable-next-line no-await-in-loop
    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, async () => {
      while (queue.length) {
        const [file, target] = queue.shift();
        try {
          // eslint-disable-next-line no-await-in-loop
          await one(file, target);
        } catch (e) {
          failed.push({ path: file.path, reason: e.message });
        }
      }
    }));
  }
  return {
    prefix, counts: manifest.counts, files: files.length, uploaded, verified, skipped, failed, requests, seconds: Math.round((Date.now() - started) / 100) / 10,
  };
}

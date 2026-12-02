// Optional live smoke: only with DIGEST_LIVE=1 (npm run test:live). Two runs against the public
// API of deutsche-boerse.goeslive.today, 6 requests in all: the first fetches, the second
// revalidates. Never part of npm test or CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

test('live: two runs, the second answered 304 from the cache', { skip: process.env.DIGEST_LIVE !== '1' && 'set DIGEST_LIVE=1 to run it' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'digest-live-'));
  try {
    const args = ['digest.mjs', '--out', join(dir, 'out'), '--cache', join(dir, 'cache.json')];
    const cwd = new URL('..', import.meta.url);
    const first = await run('node', args, { cwd });
    assert.match(first.stdout, /3 requests: \d fetched/);
    const second = await run('node', args, { cwd });
    assert.match(second.stdout, /3 requests: [0-3] fetched, [0-3] unchanged \(304\)/);
    assert.match(second.stdout, /304 {2}GET /, 'at least one answer unchanged within minutes');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

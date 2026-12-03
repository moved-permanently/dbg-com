/* order 164: the Worker's catch-alls log what Workers Logs needs to explain an "Internal error": the request path (no query), the exception's name, message and stack; never cookies, tokens or query values, also when the message or stack names a URL or a token */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { errorLog } from '../tools/workers/dbg-edge/src/error-log.js';

test('errorLog: where, the path without its query, name, message and the stack (at most 12 lines)', () => {
  const e = new TypeError('Cannot read properties of undefined (reading \'rows\')');
  const log = errorLog('worker', new URL('https://deutsche-boerse.goeslive.today/dbg-de/suche?q=Dividende&token=abc'), e);
  assert.equal(log.message, 'worker: internal error');
  assert.equal(log.where, 'worker');
  assert.equal(log.path, '/dbg-de/suche');
  assert.equal(log.error.name, 'TypeError');
  assert.equal(log.error.message, 'Cannot read properties of undefined (reading \'rows\')');
  assert.match(log.error.stack, /^TypeError: Cannot read properties/);
  assert.match(log.error.stack, /error-log\.test\.mjs/, 'the frames, with files and lines');
  assert.ok(log.error.stack.split('\n').length <= 12);
  assert.doesNotMatch(JSON.stringify(log), /Dividende|token=abc/);
});

test('errorLog: a URL in the message or stack keeps its path, loses its query; bearer tokens and token-like parameters are redacted', () => {
  const e = new Error('fetch https://admin.hlx.page/preview/x?sig=SECRET1 failed: Authorization: Bearer SECRET2; token=SECRET3 cookie=dbg_gate=SECRET4');
  e.stack = `${e.message}\n    at f (https://x.example/a.js?key=SECRET5:1:2)`;
  const log = errorLog('api', new URL('https://deutsche-boerse.goeslive.today/api/news'), e);
  const text = JSON.stringify(log);
  ['SECRET1', 'SECRET2', 'SECRET3', 'SECRET4', 'SECRET5'].forEach((s) => assert.doesNotMatch(text, new RegExp(s), s));
  assert.match(log.error.message, /https:\/\/admin\.hlx\.page\/preview\/x\?…/);
  assert.match(log.error.message, /Bearer …/);
});

test('errorLog: something thrown that is no Error still logs its kind and text; long text is cut', () => {
  assert.deepEqual(errorLog('worker', new URL('https://x.example/p'), 'plain string').error, { name: 'string', message: 'plain string', stack: null });
  assert.equal(errorLog('worker', new URL('https://x.example/p'), null).error.name, 'null');
  assert.ok(errorLog('worker', new URL('https://x.example/p'), new Error('x'.repeat(5000))).error.message.length <= 500);
});

test('wrangler.toml: Workers Logs on for dbg-edge, every invocation kept (head_sampling_rate 1)', () => {
  const toml = readFileSync(new URL('../tools/workers/dbg-edge/wrangler.toml', import.meta.url), 'utf8');
  const block = /\n\[observability\]\n([\s\S]*?)(\n\[|$)/.exec(toml)?.[1] || '';
  assert.match(block, /^enabled = true$/m);
  assert.match(block, /^head_sampling_rate = 1$/m);
});

test('the catch-alls log through errorLog (pages: worker, /api: api)', () => {
  const index = readFileSync(new URL('../tools/workers/dbg-edge/src/index.js', import.meta.url), 'utf8');
  const api = readFileSync(new URL('../tools/workers/dbg-edge/src/api/index.js', import.meta.url), 'utf8');
  assert.match(index, /console\.error\(errorLog\('worker', url, e\)\)/);
  assert.match(api, /console\.error\(errorLog\('api', url, e\)\)/);
});

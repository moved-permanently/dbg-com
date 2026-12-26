/* the import monitor shows what an import team works with: the plans, the file drop, the editorial
   override and the recent imports; no boxes to paste demo feed items into. */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

test('import-center: plans, file drop, editorial override, recent imports, and no box to paste a feed item', async () => {
  const { window, document } = parseHTML('<main><div class="import-center"><div><div><p>About</p></div></div></div></main>');
  Object.assign(globalThis, { window, document });
  const { default: decorate } = await import('../blocks/import-center/import-center.js');
  const block = document.querySelector('.import-center');
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    return json({ items: [], released: [] });
  };
  await decorate(block, { fetchFn, hostname: 'deutsche-boerse.goeslive.today' });
  assert.deepEqual([...block.querySelectorAll('h2')].map((h) => h.textContent), [
    'Import plans', 'File drop', 'Editorial override: take a page out of the feed', 'Recent imports',
  ]);
  assert.equal(block.querySelectorAll('textarea').length, 0);
  assert.ok(!urls.some((u) => u.startsWith('/api/import/sample/')), 'no demo item is loaded');
  assert.match(block.querySelector('.ic-about').textContent, /About/);
});

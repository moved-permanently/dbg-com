/* order 124: the IR list items carry www's topic chip and teaser text */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { parseNews } from '../tools/workers/dbg-edge/src/api/news.js';
import { execute } from '../tools/workers/dbg-edge/src/api/graphql.js';
import { resolvers } from '../tools/workers/dbg-edge/src/api/graphql-schema.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('parseNews: an IR item has topic (the categories line, else its first tag) and teaser (plain text, trimmed)', () => {
  const vr = parseNews('dbg-voting-rights', fixture('dbg-voting-rights-en.html'));
  assert.equal(vr.length, 10);
  assert.equal(vr[0].topic, 'Regulatory announcement', 'voting rights: <div class="categories">');
  assert.match(vr[0].teaser, /^Deutsche Börse AG Deutsche Börse AG: Veröffentlichung gemäß § 40 Abs\. 1 WpHG/);
  vr.forEach((i) => {
    assert.equal(i.teaser, i.teaser.trim());
    assert.ok(!/\s{2}|<|&[a-z]+;/.test(i.teaser), `plain text: ${i.teaser}`);
  });
  const adhoc = parseNews('dbg-ad-hoc', fixture('dbg-ad-hoc-de.html'));
  assert.deepEqual([adhoc[0].topic, adhoc[0].teaser], ['Ad-hoc-Meldung', 'Deutsche Börse AG'], 'ad-hoc: the tag chip');
  assert.equal(parseNews('dbg-regulatory', fixture('dbg-regulatory-en.html'))[0].topic, 'Regulatory announcement');
  assert.deepEqual(adhoc[0].tags, ['Ad-hoc-Meldung'], 'tags as before');
});

test('parseNews: no topic or teaser on www is null; the press items keep their shape', () => {
  const html = '<div class="search-result-hit"><p class="search-hit-teaser-date">Nov 30, 2026</p><a class="search-hit-download-title" href="/dbg-en/ir/x">X</a></div>';
  const [item] = parseNews('dbg-ad-hoc', html);
  assert.deepEqual([item.topic, item.teaser], [null, null]);
  const press = parseNews('dbg-press', fixture('dbg-press-en.html'));
  assert.ok(press.every((i) => !('topic' in i) && !('teaser' in i)), 'only the IR sources (order 124)');
});

const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';

test('GET /api/news: the IR items have topic and teaser, also cut to a widget\'s limit', async () => {
  globalThis.fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.includes('query-index.json')) return Response.json({ data: [] });
    if (url.includes('ad-hoc-meldungen')) return new Response(fixture('dbg-ad-hoc-de.html'));
    return new Response('', { status: 404 });
  };
  const body = await (await worker.fetch(new Request('https://deutsche-boerse.goeslive.today/api/news?source=dbg-ad-hoc&lang=de&limit=3'), { ORIGINS }, { waitUntil: () => {} })).json();
  assert.equal(body.items.length, 3);
  assert.deepEqual(Object.keys(body.items[0]).sort(), ['date', 'link', 'showcaseUrl', 'source', 'tags', 'teaser', 'title', 'topic', 'url']);
  assert.equal(body.items[0].topic, 'Ad-hoc-Meldung');
});

test('GraphQL NewsItem.topic and teaser; the OpenAPI NewsItem names them', async () => {
  const call = async () => ({
    status: 200,
    body: {
      items: [{
        source: 'dbg-voting-rights', title: 'T', url: 'https://www.deutsche-boerse.com/x', tags: [], topic: 'Regulatory announcement', teaser: 'Deutsche Börse AG: …',
      }],
      total: 1,
      more: false,
    },
    meta: {},
  });
  const r = await execute({ query: '{ news(source: DBG_VOTING_RIGHTS) { items { topic teaser } } }' }, { resolvers, call });
  assert.deepEqual(r.data.news.items, [{ topic: 'Regulatory announcement', teaser: 'Deutsche Börse AG: …' }]);
  const item = OPENAPI.components.schemas.NewsItem.properties;
  assert.ok(item.topic && item.teaser);
});

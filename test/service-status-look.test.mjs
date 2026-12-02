/* order 147: the service-status block as www's widget looks (measured on www.deutsche-boerse.com at 1280): underlined tabs with an RSS link each, blue bold headings, grey accordion bars with plus and minus, striped tables, www's status colours */
/* global globalThis */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../tools/workers/dbg-edge/src/index.js';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/service-status/${name}.html`, import.meta.url), 'utf8');
const ORIGINS = 'deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live';
const css = readFileSync(new URL('../blocks/service-status/service-status.css', import.meta.url), 'utf8');
const rule = (selector) => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

test('each tab names www\'s own RSS feed of it (www links one beside each tab)', async () => {
  globalThis.fetch = async (req) => {
    const id = /\/(\d+)!market-status-news$/.exec(new URL(typeof req === 'string' ? req : req.url).pathname)?.[1];
    const name = {
      3788: 'en-reports', 3802: 'en-systems', 3345338: 'en-interfaces', 3820: 'de-reports', 3814: 'de-systems', 3345340: 'de-interfaces',
    }[id];
    return name ? new Response(fixture(name)) : new Response('', { status: 404 });
  };
  const get = async (lang) => (await (await worker.fetch(new Request(`https://deutsche-boerse.goeslive.today/api/service-status?lang=${lang}`), { ORIGINS }, { waitUntil: () => {} })).json());
  assert.deepEqual((await get('en')).tabs.map((t) => t.rss), [3788, 3802, 3345338].map((id) => `https://www.deutsche-boerse.com/dbg-en/markets-services/ps-technology/service-status/${id}!rssFeed`));
  assert.deepEqual((await get('de')).tabs.map((t) => t.rss), [3820, 3814, 3345340].map((id) => `https://www.deutsche-boerse.com/dbg-de/maerkte-services/ps-technologie/service-status/${id}!rssFeed`));
  assert.ok(OPENAPI.components.schemas.ServiceStatusTab.properties.rss);
});

test('the look of www\'s widget: status colours, underlined tabs, blue bold headings, grey bars, striped rows, 17 px text', () => {
  assert.match(rule('.service-status .service-status-square.available'), /background: #1fa24a/);
  assert.match(rule('.service-status .service-status-square.pending'), /background: #cf2333/);
  assert.match(rule('.service-status .service-status-square.stand-by'), /background: #696969/);
  const tab = rule('.service-status .service-status-tab');
  assert.match(tab, /padding: 8px 40px/);
  assert.match(tab, /border: 0/);
  assert.match(tab, /border-bottom: 3px solid transparent/);
  assert.match(rule('.service-status .service-status-tab[aria-selected="true"]'), /border-bottom-color: var\(--primary-color\)/);
  assert.doesNotMatch(rule('.service-status .service-status-tabs'), /border-bottom/, 'no line under the tabs, as on www');
  const h3 = rule('.service-status h3');
  assert.match(h3, /font-size: 24px/);
  assert.match(h3, /color: var\(--primary-color\)/);
  assert.match(h3, /font-family: var\(--ff-bold\)/);
  const bar = rule('.service-status .service-status-group > summary');
  assert.match(bar, /background: #f5f5f5/);
  assert.match(bar, /padding: 16px 64px 16px 24px/);
  assert.match(rule('.service-status .service-status-group'), /margin: 3px 0/);
  assert.match(rule('.service-status .service-status-group[open] > summary'), /color: var\(--primary-color\)/);
  assert.match(rule('.service-status tbody tr:nth-child(odd)'), /background: #f5f5f5/);
  assert.match(rule('.service-status table'), /font-size: 17px/);
  assert.doesNotMatch(rule('.service-status th'), /background/, 'no header background on www');
});

test('the block draws the RSS link of a tab beside it, named for screen readers', () => {
  const js = readFileSync(new URL('../blocks/service-status/service-status.js', import.meta.url), 'utf8');
  assert.match(js, /service-status-rss/);
  assert.match(js, /aria-label/);
  assert.match(js, /RSS/);
});

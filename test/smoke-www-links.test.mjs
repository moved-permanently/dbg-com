import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showcasePath, wwwLinks } from '../tools/smoke/checks.mjs';

const GROUP = ['/dbg-de/ueber-uns', '/dbg-en/about-us/deutsche-boerse-group', '/dbg-de/investor-relations/finanzberichte'];
const EUREX = ['/ex-en/markets/idx/dax', '/ex-en/trade'];

test('showcasePath: the path the showcase would have for a www path', () => {
  assert.equal(showcasePath('/dbg-de/ueber-uns/'), '/dbg-de/ueber-uns');
  assert.equal(showcasePath('/dbg-de/ueber-uns.html'), '/dbg-de/ueber-uns');
  assert.equal(showcasePath('/dbg-de/Investor-Relations/Finanzberichte'), '/dbg-de/investor-relations/finanzberichte');
  assert.equal(showcasePath('/dbg-de/%C3%9Cber_uns'), '/dbg-de/uber-uns', 'decoded, diacritics dropped, other signs a dash');
});

test('wwwLinks: links to www pages the showcase has, and to www pages it does not have yet', () => {
  const html = `<ul>
    <li><a href="https://www.deutsche-boerse.com/dbg-de/ueber-uns">Über uns</a></li>
    <li><a href="https://www.deutsche-boerse.com/dbg-en/about-us/deutsche-boerse-group/">Group</a></li>
    <li><a href="https://www.eurex.com/ex-en/markets/idx/dax?tab=1#top">DAX</a></li>
    <li><a href="https://www.deutsche-boerse.com/dbg-de/karriere">Karriere</a></li>
    <li><a href="https://www.eurex.com/ex-en/support">Support</a></li>
  </ul>`;
  assert.deepEqual(wwwLinks(html, GROUP, EUREX), {
    onShowcase: ['/dbg-de/ueber-uns', '/dbg-en/about-us/deutsche-boerse-group', '/ex-en/markets/idx/dax'],
    missing: ['/dbg-de/karriere', '/ex-en/support'],
  });
});

test('wwwLinks: each brand is matched against its own index', () => {
  const html = '<a href="https://www.eurex.com/ex-en/trade">x</a><a href="https://www.deutsche-boerse.com/ex-en/trade">y</a>';
  assert.deepEqual(wwwLinks(html, GROUP, EUREX), { onShowcase: ['/ex-en/trade'], missing: [] },
    'www.deutsche-boerse.com/ex-en/… is not a group page path and is ignored');
});

test('wwwLinks: other hosts, other languages, relative links and files are ignored; each page counts once', () => {
  const html = `<a href="/dbg-de/ueber-uns">local</a>
    <a href="https://deutsche-boerse.goeslive.today/dbg-de/karriere">showcase</a>
    <a href="https://www.eurex.com/ex-de/maerkte">German Eurex</a>
    <a href="https://www.deutsche-boerse.com/resource/blob/1/report.pdf">pdf</a>
    <a href="https://www.linkedin.com/company/deutsche-borse">LinkedIn</a>
    <a href="https://www.deutsche-boerse.com/dbg-de/karriere">1</a>
    <a href="https://www.deutsche-boerse.com/dbg-de/karriere/">2</a>
    <a href="https://www.deutsche-boerse.com/dbg-de/ueber-uns">3</a>
    <a href="https://www.deutsche-boerse.com/dbg-de/ueber-uns">4</a>`;
  assert.deepEqual(wwwLinks(html, new Set(GROUP), EUREX), { onShowcase: ['/dbg-de/ueber-uns'], missing: ['/dbg-de/karriere'] });
  assert.deepEqual(wwwLinks('', GROUP, EUREX), { onShowcase: [], missing: [] });
  assert.deepEqual(wwwLinks(undefined, [], []), { onShowcase: [], missing: [] });
});

test('wwwLinks: &amp; in the href and the brand roots', () => {
  const html = '<a href="https://www.deutsche-boerse.com/dbg-de?a=1&amp;b=2">de</a><a href="https://www.eurex.com/ex-en/">en</a>';
  assert.deepEqual(wwwLinks(html, ['/dbg-de'], ['/ex-en']), { onShowcase: ['/dbg-de', '/ex-en'], missing: [] });
});

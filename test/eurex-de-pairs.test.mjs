/* order 141: the German Eurex pair list (tools/eurex-de): our /ex-de paths by the importer's own rule, the German twin from www's hreflang or language switch, German-only pages of www's German main navigation */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  eurexSitePath, germanVersion, mainNavLinks, germanOnlyNav, pairEntry, stopStatus,
} from '../tools/eurex-de/pairs-core.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/eurex-de/${name}`, import.meta.url), 'utf8');
const W = 'https://www.eurex.com';

test('eurexSitePath: the importer\'s rule (trailing slash and .html off, its alias, sanitizePath), for /ex-en and /ex-de alike', () => {
  assert.equal(eurexSitePath(`${W}/ex-en/`), '/ex-en');
  assert.equal(eurexSitePath(`${W}/ex-en/markets/idx/dax/DAX-Futures-139902`), '/ex-en/markets/idx/dax/dax-futures-139902');
  assert.equal(eurexSitePath(`${W}/ex-en/search/2432!search`), '/ex-en/find/search', 'the importer\'s alias');
  assert.equal(eurexSitePath(`${W}/ex-de/maerkte/int/Financing-of-Futures-CTDs`), '/ex-de/maerkte/int/financing-of-futures-ctds');
  assert.equal(eurexSitePath(`${W}/ex-de/handel/Teilnehmer_Listen.html`), '/ex-de/handel/teilnehmer-listen', 'the same slug as for English: other characters to dashes');
  assert.equal(eurexSitePath(`${W}/ex-de`), '/ex-de');
  assert.equal(eurexSitePath('/ex-de/support/'), '/ex-de/support', 'a path on its own');
  assert.equal(eurexSitePath('not a url at all'), null);
});

test('germanVersion: www\'s hreflang="de", else the "Deutsch" link of the language switch; never the Chinese or Korean ones', () => {
  const html = fixture('www-ex-en-markets.html');
  assert.deepEqual(germanVersion(html, `${W}/ex-en/markets`), { url: `${W}/ex-de/maerkte`, via: 'hreflang' });
  const switchOnly = html.replace(/<link rel="alternate" hreflang="de"[^>]*>/, '');
  assert.deepEqual(germanVersion(switchOnly, `${W}/ex-en/markets`), { url: `${W}/ex-de/maerkte`, via: 'switch' });
  assert.equal(germanVersion(switchOnly.replace(/<a class="language-link" href="https:\/\/www\.eurex\.com\/ex-de\/maerkte">\s*Deutsch<\/a>/, ''), `${W}/ex-en/markets`), null, 'no German link: no German version');
  assert.equal(germanVersion('<html><head></head><body><a class="language-link" href="/ex-en/find/kr/products">한국어</a></body></html>', `${W}/ex-en/x`), null);
  assert.deepEqual(germanVersion('<a class="language-link" href="/ex-de/handel"> Deutsch</a>', `${W}/ex-en/trade`), { url: `${W}/ex-de/handel`, via: 'switch' }, 'a relative link, absolute');
  assert.equal(germanVersion('<link rel="alternate" hreflang="de" href="https://evil.example/ex-de/x">', `${W}/ex-en/x`), null, 'only www.eurex.com');
});

test('germanVersion: a German link to www\'s German home from an English page that is not the home is www\'s fallback, not a twin', () => {
  assert.equal(germanVersion(`<link rel="alternate" hreflang="de" href="${W}/ex-de">`, `${W}/ex-en/find/circulars/circular-123`), null);
  assert.equal(germanVersion(`<a class="language-link" href="/ex-de/"> Deutsch</a>`, `${W}/ex-en/x`), null);
  assert.deepEqual(germanVersion(`<link rel="alternate" hreflang="de" href="${W}/ex-de">`, `${W}/ex-en/`), { url: `${W}/ex-de`, via: 'hreflang' }, 'the home pairs with the home');
});

test('mainNavLinks: the German pages of www\'s desktop main navigation, absolute, once each, in order', () => {
  const links = mainNavLinks(fixture('www-ex-de-home-nav.html'));
  assert.ok(links.length >= 100, `${links.length}`);
  assert.equal(links[0], `${W}/ex-de/support`, 'not the logo\'s link to the home');
  assert.ok(links.includes(`${W}/ex-de/maerkte/idx/dax`));
  assert.ok(links.every((u) => u.startsWith(`${W}/ex-de/`)), 'English links in the German navigation (Clear) left out');
  assert.equal(new Set(links).size, links.length);
});

test('germanOnlyNav: navigation pages that are no English page\'s twin with us (paths compared case-insensitively, trailing slash ignored)', () => {
  const pairs = [{ wwwDe: `${W}/ex-de/maerkte/idx/DAX` }, { wwwDe: null }, { wwwDe: `${W}/ex-de/handel/` }];
  assert.deepEqual(germanOnlyNav([`${W}/ex-de/maerkte/idx/dax`, `${W}/ex-de/handel`, `${W}/ex-de/daten`], pairs), [
    { wwwDe: `${W}/ex-de/daten`, exDe: '/ex-de/daten' },
  ]);
});

test('pairEntry: one line of pairs.json', () => {
  assert.deepEqual(pairEntry('/ex-en/markets', `${W}/ex-en/markets`, { url: `${W}/ex-de/maerkte`, via: 'hreflang' }), {
    exEn: '/ex-en/markets', wwwEn: `${W}/ex-en/markets`, wwwDe: `${W}/ex-de/maerkte`, exDe: '/ex-de/maerkte', via: 'hreflang',
  });
  assert.deepEqual(pairEntry('/ex-en/demo/shared-content', null, null), {
    exEn: '/ex-en/demo/shared-content', wwwEn: null, wwwDe: null, exDe: null, via: null,
  });
});

test('stopStatus: the run stops on the first 403 or 429', () => {
  assert.equal(stopStatus(403), true);
  assert.equal(stopStatus(429), true);
  [200, 301, 404, 500].forEach((s) => assert.equal(stopStatus(s), false, String(s)));
});

test('pairs.json: one entry per live /ex-en page, our paths by the rule, the counts consistent', () => {
  const file = new URL('../tools/eurex-de/pairs.json', import.meta.url);
  assert.ok(existsSync(file), 'node tools/eurex-de/pairs.mjs writes it');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(data.pages.length, data.counts.pages);
  assert.equal(data.counts.pages, 168);
  assert.equal(data.pages.filter((p) => p.wwwDe).length, data.counts.withGerman);
  assert.equal(data.pages.filter((p) => p.wwwEn && !p.wwwDe).length, data.counts.withoutGerman);
  data.pages.forEach((p) => {
    assert.match(p.exEn, /^\/ex-en(\/|$)/);
    if (p.wwwEn) assert.equal(eurexSitePath(p.wwwEn), p.exEn, p.exEn);
    if (p.wwwDe) assert.equal(eurexSitePath(p.wwwDe), p.exDe, p.exDe);
    else assert.equal(p.exDe, null);
  });
  assert.equal(data.germanOnlyNav.length, data.counts.germanOnlyNav);
  // a non-ASCII www path would be percent-encoded before the slug rule: none may slip through unnoticed
  assert.deepEqual(data.nonAscii, data.pages.flatMap((p) => [p.wwwEn, p.wwwDe]).concat(data.germanOnlyNav.map((g) => g.wwwDe)).filter((u) => u && /%[0-9a-f]{2}|[^\x00-\x7f]/i.test(u)));
  assert.ok(data.germanOnlyNav.every((g) => g.exDe === eurexSitePath(g.wwwDe)));
});

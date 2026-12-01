import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseArgs, checkSite, checkHost, checkTheme, fillDocument, mediaPaths, fillMetadata, siteConfig,
  originsDiff, callList,
} from '../tools/new-site/lib.mjs';

const ORIGINS = 'ORIGINS = "deutsche-boerse.goeslive.today=main--dbg-com--moved-permanently.aem.live,eurex.goeslive.today=main--dbg-eurex--moved-permanently.aem.live"';
const MEDIA = 'https://content.da.live/moved-permanently/dbg-com/media/landing/2409804-charts-pen.jpg';

test('parseArgs: site, title, language, optional theme and host; dry run only', () => {
  assert.deepEqual(parseArgs(['dbg-s-demo', '--title', 'Deutsche Börse Venture Network', '--lang', 'de']), {
    site: 'dbg-s-demo', title: 'Deutsche Börse Venture Network', lang: 'de', theme: '', host: '',
  });
  assert.deepEqual(parseArgs(['x-site', '--lang', 'en', '--title', 'X', '--brand-theme', 'eurex', '--host', 'x.goeslive.today']), {
    site: 'x-site', title: 'X', lang: 'en', theme: 'eurex', host: 'x.goeslive.today',
  });
  assert.throws(() => parseArgs(['x-site', '--title', 'X']), /--lang de\|en/);
  assert.throws(() => parseArgs(['x-site', '--lang', 'fr', '--title', 'X']), /--lang de\|en/);
  assert.throws(() => parseArgs(['--lang', 'de', '--title', 'X']), /site/);
  assert.throws(() => parseArgs(['x-site', '--lang', 'de']), /--title/);
  assert.throws(() => parseArgs(['x-site', '--lang', 'de', '--title', 'X', '--apply']), /unknown option --apply/);
});

test('checkSite: a new, valid site name; never the showcase sites, lh-*, or a name DA already has', () => {
  const existing = ['bmw', 'dbg-com', 'dbg-eurex', 'lh-cargo', 'lmh'];
  assert.deepEqual(checkSite('dbg-s-demo', existing), []);
  assert.match(checkSite('dbg-com', existing).join(), /reserved/);
  assert.match(checkSite('dbg-eurex', []).join(), /reserved/);
  assert.match(checkSite('lh-new', []).join(), /lh-/);
  assert.match(checkSite('bmw', existing).join(), /already exists/);
  assert.match(checkSite('BMW', existing).join(), /lowercase/);
  ['Dbg', 'a--b', '-ab', 'ab-', 'a_b', ''].forEach((s) => assert.notDeepEqual(checkSite(s, []), [], s));
  // main--<site>--moved-permanently is one host label: 63 characters at most
  assert.deepEqual(checkSite('a'.repeat(38), []), []);
  assert.match(checkSite('a'.repeat(39), []).join(), /38/);
});

test('checkHost / checkTheme: a valid new host; a theme the code has', () => {
  assert.deepEqual(checkHost('venture.goeslive.today', ORIGINS), []);
  assert.match(checkHost('eurex.goeslive.today', ORIGINS).join(), /already/);
  assert.match(checkHost('https://x.example', ORIGINS).join(), /host name/);
  assert.deepEqual(checkTheme('eurex', ['eurex']), []);
  assert.match(checkTheme('green', ['eurex']).join(), /styles\/green\.css/);
  assert.deepEqual(checkTheme('', ['eurex']), []);
});

test('fillDocument: brand, year and title filled in, media of the new site, the rest left for the author', () => {
  const nav = '<div><p><a href="/">[Brand name – links to the home page]</a></p></div><div><ul><li><a href="/">EN</a></li></ul></div><div><ul><li>Search<ul><li><a href="/search?q=">[Search the website]</a></li></ul></li><li>Menu</li></ul></div>';
  assert.equal(
    fillDocument(nav, {
      title: 'A & B', lang: 'de', site: 'dbg-s-demo', year: 2027,
    }),
    '<div><p><a href="/">A &amp; B</a></p></div><div><ul><li><a href="/">DE</a></li></ul></div><div><ul><li>Suchen<ul><li><a href="/search?q=">[Search the website]</a></li></ul></li><li>Menü</li></ul></div>',
  );
  assert.equal(fillDocument(nav, {
    title: 'X', lang: 'en', site: 's', year: 2027,
  }), nav.replace('[Brand name – links to the home page]', 'X'));
  const footer = '<li><a href="/legal/copyright">© [Year] [Brand]</a></li><p><a href="#top">Back to top</a></p>';
  assert.equal(fillDocument(footer, {
    title: 'V', lang: 'de', site: 's', year: 2027,
  }), '<li><a href="/legal/copyright">© 2027 V</a></li><p><a href="#top">Nach oben</a></p>');
  const home = `<img src="${MEDIA}"><p><strong><a href="/landing">LEARN MORE</a></strong></p><div><div>Title</div><div>[Home page title, 60 characters at most]</div></div><li><a href="/">[Brand name]</a></li>`;
  assert.equal(
    fillDocument(home, {
      title: 'V', lang: 'de', site: 'dbg-s-demo', year: 2027,
    }),
    '<img src="https://content.da.live/moved-permanently/dbg-s-demo/media/landing/2409804-charts-pen.jpg"><p><strong><a href="/landing">MEHR ERFAHREN</a></strong></p><div><div>Title</div><div>V</div></div><li><a href="/">V</a></li>',
  );
});

test('fillDocument: the template\'s own Lang row is dropped, the new site\'s metadata.json sets the language', () => {
  // the template documents say Lang | en so their own preview in dbg-com is English (order 93)
  const meta = '<div class="metadata"><div><div>Title</div><div>[Article title]</div></div><div><div>Lang</div><div>en</div></div><div><div>Template</div><div>static</div></div></div>';
  const want = '<div class="metadata"><div><div>Title</div><div>[Article title]</div></div><div><div>Template</div><div>static</div></div></div>';
  ['de', 'en'].forEach((lang) => assert.equal(fillDocument(meta, {
    title: 'V', lang, site: 's', year: 2027,
  }), want, lang));
  assert.equal(fillDocument('<div><div>lang</div><div> EN </div></div><p>x</p>', {
    title: 'V', lang: 'de', site: 's', year: 2027,
  }), '<p>x</p>');
});

test('mediaPaths: the template media a document uses, once each', () => {
  assert.deepEqual(mediaPaths(`<img src="${MEDIA}"><img src="${MEDIA}"><img src="https://content.da.live/moved-permanently/dbg-com/media/a/b.png?x=1">`), ['/media/landing/2409804-charts-pen.jpg', '/media/a/b.png']);
  assert.deepEqual(mediaPaths('<p>none</p>'), []);
});

test('fillMetadata: the site sheet with language and theme; still dark (noindex)', () => {
  const sheet = {
    total: 1, limit: 1, offset: 0, data: [{ URL: '/**', robots: 'noindex, nofollow', lang: 'en' }], ':type': 'sheet',
  };
  assert.deepEqual(fillMetadata(sheet, { lang: 'de', theme: '' }).data, [{ URL: '/**', robots: 'noindex, nofollow', lang: 'de' }]);
  assert.deepEqual(fillMetadata(sheet, { lang: 'en', theme: 'eurex' }).data, [{
    URL: '/**', robots: 'noindex, nofollow', lang: 'en', theme: 'eurex',
  }]);
  assert.equal(sheet.data[0].lang, 'en');
});

test('siteConfig: a repoless site on the dbg-com code with its own DA content; dark; no secrets', () => {
  const config = siteConfig({ site: 'dbg-s-demo', host: '' });
  assert.deepEqual(config, {
    code: { owner: 'moved-permanently', repo: 'dbg-com', source: { type: 'github', url: 'https://github.com/moved-permanently/dbg-com' } },
    content: { source: { type: 'markup', url: 'https://content.da.live/moved-permanently/dbg-s-demo' } },
    robots: { txt: 'User-agent: *\nDisallow: /\n' },
  });
  assert.deepEqual(siteConfig({ site: 's', host: 'v.goeslive.today' }).cdn, { prod: { host: 'v.goeslive.today' } });
  assert.doesNotMatch(JSON.stringify(config), /apiKeys|access|token|secret/i);
});

test('originsDiff: the one ORIGINS line with the new host appended, as a diff', () => {
  const toml = `name = "dbg-edge"\n\n[vars]\n${ORIGINS}\nOTHER = "x"\n`;
  assert.equal(originsDiff(toml, { host: 'venture.goeslive.today', site: 'dbg-s-demo' }), [
    '--- a/tools/workers/dbg-edge/wrangler.toml',
    '+++ b/tools/workers/dbg-edge/wrangler.toml',
    '@@ -4 +4 @@',
    `-${ORIGINS}`,
    `+${ORIGINS.slice(0, -1)},venture.goeslive.today=main--dbg-s-demo--moved-permanently.aem.live"`,
    '',
  ].join('\n'));
  assert.throws(() => originsDiff('name = "x"\n', { host: 'v.x', site: 's' }), /ORIGINS/);
});

test('callList: config, query index, media copies, documents, preview, publish: numbered, method and path', () => {
  const calls = callList({
    site: 'dbg-s-demo', documents: ['/index', '/nav'], media: ['/media/landing/a.jpg'],
  });
  assert.deepEqual(calls.map((c) => `${c.n}. ${c.method} ${c.url}`), [
    '1. PUT https://admin.hlx.page/config/moved-permanently/sites/dbg-s-demo.json',
    '2. PUT https://admin.hlx.page/config/moved-permanently/sites/dbg-s-demo/content/query.yaml',
    '3. POST https://admin.da.live/copy/moved-permanently/dbg-com/media/landing/a.jpg',
    '4. POST https://admin.da.live/source/moved-permanently/dbg-s-demo/index.html',
    '5. POST https://admin.da.live/source/moved-permanently/dbg-s-demo/nav.html',
    '6. POST https://admin.da.live/source/moved-permanently/dbg-s-demo/metadata.json',
    '7. POST https://admin.hlx.page/preview/moved-permanently/dbg-s-demo/main/metadata.json',
    '8. POST https://admin.hlx.page/preview/moved-permanently/dbg-s-demo/main/',
    '9. POST https://admin.hlx.page/preview/moved-permanently/dbg-s-demo/main/nav',
    '10. POST https://admin.hlx.page/live/moved-permanently/dbg-s-demo/main/metadata.json',
    '11. POST https://admin.hlx.page/live/moved-permanently/dbg-s-demo/main/',
    '12. POST https://admin.hlx.page/live/moved-permanently/dbg-s-demo/main/nav',
  ]);
  assert.equal(calls[2].body, 'form: destination=/moved-permanently/dbg-s-demo/media/landing/a.jpg');
  assert.equal(calls[3].body, 'form: data=content/index.html (text/html)');
  assert.equal(calls[0].body, 'site-config.json');
  assert.ok(calls.every((c) => c.what));
});

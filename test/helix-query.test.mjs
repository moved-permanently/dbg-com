import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/*
 * Reads helix-query.yaml (one index for both sites) and evaluates its path-based expressions
 * the way the AEM indexer does (@adobe/helix-shared-indexer): match() keeps the last non-empty
 * group of each match, replace() maps every value, value: joins the result.
 */
const yaml = readFileSync(new URL('../helix-query.yaml', import.meta.url), 'utf8');

const property = (name) => {
  const m = yaml.match(new RegExp(`^ {6}${name}:\\n {8}select: (.*)\\n {8}value: '(.*)'$`, 'm'));
  assert.ok(m, `property ${name} in helix-query.yaml`);
  return { select: m[1], value: m[2] };
};

const list = (key) => {
  const m = yaml.match(new RegExp(`^ {4}${key}:\\n((?: {6}- .*\\n)+)`, 'm'));
  return m ? [...m[1].matchAll(/- '([^']+)'/g)].map((x) => x[1]) : [];
};

const helpers = {
  match: (values, re) => [values].flat().flatMap((s) => {
    const out = [];
    const regex = new RegExp(re, 'g');
    let m;
    let previous = -1;
    // eslint-disable-next-line no-cond-assign
    while ((m = regex.exec(s)) !== null && m.index !== previous) {
      const hit = m.findLast((v) => !!v);
      if (hit) out.push(hit);
      previous = m.index;
    }
    return out;
  }),
  replace: (values, from, to) => [values].flat().map((s) => String(s).replace(from, to)),
};

/** evaluates call expressions of identifiers and "string" literals (enough for path rules) */
function evaluate(expr, vars) {
  let pos = 0;
  const skip = () => { while (expr[pos] === ' ') pos += 1; };
  const node = () => {
    skip();
    if (expr[pos] === '"') {
      const end = expr.indexOf('"', pos + 1);
      const s = expr.slice(pos + 1, end);
      pos = end + 1;
      return s;
    }
    const name = expr.slice(pos).match(/^\w+/)[0];
    pos += name.length;
    skip();
    if (expr[pos] !== '(') return vars[name];
    pos += 1;
    const args = [];
    while (expr[pos] !== ')') {
      args.push(node());
      skip();
      if (expr[pos] === ',') pos += 1;
    }
    pos += 1;
    return helpers[name](...args);
  };
  return [node()].flat().join('');
}

const valueFor = (name, path) => evaluate(property(name).value, { path });

test('type comes from the path: press release, news, circular, else page', () => {
  const cases = {
    '/dbg-de': 'page',
    '/dbg-de/media/news-stories': 'page',
    '/dbg-de/media/news-stories/media-releases': 'page',
    '/dbg-de/investor-relations/hauptversammlung-2026/hv-archiv/hauptversammlung-2008-160210': 'page',
    '/dbg-de/media/news-stories/media-releases/october-2026-figures-at-eurex-5692330': 'press release',
    '/dbg-en/media/news-stories/press-releases/october-2026-figures-at-eurex-5692332': 'press release',
    '/dbg-en/media/news-stories/press-releases': 'page',
    '/dbg-de/media/news-stories/explainers/digitale-emission-3719936': 'news',
    '/dbg-de/media/news-stories/news-stories-insights/insights-podcasts/boersenplatz-der-podcast-5604978': 'news',
    '/ex-en/find/circulars': 'page',
    '/ex-en/find/circulars/circular-5789404': 'circular',
    '/ex-en/find/news-center/news/eurex-launches-xyz-4321987': 'news',
    // order 206: the circulars plan's German copies are circulars too (both of www's names),
    // the list and the subscription page stay pages; English circulars and newsflashes stay so
    '/ex-de/ressourcen/rundschreiben/circular-5678154': 'circular',
    '/ex-de/ressourcen/rundschreiben/rundschreiben-5678156': 'circular',
    '/ex-de/ressourcen/rundschreiben': 'page',
    '/ex-de/ressourcen/rundschreiben-newsflashes-abonnieren': 'page',
    '/ex-en/find/circulars/circular-5678152': 'circular',
    '/ex-en/find/circulars/eurex-readiness-newsflash-updates-2026-5678150': 'circular',
    '/dbg-de/maerkte-services/ps-preipo-listing/ps-statistiken-rundschreiben': 'page',
  };
  Object.entries(cases).forEach(([path, type]) => assert.equal(valueFor('type', path), type, path));
  assert.equal(property('type').select, 'none');
});

test('lang comes from the language folder of the path', () => {
  assert.equal(valueFor('lang', '/dbg-de'), 'de');
  assert.equal(valueFor('lang', '/dbg-de/media/medienkontakte'), 'de');
  assert.equal(valueFor('lang', '/ex-en/find/circulars/circular-5789404'), 'en');
  assert.equal(valueFor('lang', '/dbg-en/about-us/deutsche-boerse-group/25db1'), 'en');
  assert.equal(valueFor('lang', '/dbg-den'), '');
  // order 137: the German Eurex pages index as de from their folder, no index change needed
  assert.equal(valueFor('lang', '/ex-de'), 'de');
  assert.equal(valueFor('lang', '/ex-de/maerkte/idx/dax/dax-futures-141170'), 'de');
  // order 206 (was page since order 137): a German circular copy is a circular
  const copy = '/ex-de/ressourcen/rundschreiben/rundschreiben-5789406';
  assert.equal(valueFor('type', copy), 'circular');
});

test('title, description, image and lastModified come from the head and headers', () => {
  assert.match(property('title').select, /og:title/);
  assert.match(property('description').select, /name="description"/);
  assert.match(property('image').select, /og:image/);
  assert.match(property('lastModified').value, /headers\["last-modified"\]/);
});

test('library, fragments, drafts, migration status, nav and footer stay out', () => {
  const exclude = list('exclude');
  ['/library/**', '/fragments/**', '/drafts/**', '/migration-status/**', '/nav', '/footer', '/**/nav', '/**/footer']
    .forEach((glob) => assert.ok(exclude.includes(glob), glob));
  // experiment and audience variants in any folder of either brand (/dbg-de/demo/ab-test-variante-b,
  // /dbg-en/…-variante-…, /ex-en/…-variante-…)
  assert.ok(exclude.includes('/**/*-variante-*'), 'variants in any folder');
  assert.deepEqual(list('include'), ['/**']);
  assert.match(yaml, /target: \/query-index\.json/);
});

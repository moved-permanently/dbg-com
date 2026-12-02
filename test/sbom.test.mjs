/* order 132: SBOMs (CycloneDX JSON) of the three package folders the showcase ships, their licences, and the audit in CI */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  FOLDERS, productionSource, sourceHash, bomSourceHash, withSource, comparable,
  licenceOf, licenceKind, viaOf, licenceSummary, NOTES, bundleHash, sbomPage, SOURCE_PROPERTY,
} from '../tools/sbom/sbom-core.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const readJson = (p) => JSON.parse(read(p));

/** a small CycloneDX fixture: app -> next -> sharp-libvips (LGPL, optional), app -> react (MIT) */
const comp = (name, version, licenses, scope) => ({
  type: 'library', name: name.split('/').pop(), ...(name.includes('/') ? { group: name.split('/')[0] } : {}), version, 'bom-ref': `app|${name}@${version}`, ...(scope ? { scope } : {}), licenses,
});
const FIXTURE = {
  bomFormat: 'CycloneDX',
  specVersion: '1.6',
  metadata: { tools: { components: [{ name: 'npm', version: '1' }] }, component: { name: 'app', 'bom-ref': 'app' } },
  components: [
    comp('next', '16.0.0', [{ license: { id: 'MIT' } }]),
    comp('react', '19.0.0', [{ license: { id: 'MIT' } }]),
    comp('@img/sharp-libvips-linux-x64', '1.0.0', [{ license: { id: 'LGPL-3.0-or-later' } }], 'optional'),
    comp('@img/sharp-win32-x64', '0.35.0', [{ expression: 'Apache-2.0 AND LGPL-3.0-or-later' }], 'optional'),
    comp('caniuse-lite', '1.0.1', [{ license: { id: 'CC-BY-4.0' } }]),
    comp('mystery', '0.0.1', []),
  ],
  dependencies: [
    { ref: 'app', dependsOn: ['app|next@16.0.0', 'app|react@19.0.0'] },
    { ref: 'app|next@16.0.0', dependsOn: ['app|@img/sharp-libvips-linux-x64@1.0.0', 'app|@img/sharp-win32-x64@0.35.0', 'app|caniuse-lite@1.0.1', 'app|mystery@0.0.1'] },
  ],
};

test('FOLDERS: the three package folders we ship, each with a name (the file name at /api/sbom/{name}.json)', () => {
  assert.deepEqual(FOLDERS.map((f) => [f.name, f.dir]), [['site', '.'], ['dbg-edge', 'tools/workers/dbg-edge'], ['nextjs-headless', 'examples/nextjs-headless']]);
  FOLDERS.forEach((f) => assert.ok(f.description.length > 20, f.name));
});

test('productionSource: what a production SBOM is made of (no devDependencies, no dev lockfile entries)', () => {
  const pkg = {
    name: 'a', version: '1.0.0', license: 'MIT', dependencies: { x: '1' }, devDependencies: { eslint: '8' }, scripts: { t: 'x' },
  };
  const lock = {
    lockfileVersion: 3,
    packages: {
      '': { name: 'a', devDependencies: { eslint: '8' } },
      'node_modules/x': { version: '1.0.0', license: 'MIT' },
      'node_modules/eslint': { version: '8.0.0', dev: true },
    },
  };
  const base = productionSource(pkg, lock);
  assert.equal(productionSource({ ...pkg, devDependencies: { eslint: '9' }, scripts: {} }, {
    ...lock, packages: { ...lock.packages, 'node_modules/eslint': { version: '9.0.0', dev: true } },
  }), base, 'a dev-only change does not touch it');
  assert.notEqual(productionSource({ ...pkg, dependencies: { x: '2' } }, lock), base);
  assert.notEqual(productionSource(pkg, { ...lock, packages: { ...lock.packages, 'node_modules/x': { version: '1.0.1' } } }), base);
  assert.notEqual(productionSource({ ...pkg, version: '1.0.1' }, lock), base, 'the version is in the SBOM');
  assert.match(sourceHash(base), /^[0-9a-f]{64}$/);
});

test('withSource, bomSourceHash, comparable: the hash rides in metadata.properties; the check ignores the npm version that made it', () => {
  const bom = withSource(FIXTURE, 'f'.repeat(64));
  assert.deepEqual(bom.metadata.properties.find((p) => p.name === SOURCE_PROPERTY), { name: SOURCE_PROPERTY, value: 'f'.repeat(64) });
  assert.equal(bomSourceHash(bom), 'f'.repeat(64));
  assert.equal(bomSourceHash(FIXTURE), null);
  assert.equal(FIXTURE.metadata.properties, undefined, 'the input is left as it is');
  const other = { ...bom, metadata: { ...bom.metadata, tools: { components: [{ name: 'npm', version: '2' }] } } };
  assert.deepEqual(comparable(other), comparable(bom));
  assert.notDeepEqual(comparable({ ...bom, components: [] }), comparable(bom));
});

test('licenceOf and licenceKind: SPDX ids and expressions; AND takes the strictest, OR the freest', () => {
  assert.equal(licenceOf(FIXTURE.components[0]), 'MIT');
  assert.equal(licenceOf(FIXTURE.components[3]), 'Apache-2.0 AND LGPL-3.0-or-later');
  assert.equal(licenceOf(FIXTURE.components[5]), '');
  assert.equal(licenceOf({ licenses: [{ license: { name: 'Custom' } }] }), 'Custom');
  assert.equal(licenceOf({ licenses: [{ license: { id: 'MIT' } }, { license: { id: 'ISC' } }] }), 'MIT AND ISC');
  [['MIT', 'permissive'], ['Apache-2.0', 'permissive'], ['ISC', 'permissive'], ['BSD-3-Clause', 'permissive'], ['0BSD', 'permissive'],
    ['LGPL-3.0-or-later', 'weak copyleft'], ['MPL-2.0', 'weak copyleft'], ['GPL-3.0-only', 'copyleft'], ['AGPL-3.0', 'copyleft'],
    ['Apache-2.0 AND LGPL-3.0-or-later', 'weak copyleft'], ['(MIT OR GPL-2.0)', 'permissive'], ['MIT AND GPL-2.0', 'copyleft'],
    ['CC-BY-4.0', 'other'], ['CC-BY-SA-4.0', 'copyleft'], ['', 'unknown'], ['UNKNOWN', 'unknown'], ['SEE LICENSE IN LICENSE.md', 'unknown'], ['Custom', 'unknown'],
  ].forEach(([l, kind]) => assert.equal(licenceKind(l), kind, l));
});

test('viaOf: which direct dependencies bring a component in', () => {
  assert.deepEqual(viaOf(FIXTURE, 'app|@img/sharp-libvips-linux-x64@1.0.0'), ['next']);
  assert.deepEqual(viaOf(FIXTURE, 'app|react@19.0.0'), ['react'], 'a direct dependency itself');
  assert.deepEqual(viaOf(FIXTURE, 'app|nowhere@1'), []);
});

test('licenceSummary: counts per licence and per folder; copyleft, unknown and other flagged with what they are for and how they come in', () => {
  const s = licenceSummary([{ name: 'nextjs-headless', bom: FIXTURE }, { name: 'site', bom: { ...FIXTURE, components: [] } }]);
  assert.deepEqual(s.counts[0], { licence: 'MIT', kind: 'permissive', count: 2 }, 'the most used first');
  assert.deepEqual(s.counts.find((c) => c.licence === 'LGPL-3.0-or-later'), { licence: 'LGPL-3.0-or-later', kind: 'weak copyleft', count: 1 });
  assert.deepEqual(s.counts.find((c) => c.licence === ''), { licence: '', kind: 'unknown', count: 1 });
  assert.equal(s.counts.reduce((n, c) => n + c.count, 0), 6);
  assert.deepEqual(s.folders, [{ name: 'nextjs-headless', components: 6 }, { name: 'site', components: 0 }]);
  const flagged = Object.fromEntries(s.flagged.map((f) => [f.name, f]));
  assert.deepEqual(Object.keys(flagged).sort(), ['@img/sharp-libvips-linux-x64', '@img/sharp-win32-x64', 'caniuse-lite', 'mystery']);
  assert.deepEqual([flagged['@img/sharp-libvips-linux-x64'].kind, flagged['@img/sharp-libvips-linux-x64'].scope, flagged['@img/sharp-libvips-linux-x64'].via], ['weak copyleft', 'optional', ['next']]);
  assert.match(flagged['@img/sharp-libvips-linux-x64'].usedFor, /libvips/);
  assert.match(flagged['caniuse-lite'].usedFor, /browser/i);
  assert.equal(flagged.mystery.kind, 'unknown');
  assert.equal(flagged.mystery.usedFor, null, 'no note: a human has to say what it is for');
  assert.equal(flagged.mystery.folder, 'nextjs-headless');
});

test('NOTES: each a pattern and what the package is for', () => {
  assert.ok(NOTES.length >= 2);
  NOTES.forEach((n) => { assert.ok(n.match instanceof RegExp); assert.ok(n.usedFor.length > 20); });
});

const COMMITTED = FOLDERS.map((f) => ({ ...f, file: `tools/sbom/${f.name}.cdx.json` }));

test('the committed SBOMs follow each folder\'s package.json and package-lock.json (else: npm run sbom)', () => {
  COMMITTED.forEach((f) => {
    assert.ok(existsSync(new URL(`../${f.file}`, import.meta.url)), f.file);
    const bom = readJson(f.file);
    const pkg = readJson(`${f.dir}/package.json`);
    const lock = readJson(`${f.dir}/package-lock.json`);
    assert.equal(bom.bomFormat, 'CycloneDX');
    assert.equal(bom.specVersion, '1.6');
    assert.equal(bomSourceHash(bom), sourceHash(productionSource(pkg, lock)), `${f.file} is older than ${f.dir}/package-lock.json: npm run sbom`);
    assert.equal(bom.metadata.component.name, pkg.name);
    assert.equal(bom.metadata.timestamp, undefined, 'reproducible: no timestamp');
    assert.equal(bom.serialNumber, undefined, 'reproducible: no serial number');
    const dev = new Set(Object.entries(lock.packages).filter(([, v]) => v.dev).map(([k]) => k.replace(/^.*node_modules\//, '')));
    (bom.components || []).forEach((c) => assert.ok(!dev.has(c.group ? `${c.group}/${c.name}` : c.name), `${c.name}: a dev dependency in a production SBOM`));
  });
  const counts = Object.fromEntries(COMMITTED.map((f) => [f.name, (readJson(f.file).components || []).length]));
  assert.equal(counts.site, 0, 'the site code has no production dependencies');
  assert.equal(counts['dbg-edge'], 1, 'graphql');
  assert.ok(counts['nextjs-headless'] > 20);
});

test('every flagged licence in the committed SBOMs says what the package is for (a new copyleft or unknown one fails here)', () => {
  const s = licenceSummary(COMMITTED.map((f) => ({ name: f.name, bom: readJson(f.file) })));
  assert.ok(s.flagged.length > 0);
  s.flagged.forEach((f) => assert.ok(f.usedFor, `${f.folder}: ${f.name} ${f.version} (${f.licence || 'no licence'}) needs a note in NOTES (tools/sbom/sbom-core.mjs)`));
  assert.ok(!s.flagged.some((f) => f.kind === 'copyleft'), 'no strong copyleft');
});

test('the Worker\'s SBOM bundle holds the committed files as they are, and its page', async () => {
  const bundle = read('tools/workers/dbg-edge/src/api/sbom-bundle.js');
  const files = Object.fromEntries(COMMITTED.map((f) => [f.name, read(f.file)]));
  assert.equal(bundle.match(/^\/\/ source sha256 ([0-9a-f]{64})$/m)?.[1], bundleHash(files), 'the bundle is older than tools/sbom/*.cdx.json: npm run sbom');
  const { SBOM, SBOM_HTML } = await import('../tools/workers/dbg-edge/src/api/sbom-bundle.js');
  assert.deepEqual(SBOM, files);
  assert.equal(SBOM_HTML, sbomPage(COMMITTED.map((f) => ({ name: f.name, description: f.description, bom: JSON.parse(files[f.name]) }))));
});

test('sbomPage: an index without scripts: per component name, version, licence and folder; the three files; the licence summary', () => {
  const html = sbomPage([{ name: 'nextjs-headless', description: 'the example', bom: FIXTURE }, { name: 'site', description: 'the site', bom: { ...FIXTURE, components: [] } }]);
  assert.ok(!/<script/i.test(html));
  assert.match(html, /<h1>/);
  assert.match(html, /href="\/api\/sbom\/nextjs-headless\.json"/);
  assert.match(html, /href="\/api\/sbom\/site\.json"/);
  assert.match(html, /<td>@img\/sharp-libvips-linux-x64<\/td>\s*<td>1\.0\.0<\/td>\s*<td>LGPL-3\.0-or-later<\/td>/);
  assert.match(html, /weak copyleft/);
  assert.match(html, /mystery[\s\S]*no licence/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
});

test('the generator is a pinned tool behind npm scripts; CI audits the three folders and checks the SBOMs', () => {
  const tool = readJson('tools/sbom/package.json');
  assert.match(tool.devDependencies['@cyclonedx/cyclonedx-npm'], /^\d+\.\d+\.\d+$/, 'pinned, exact');
  assert.ok(existsSync(new URL('../tools/sbom/package-lock.json', import.meta.url)));
  const root = readJson('package.json');
  assert.match(root.scripts.sbom, /tools\/sbom/);
  assert.match(root.scripts['sbom:check'], /--check/);
  const build = read('.github/workflows/main.yaml');
  ['', ' --prefix tools/workers/dbg-edge', ' --prefix examples/nextjs-headless'].forEach((p) => assert.ok(build.includes(`npm audit --omit=dev --audit-level=high${p}\n`), `audit${p || ' (root)'}`));
  const drift = read('.github/workflows/sbom.yaml');
  assert.match(drift, /npm run sbom:check/);
  assert.match(drift, /permissions:\s*\n\s*contents: read/);
  assert.match(read('.hlxignore'), /^tools\/sbom\/\*$/m, 'not served by the code bus');
  assert.match(read('.eslintignore'), /^tools\/workers\/dbg-edge\/src\/api\/sbom-bundle\.js$/m);
});

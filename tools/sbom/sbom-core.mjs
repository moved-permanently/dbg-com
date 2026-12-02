/**
 * The pure parts of the SBOMs (order 132): which folders we ship, what their production SBOM is
 * made of (the drift hash), the licence summary and the read-only index page the Worker serves at
 * /api/sbom. No dependencies, so the root tests check the committed SBOMs without the generator
 * (generate.mjs runs the pinned @cyclonedx/cyclonedx-npm). Tests: test/sbom.test.mjs.
 */
import { createHash } from 'node:crypto';

/** the three package folders the showcase ships; `name` is the file at /api/sbom/{name}.json */
export const FOLDERS = [
  {
    name: 'site',
    dir: '.',
    description: 'The site code Edge Delivery serves on both brand sites (blocks, scripts, styles). No production dependencies: everything else in package.json is tooling for lint and tests.',
  },
  {
    name: 'dbg-edge',
    dir: 'tools/workers/dbg-edge',
    description: 'The Cloudflare Worker dbg-edge in front of both brand hosts: the /api/ routes (REST, GraphQL, feeds), the sign-in, imports, the dark site.',
  },
  {
    name: 'nextjs-headless',
    dir: 'examples/nextjs-headless',
    description: 'The headless example: a static Next.js site built from the public API only, served as the Cloudflare Worker dbg-nextjs (only its static export out/ is deployed).',
  },
];

/** where each SBOM records the hash of what it was made from */
export const SOURCE_PROPERTY = 'dbg:source-sha256';

const PKG_FIELDS = ['name', 'version', 'license', 'dependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies'];

/**
 * what a production SBOM of a folder is made of: package.json's name, version, licence and
 * production dependency fields, and every lockfile entry npm installs without dev dependencies.
 * A dev-only change (eslint, test tools) leaves it unchanged.
 */
export function productionSource(pkg, lock) {
  const own = Object.fromEntries(PKG_FIELDS.filter((k) => pkg?.[k] !== undefined).map((k) => [k, pkg[k]]));
  const packages = Object.entries(lock?.packages || {})
    .filter(([path, entry]) => path !== '' && !entry.dev)
    .sort(([a], [b]) => (a < b ? -1 : Number(a > b)));
  return JSON.stringify({ package: own, packages });
}

export const sourceHash = (text) => createHash('sha256').update(String(text)).digest('hex');

/** a copy of the SBOM with the source hash in metadata.properties */
export function withSource(bom, hash) {
  const properties = (bom.metadata?.properties || []).filter((p) => p.name !== SOURCE_PROPERTY);
  return { ...bom, metadata: { ...bom.metadata, properties: [...properties, { name: SOURCE_PROPERTY, value: hash }] } };
}

export const bomSourceHash = (bom) => bom?.metadata?.properties?.find((p) => p.name === SOURCE_PROPERTY)?.value || null;

/** the SBOM without metadata.tools (the npm version that made it differs between machines) */
export function comparable(bom) {
  const { tools, ...metadata } = bom.metadata || {};
  return { ...bom, metadata };
}

/** a component's licence as one SPDX-like expression ('' when it declares none) */
export function licenceOf(component) {
  return (component?.licenses || [])
    .map((l) => l.expression || l.license?.id || l.license?.name || '')
    .filter(Boolean)
    .join(' AND ');
}

const PERMISSIVE = new Set(['MIT', 'MIT-0', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'BSD-3-Clause-Clear', '0BSD',
  'BlueOak-1.0.0', 'Unlicense', 'CC0-1.0', 'Zlib', 'Python-2.0', 'WTFPL']);
// best first; an AND takes the worst of its parts, an OR (a choice) the best
const RANK = ['permissive', 'other', 'weak copyleft', 'copyleft', 'unknown'];

function idKind(raw) {
  const id = raw.replace(/\s+WITH\s+.*$/i, '').replace(/\+$/, '').trim();
  if (PERMISSIVE.has(id)) return 'permissive';
  if (/^(LGPL|MPL|EPL|CDDL|CPL)-/i.test(id)) return 'weak copyleft';
  if (/^(A?GPL|EUPL|OSL|SSPL)-|^CC-BY(-NC)?-SA-/i.test(id)) return 'copyleft';
  if (/^CC-BY-/i.test(id)) return 'other';
  return 'unknown';
}

/** permissive, other (e.g. CC-BY: attribution, not a software licence), weak copyleft, copyleft or unknown */
export function licenceKind(licence) {
  const s = String(licence || '').replace(/[()]/g, ' ').trim();
  if (!s) return 'unknown';
  const alternatives = s.split(/\s+OR\s+/i).map((alt) => alt.split(/\s+AND\s+/i)
    .map(idKind)
    .reduce((worst, k) => (RANK.indexOf(k) > RANK.indexOf(worst) ? k : worst), 'permissive'));
  return alternatives.reduce((best, k) => (RANK.indexOf(k) < RANK.indexOf(best) ? k : best), 'unknown');
}

const fullName = (c) => (c.group ? `${c.group}/${c.name}` : c.name);

/** the direct dependencies of the folder that bring the component in (itself, when it is one) */
export function viaOf(bom, ref) {
  const edges = new Map((bom.dependencies || []).map((d) => [d.ref, d.dependsOn || []]));
  const byRef = new Map((bom.components || []).map((c) => [c['bom-ref'], c]));
  const direct = edges.get(bom.metadata?.component?.['bom-ref']) || [];
  const reaches = (from) => {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const at = queue.shift();
      if (at === ref) return true;
      (edges.get(at) || []).forEach((n) => { if (!seen.has(n)) { seen.add(n); queue.push(n); } });
    }
    return false;
  };
  return direct.filter(reaches).map((r) => (byRef.get(r) ? fullName(byRef.get(r)) : r));
}

/**
 * what the flagged packages are for, by name. A copyleft, unknown or other licence without a
 * note fails test/sbom.test.mjs: someone has to look at it and write here why it is acceptable.
 */
export const NOTES = [
  {
    match: /^@img\/sharp-/,
    usedFor: 'Prebuilt libvips image-processing binaries for sharp, which Next.js loads to optimise images when a Next server runs. Optional platform packages (npm installs only the one for the build machine); nothing of them is in the static export (out/) that dbg-nextjs serves: the example builds with output: \'export\' and images: { unoptimized: true }, so sharp is never loaded. LGPL-3.0 applies to libvips as a separate, dynamically loaded library.',
  },
  {
    match: /^caniuse-lite$/,
    usedFor: 'Browser support data from caniuse.com (CC-BY-4.0, a data licence: attribution, no copyleft) that Next.js reads at build time to decide which JavaScript and CSS to transpile; not in the built site.',
  },
];

/** counts per licence (most used first), components per folder, and the flagged ones */
export function licenceSummary(list) {
  const counts = new Map();
  const flagged = [];
  list.forEach(({ name: folder, bom }) => {
    (bom.components || []).forEach((c) => {
      const licence = licenceOf(c);
      const kind = licenceKind(licence);
      counts.set(licence, { licence, kind, count: (counts.get(licence)?.count || 0) + 1 });
      if (kind === 'permissive') return;
      const name = fullName(c);
      flagged.push({
        folder,
        name,
        version: c.version,
        licence,
        kind,
        scope: c.scope || 'required',
        via: viaOf(bom, c['bom-ref']),
        usedFor: NOTES.find((n) => n.match.test(name))?.usedFor || null,
      });
    });
  });
  return {
    counts: [...counts.values()].sort((a, b) => b.count - a.count || (a.licence < b.licence ? -1 : Number(a.licence > b.licence))),
    folders: list.map(({ name, bom }) => ({ name, components: (bom.components || []).length })),
    flagged,
  };
}

/** sha256 over the committed SBOM files (by name, NUL-separated): the bundle's header */
export const bundleHash = (files) => sourceHash(Object.keys(files).sort().map((k) => `${k}\0${files[k]}`).join('\0'));

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const td = (v) => `<td>${escapeHtml(v)}</td>`;
const licenceText = (l) => l || 'no licence';

const STYLE = `body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1a1a1a;background:#fff}
main{max-width:1100px;margin:0 auto;padding:24px 20px 64px}
.note{margin:0 0 24px;padding:12px 16px;background:#f3f9ff;border-left:4px solid #009}
a{color:#009}a:focus-visible{outline:2px solid #09f;outline-offset:2px}
h1,h2{line-height:1.25}h2{margin-top:2em;padding-top:.4em;border-top:1px solid #ddd}
code{font:14px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;background:#f5f5f5;padding:0 3px}
table{display:block;overflow-x:auto;border-collapse:collapse;margin:1em 0;font-size:14px}
th,td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f3f9ff}`;

/** the index page: the three files, the licence summary with the flagged packages, every component */
export function sbomPage(list) {
  const summary = licenceSummary(list);
  const tool = list.map(({ bom }) => bom.metadata?.tools?.components?.find((t) => t.name === 'cyclonedx-npm'))
    .find(Boolean);
  const files = list.map(({ name, description, bom }) => `<tr><td><a href="/api/sbom/${encodeURIComponent(name)}.json">${escapeHtml(name)}.json</a></td>${td(bom.metadata?.component?.name)}${td((bom.components || []).length)}${td(description)}</tr>`).join('\n');
  const counts = summary.counts.map((c) => `<tr>${td(licenceText(c.licence))}${td(c.kind)}${td(c.count)}</tr>`).join('\n');
  const flagged = summary.flagged.length
    ? `<table>
<thead><tr><th scope="col">Package</th><th scope="col">Version</th><th scope="col">Licence</th><th scope="col">Kind</th><th scope="col">Folder</th><th scope="col">Scope</th><th scope="col">Comes in via</th><th scope="col">Used for</th></tr></thead>
<tbody>
${summary.flagged.map((f) => `<tr>${td(f.name)}${td(f.version)}${td(licenceText(f.licence))}${td(f.kind)}${td(f.folder)}${td(f.scope)}${td(f.via.join(', ') || '(direct)')}${td(f.usedFor || 'not yet reviewed')}</tr>`).join('\n')}
</tbody>
</table>`
    : '<p>None: every production dependency has a permissive licence.</p>';
  const rows = list.flatMap(({ name, bom }) => (bom.components || []).map((c) => `<tr>${td(fullName(c))}${td(c.version)}${td(licenceText(licenceOf(c)))}${td(c.scope || 'required')}${td(name)}</tr>`)).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Software bill of materials (read-only copy)</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Software bill of materials</h1>
<p class="note">CycloneDX 1.6 JSON of the three package folders the showcase ships, production
dependencies only, made from each folder's package-lock.json${tool ? ` by ${escapeHtml(tool.group ? `${tool.group}/` : '')}${escapeHtml(tool.name)} ${escapeHtml(tool.version)}` : ''}
(tools/sbom, <code>npm run sbom</code>). Committed with the code and built into the API Worker
with each deploy; the tests and CI fail when a lockfile changes without them. <code>npm audit</code>
of the same production dependencies runs in the Build workflow and fails on high or critical.
See also <a href="/api/docs">the API documentation</a>.</p>
<h2>The files</h2>
<table>
<thead><tr><th scope="col">File</th><th scope="col">Package</th><th scope="col">Components</th><th scope="col">What it is</th></tr></thead>
<tbody>
${files}
</tbody>
</table>
<h2>Licences</h2>
<table>
<thead><tr><th scope="col">Licence</th><th scope="col">Kind</th><th scope="col">Components</th></tr></thead>
<tbody>
${counts}
</tbody>
</table>
<h2>Copyleft, unknown and other licences</h2>
${flagged}
<h2>Components</h2>
<table>
<thead><tr><th scope="col">Component</th><th scope="col">Version</th><th scope="col">Licence</th><th scope="col">Scope</th><th scope="col">Folder</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</main>
</body>
</html>
`;
}

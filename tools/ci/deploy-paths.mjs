/**
 * Which files the dbg-edge Worker bundles, and whether its deploy workflow runs when one of them
 * changes (order 153). Wrangler bundles every file the entry reaches, also outside the Worker's
 * folder (the site search core, the language switch, the shared lib), so the push paths of
 * .github/workflows/deploy-dbg-edge.yaml must name those too; otherwise a change there alone
 * reaches the site but not the API, and /api/version stays on an older commit. Pure, no YAML
 * dependency. Tests: test/deploy-paths.test.mjs.
 */

const RELATIVE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+)\1/g;

/** the relative module specifiers of a source (static, re-exports and dynamic imports) */
export function relativeImports(source) {
  return [...String(source).matchAll(RELATIVE)].map((m) => m[2]);
}

/** a repository path joined with a relative specifier ('a/b/c.js' + '../d.js' = 'a/d.js') */
function resolve(from, spec) {
  const parts = from.split('/').slice(0, -1);
  spec.split('/').forEach((seg) => {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  });
  return parts.join('/');
}

/** every repository path reached from the entry; read(path) gives the source or null */
export function bundledFiles(entry, read) {
  const seen = new Set();
  const todo = [entry];
  while (todo.length) {
    const path = todo.pop();
    if (!seen.has(path)) {
      const source = read(path);
      if (source !== null && source !== undefined) {
        seen.add(path);
        relativeImports(source).forEach((spec) => todo.push(resolve(path, spec)));
      }
    }
  }
  return [...seen];
}

/** the `paths:` list under `on: push:` of a workflow file */
export function pushPaths(yaml) {
  const lines = String(yaml).split('\n');
  const out = [];
  let inPush = false;
  let inPaths = false;
  lines.forEach((line) => {
    if (/^ {2}push:\s*$/.test(line)) inPush = true;
    else if (/^ {2}\S/.test(line) || /^\S/.test(line)) {
      inPush = false;
      inPaths = false;
    } else if (inPush && /^ {4}paths:\s*$/.test(line)) inPaths = true;
    else if (inPush && /^ {4}\S/.test(line)) inPaths = false;
    else if (inPaths) {
      const m = /^\s+-\s+(['"]?)([^'"#]+?)\1\s*(?:#.*)?$/.exec(line);
      if (m) out.push(m[2]);
    }
  });
  return out;
}

const globRegex = (glob) => new RegExp(`^${glob.split('**').map((part) => part
  .split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*')}$`);

/** whether a repository path matches one of the workflow's path patterns (* and **) */
export function covered(path, patterns) {
  return patterns.some((p) => globRegex(p).test(path));
}

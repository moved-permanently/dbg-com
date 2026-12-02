/**
 * The pure parts of the docs bundle (order 124): the source hash, the link rewriting and the page
 * around the rendered README. No dependencies, so the root test can check the committed bundle
 * without the Markdown renderer (scripts/docs-bundle.mjs uses marked). Tests:
 * test/api-docs.test.mjs.
 */
import { createHash } from 'node:crypto';

const GITHUB = 'https://github.com/moved-permanently/dbg-com/blob/main';
/** the files the Worker serves itself (from the bundle) */
const SERVED = {
  'examples/types/api.d.ts': '/api/types/api.d.ts',
  'examples/types/graphql.d.ts': '/api/types/graphql.d.ts',
  'docs/api/README.md': '/api/docs',
};

/**
 * the headless example's files that show how it is built (order 125), served as text under
 * /api/examples/nextjs/; paths in examples/nextjs-headless/, the workflow from the repository root
 */
export const EXAMPLE_FILES = [
  'lib/api.mjs', 'lib/map.mjs', 'lib/headers.mjs',
  'app/layout.js', 'app/page.js', 'app/press/[lang]/page.js', 'app/instrument/[isin]/page.js', 'app/page-json/page.js', 'app/search/page.js', 'app/robots.js',
  'components/Nodes.js', 'components/SearchClient.js', 'next.config.mjs', 'scripts/headers.mjs', 'package.json', 'wrangler.toml',
  'test/map.test.mjs', 'test/headers.test.mjs',
  '.github/workflows/headless-example.yaml',
];
/** where an example file is in the repository */
export const exampleRepoPath = (file) => (file.startsWith('.github/') ? file : `examples/nextjs-headless/${file}`);

/**
 * the plain Node.js example's files (order 136), served as text under /api/examples/node/; paths
 * in examples/node-digest/, the workflow from the repository root (no recorded answers: data)
 */
export const NODE_EXAMPLE_FILES = [
  'digest.mjs', 'lib/client.mjs', 'lib/digest.mjs', 'package.json', 'README.md',
  'test/client.test.mjs', 'test/digest.test.mjs', 'test/cli.test.mjs', 'test/live.test.mjs',
  '.github/workflows/node-digest.yaml',
];
export const nodeExampleRepoPath = (file) => (file.startsWith('.github/') ? file : `examples/node-digest/${file}`);

/**
 * sha256 over the README, both type files and the examples' files (NUL-separated, files by name;
 * the Node.js example's since order 136, prefixed node:)
 */
export const docsHash = ({
  readme, api, graphql, example = {}, node = {},
}) => createHash('sha256')
  .update([readme, api, graphql, ...Object.keys(example).sort().map((k) => `${k}\0${example[k]}`),
    ...Object.keys(node).sort().map((k) => `node:${k}\0${node[k]}`)].join('\0'))
  .digest('hex');

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const exampleHref = (file, base = '/api/examples/nextjs') => `${base}/${file.split('/').map(encodeURIComponent).join('/')}`;

/** a relative link of the README (docs/api/) as a repository path */
const repoPath = (href) => {
  const parts = ['docs', 'api'];
  href.split('/').forEach((seg) => {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  });
  return parts.join('/');
};

/** relative links: to the public copies when served, else to GitHub; anchors and URLs stay */
export function rewriteLinks(html) {
  return String(html).replace(/href="([^"]+)"/g, (all, href) => {
    if (/^(#|[a-z]+:|\/)/i.test(href)) return all;
    const [path, hash = ''] = href.split('#');
    const repo = repoPath(path);
    const target = SERVED[repo] || `${GITHUB}/${repo}`;
    return `href="${target}${hash ? `#${hash}` : ''}"`;
  });
}

const STYLE = `body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1a1a1a;background:#fff}
main{max-width:960px;margin:0 auto;padding:24px 20px 64px}
.note{margin:0 0 24px;padding:12px 16px;background:#f3f9ff;border-left:4px solid #009}
a{color:#009}a:focus-visible{outline:2px solid #09f;outline-offset:2px}
h1,h2,h3,h4{line-height:1.25}h2{margin-top:2em;padding-top:.4em;border-top:1px solid #ddd}
code{font:14px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;background:#f5f5f5;padding:0 3px}
pre{overflow-x:auto;padding:12px;background:#f5f5f5}pre code{padding:0}
table{display:block;overflow-x:auto;border-collapse:collapse;margin:1em 0;font-size:14px}
th,td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f3f9ff}`;

/** the index page of the example's source (order 125) */
export function examplePage(files = EXAMPLE_FILES) {
  const items = files.map((f) => `<li><a href="${exampleHref(f)}">${escapeHtml(f)}</a></li>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>The headless example's source (read-only copy)</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>The headless example's source</h1>
<p class="note">A read-only copy of the files of examples/nextjs-headless that show how the
<a href="https://dbg-nextjs.goeslive.today/">headless example</a> is built: a static Next.js site
made from this API only (GraphQL, with the <a href="/api/types/graphql.d.ts">TypeScript types</a>),
hosted as the Cloudflare Worker dbg-nextjs. Built into the API Worker with each deploy; each file
as text. See also <a href="/api/docs">the API documentation</a>.</p>
<ul>
${items}
</ul>
</main>
</body>
</html>
`;
}

/** the index page of the Node.js example's source (order 136) */
export function nodeExamplePage(files = NODE_EXAMPLE_FILES) {
  const items = files.map((f) => `<li><a href="${exampleHref(f, '/api/examples/node')}">${escapeHtml(f)}</a></li>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>The Node.js example's source (read-only copy)</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>The Node.js example's source</h1>
<p class="note">A read-only copy of examples/node-digest: a plain Node.js 24 script without
dependencies that reads this API (press releases, an IR list, an instrument search), keeps the
answers' ETags so a second run gets 304s, and writes a CSV and a static HTML digest. Its JSDoc
types come from <a href="/api/types/api.d.ts">api.d.ts</a>; start with README.md. Built into the
API Worker with each deploy; each file as text. See also <a href="/api/examples/nextjs">the Next.js
example's source</a> and <a href="/api/docs">the API documentation</a>.</p>
<ul>
${items}
</ul>
</main>
</body>
</html>
`;
}

/** the whole page around the rendered README */
export function docPage(body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Data APIs of the showcase (read-only copy)</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<p class="note">A read-only copy of docs/api/README.md, built into the Worker with each deploy. Also:
<a href="/api/docs.md">the Markdown</a>, <a href="/api/openapi.json">the OpenAPI description</a>,
<a href="/api/graphql/schema">the GraphQL schema</a>, the TypeScript types
<a href="/api/types/api.d.ts">api.d.ts</a> and <a href="/api/types/graphql.d.ts">graphql.d.ts</a>.
Links to other files of the repository go to GitHub and need repository access.</p>
${body}
</main>
</body>
</html>
`;
}

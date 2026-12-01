/**
 * After next build (order 116): writes out/_headers with the security headers and a CSP that
 * allows the inline scripts of every built page by hash (lib/headers.mjs). Usage:
 * node scripts/headers.mjs out
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inlineScriptHashes, contentSecurityPolicy, headersFile } from '../lib/headers.mjs';

const dir = process.argv[2] || 'out';
const pages = [];
const walk = (d) => readdirSync(d).forEach((name) => {
  const p = join(d, name);
  if (statSync(p).isDirectory()) walk(p);
  else if (name.endsWith('.html')) pages.push(p);
});
walk(dir);
const hashes = [...new Set(pages.flatMap((p) => inlineScriptHashes(readFileSync(p, 'utf8'))))];
writeFileSync(join(dir, '_headers'), headersFile(contentSecurityPolicy(hashes)));
console.log(`_headers: ${pages.length} pages, ${hashes.length} inline scripts allowed by hash`);

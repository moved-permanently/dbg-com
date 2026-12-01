/** A static export (out/): no server, no image optimisation, every page built at build time. */
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

const config = {
  output: 'export',
  // this folder is its own project (own lockfile), not the showcase repository around it
  outputFileTracingRoot: here,
  turbopack: { root: here },
  // one build worker: the pages' API requests go one at a time (lib/api.mjs spaces them)
  experimental: { cpus: 1 },
  trailingSlash: true,
  images: { unoptimized: true },
  // the example reads the public API at build time only; never at runtime
  poweredByHeader: false,
};

export default config;

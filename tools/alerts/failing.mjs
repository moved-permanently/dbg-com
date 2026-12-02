#!/usr/bin/env node
/**
 * The failing checks of a job by name, as a step output for the report job (order 135):
 *   node tools/alerts/failing.mjs readiness|health|api-smoke <file> >> "$GITHUB_OUTPUT"
 * prints `failing=<JSON array>` (redacted, at most 20 names); a missing file counts as a check
 * that did not finish. Logic: alert-core.mjs failingChecks.
 */
import { readFileSync } from 'node:fs';
import { failingChecks } from './alert-core.mjs';

const [kind, file] = process.argv.slice(2);
let content = null;
try {
  content = readFileSync(file, 'utf8');
} catch { /* the check did not write it */ }
console.log(`failing=${JSON.stringify(failingChecks(kind, content))}`);

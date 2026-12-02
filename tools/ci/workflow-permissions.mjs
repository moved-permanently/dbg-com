/**
 * The permissions of a GitHub Actions workflow file (order 142), without a YAML dependency: the
 * top-level `permissions:` block and each job's (under `jobs:`, two spaces in), as maps of scope
 * to access ({ contents: 'read' }), a shorthand as its string (read-all), `{}` as {}, and null
 * where a block is missing. Reads the block layout these workflows use (two-space indentation).
 * Tests: test/workflow-permissions.test.mjs.
 */

const strip = (line) => line.replace(/\s+#.*$/, '').replace(/\s+$/, '');
const indentOf = (line) => line.length - line.trimStart().length;

/** the block starting at lines[i] (`<indent>permissions: [value]`) */
function block(lines, i) {
  const own = indentOf(lines[i]);
  const value = lines[i].slice(lines[i].indexOf(':') + 1).trim();
  if (value === '{}') return {};
  if (value) return value;
  const map = {};
  for (let j = i + 1; j < lines.length; j += 1) {
    const line = lines[j];
    if (line.trim()) {
      if (indentOf(line) <= own) break;
      const m = /^\s+([\w-]+):\s*(\S+)$/.exec(line);
      if (m) map[m[1]] = m[2];
    }
  }
  return map;
}

/** { top, jobs: { name: perms | null } } */
export function workflowPermissions(text) {
  const lines = String(text || '').split('\n').map(strip);
  const topAt = lines.findIndex((l) => /^permissions:/.test(l));
  const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  const jobs = {};
  if (jobsAt >= 0) {
    let current = null;
    for (let i = jobsAt + 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.trim()) {
        if (indentOf(line) === 0) break;
        const job = /^ {2}([\w-]+):\s*$/.exec(line);
        if (job) {
          [, current] = job;
          jobs[current] = null;
        } else if (current && /^ {4}permissions:/.test(line)) {
          jobs[current] = block(lines, i);
        }
      }
    }
  }
  return { top: topAt >= 0 ? block(lines, topAt) : null, jobs };
}

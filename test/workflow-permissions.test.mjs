/* order 142: every workflow declares a top-level `permissions: contents: read`; a job asks for more only when it is on the allow list below */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { workflowPermissions } from '../tools/ci/workflow-permissions.mjs';

const DIR = new URL('../.github/workflows/', import.meta.url);
const FILES = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f)).sort();

/** the jobs that may ask for more than contents: read, and exactly what (the report jobs of order 135/141) */
const ALLOWED = {
  'demo-check.yaml': { report: { contents: 'read', issues: 'write' } },
  'nightly-health.yaml': { report: { contents: 'read', issues: 'write' } },
  'status-watch.yaml': { report: { contents: 'read', issues: 'write' } },
};

test('workflowPermissions: the top-level block and each job\'s, as maps; a missing block is null; shorthand values as strings', () => {
  const yaml = `name: X
on: [push]

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
    - run: echo
  report:
    needs: [build]
    permissions:
      contents: read
      issues: write   # a comment
    steps:
    - run: echo
`;
  assert.deepEqual(workflowPermissions(yaml), {
    top: { contents: 'read' },
    jobs: { build: null, report: { contents: 'read', issues: 'write' } },
  });
  assert.deepEqual(workflowPermissions('name: Y\non: [push]\njobs:\n  a:\n    runs-on: x\n'), { top: null, jobs: { a: null } });
  assert.deepEqual(workflowPermissions('permissions: read-all\njobs:\n  a:\n    permissions: write-all\n').top, 'read-all');
  assert.deepEqual(workflowPermissions('permissions: read-all\njobs:\n  a:\n    permissions: write-all\n').jobs, { a: 'write-all' });
  assert.deepEqual(workflowPermissions('permissions: {}\njobs:\n  a:\n    runs-on: x\n').top, {});
});

test('every workflow has the top-level permissions contents: read, and nothing more there', () => {
  assert.ok(FILES.length >= 10, FILES.join(', '));
  FILES.forEach((f) => {
    const { top } = workflowPermissions(readFileSync(new URL(f, DIR), 'utf8'));
    assert.deepEqual(top, { contents: 'read' }, `${f}: top-level permissions`);
  });
});

test('no job asks for more than contents: read unless it is on the allow list, with exactly what the list says', () => {
  FILES.forEach((f) => {
    const { jobs } = workflowPermissions(readFileSync(new URL(f, DIR), 'utf8'));
    Object.entries(jobs).forEach(([job, perms]) => {
      const allowed = ALLOWED[f]?.[job];
      if (allowed) assert.deepEqual(perms, allowed, `${f} ${job}`);
      else assert.ok(perms === null || JSON.stringify(perms) === JSON.stringify({ contents: 'read' }), `${f} ${job}: ${JSON.stringify(perms)} is more than contents: read`);
    });
  });
  // the list stays true: each allowed job exists
  Object.entries(ALLOWED).forEach(([f, jobs]) => Object.keys(jobs).forEach((job) => {
    assert.ok(job in workflowPermissions(readFileSync(new URL(f, DIR), 'utf8')).jobs, `${f} ${job}`);
  }));
});

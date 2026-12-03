/**
 * Where a connector plan's rows go (order 161): the "target" column of /import-plans. A target
 * gets the rows after the whole file was read and mapped, and writes them, or refuses.
 *
 *   {
 *     required: ['symbol', 'isin'],     // fields the mapping must fill in every row
 *     description: '…',                  // one line for /api/import/plans and the monitor
 *     write: async (env, { rows, files, plan, step }) => ({
 *       ok, summary: { checked, added, changed, removed }, title, path,
 *     }),
 *   }
 *
 * step(name, extra) adds a timed step to the run (as the page imports show them). A refusal is
 * an ApiError (400 refused, or 502 for the guard) thrown before anything was written.
 * Targets: eurex-products (the product search's Eurex rows, eurex-list.js) and noop (reads and
 * counts, writes nothing: the test plans). Tests: test/import-plan-columns.test.mjs.
 */
import { writeEurexProducts } from './eurex-list.js';
/* eslint-disable import/no-relative-packages -- a relative path the bundler resolves (wrangler) */
import { countText } from '../../../../../scripts/counts.js';
/* eslint-enable import/no-relative-packages */

export const TARGETS = {
  'eurex-products': {
    required: ['symbol', 'isin', 'name', 'type'],
    description: 'the Eurex rows of the product search (venue Eurex), with the Xetra plan\'s guard',
    write: writeEurexProducts,
  },
  noop: {
    required: [],
    description: 'reads and counts the rows, writes nothing (test plans)',
    write: async (env, { rows, files, plan }) => ({
      ok: true,
      summary: {
        checked: rows.length, added: 0, changed: 0, removed: 0, files: files.length,
      },
      title: `${plan.plan}: ${countText(rows.length)} Zeilen gelesen (nichts geschrieben)`,
      path: null,
    }),
  },
};

export const targetNames = () => Object.keys(TARGETS);

/** registers a target (order 162 adds its own); a registered name stays */
export function registerTarget(name, target) {
  if (Object.hasOwn(TARGETS, name)) throw new Error(`target ${name} is already registered`);
  if (typeof target?.write !== 'function') throw new Error(`target ${name} needs write()`);
  TARGETS[name] = { required: [], description: '', ...target };
}

/**
 * The run lines of the Import Center's plans (orders 168b, 168c): what the monitor shows for a run.
 * A count follows the language of the sentence it sits in (scripts/counts.js): the Xetra, Eurex,
 * announcement (plan 9600), demo feed and read-only lines are German sentences (3.060 geprüft),
 * the vendor list's lines English (2,603). Pure functions.
 * Tests: test/dbg-edge-run-titles.test.mjs.
 */
/* eslint-disable import/no-relative-packages -- a relative path the bundler resolves (wrangler) */
import { countText } from '../../../../../scripts/counts.js';
/* eslint-enable import/no-relative-packages */

const de = (n) => countText(n, 'de');
const en = (n) => countText(n, 'en');
const changes = (c) => `${de(c.checked)} geprüft, ${de(c.added)} neu, ${de(c.changed)} geändert, ${de(c.removed)} entfernt`;

/** the Xetra instrument list of a day (YYYY-MM-DD): checked, added, changed, removed */
export const xetraTitle = (date, c) => `Xetra-Instrumentliste vom ${String(date).split('-').reverse().join('.')}: ${changes(c)}`;

/** the Eurex product list read from a host */
export const eurexTitle = (host, c) => `Eurex-Produktliste (${host}): ${changes(c)}`;

/** plan 9600: copied in this run, copied of all, already a page of the site */
export function announcementTitle(plan, {
  run, copied, total, exists,
}) {
  return `${plan}: ${de(run)} Mitteilungen übernommen, ${de(copied)} von ${de(total)}${exists ? ` (${de(exists)} schon vorhanden)` : ''}`;
}

/** the instruments demo feed */
export const demoFeedTitle = (n) => `${de(n)} ${n === 1 ? 'Instrument' : 'Instrumente'} (Demo-Feed)`;

/** a plan whose target writes nothing (noop) */
export const readOnlyTitle = (plan, n) => `${plan}: ${de(n)} Zeilen gelesen (nichts geschrieben)`;

/** plan 367: the information products */
export const vendorProductsTitle = (n) => `Vendor list: ${en(n)} information product${n === 1 ? '' : 's'}`;

/** plan 250: the vendors and their products */
export const vendorPairsTitle = (vendors, pairs) => `Vendor list: ${en(vendors)} vendor${vendors === 1 ? '' : 's'}, ${en(pairs)} vendor product${pairs === 1 ? '' : 's'}`;

/** plan 187 (order 198): the vendor master's vendors and contracts */
export const vendorMasterTitle = (vendors, contracts) => `Vendor master: ${en(vendors)} vendor${vendors === 1 ? '' : 's'}, ${en(contracts)} contract${contracts === 1 ? '' : 's'}`;

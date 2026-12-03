/**
 * status-board core, no DOM (order 104): GET /api/status as table rows, in the page language.
 * The state is said in words (not by colour alone). Unit tests: test/status-board.test.mjs.
 */

/**
 * the rows the board reserves before /api/status answers (order 175): one per check of the
 * Worker's probe list (tools/workers/dbg-edge/src/status.js CHECKS; test/status-board-rows.test.mjs
 * keeps them in step), so the first answer does not move the page (CLS 0.411 before)
 */
export const STATUS_ROWS = 14;

const LABELS = {
  en: {
    up: 'Up', down: 'Down', unknown: 'No run yet', of: 'of', checks: 'checks up', checked: 'checked', every: 'every {n} minutes', dark: 'Dark site', off: 'off', on: 'on', since: 'since', brands: { dbg: 'Deutsche Börse Group', eurex: 'Eurex' },
  },
  de: {
    up: 'In Betrieb', down: 'Gestört', unknown: 'Noch nicht geprüft', of: 'von', checks: 'Prüfungen in Betrieb', checked: 'geprüft', every: 'alle {n} Minuten', dark: 'Dark Site', off: 'aus', on: 'an', since: 'seit', brands: { dbg: 'Deutsche Börse Group', eurex: 'Eurex' },
  },
};
const isGerman = (lang) => String(lang || '').toLowerCase().startsWith('de');
export const labels = (lang) => (isGerman(lang) ? LABELS.de : LABELS.en);

const when = (iso, lang) => new Intl.DateTimeFormat(isGerman(lang) ? 'de-DE' : 'en-GB', isGerman(lang)
  ? {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Berlin',
  }
  : {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Berlin',
  }).format(new Date(iso));

/** { rows, summary, darksite, stale } for the table */
export function statusView(body, lang = 'en') {
  const t = labels(lang);
  const nf = (opts) => new Intl.NumberFormat(isGerman(lang) ? 'de-DE' : 'en-GB', opts);
  const ms = (v) => (v === null || v === undefined ? '–' : `${nf().format(v)} ms`);
  const rows = (body?.checks || []).map((c) => {
    let state = 'unknown';
    if (c.up === true) state = 'up';
    else if (c.up === false) state = 'down';
    return {
      id: c.id,
      name: c.name,
      state,
      label: t[state],
      uptime: c.uptime24h === null || c.uptime24h === undefined ? '–' : `${nf({ maximumFractionDigits: 1 }).format(c.uptime24h)} %`,
      p50: ms(c.p50Ms),
      p95: ms(c.p95Ms),
      lastFailure: c.lastFailure ? `${when(c.lastFailure.at, lang)}: ${c.lastFailure.reason}` : '–',
    };
  });
  const up = rows.filter((r) => r.state === 'up').length;
  const checked = body?.checkedAt ? ` · ${t.checked} ${when(body.checkedAt, lang)} (${t.every.replace('{n}', body.everyMinutes || 5)})` : '';
  const dark = Object.entries(body?.darksite || {}).map(([brand, s]) => {
    let state = t.off;
    if (s.on) state = s.since ? `${t.on} ${t.since} ${when(s.since, lang)}` : t.on;
    return `${t.brands[brand] || brand} ${state}`;
  });
  return {
    rows,
    summary: `${up} ${t.of} ${rows.length} ${t.checks}${checked}`,
    darksite: dark.length ? `${t.dark}: ${dark.join(', ')}` : '',
    stale: body ? body.fresh === false : true,
  };
}

/**
 * order 145: the line under the table naming the commit the Worker runs (GET /api/version):
 * "Running commit de07b30, deployed 2 Dec, 11:22 (run 46830000001)"
 */
export function versionText(version, lang = 'en') {
  const de = isGerman(lang);
  if (!version?.shortCommit) return de ? 'Laufende Version unbekannt' : 'Running version unknown';
  const at = version.deployedAt ? `, ${de ? 'ausgeliefert am' : 'deployed'} ${when(version.deployedAt, lang)}` : '';
  const run = version.runId ? ` (${de ? 'Lauf' : 'run'} ${version.runId})` : '';
  return `${de ? 'Läuft mit Commit' : 'Running commit'} ${version.shortCommit}${at}${run}`;
}

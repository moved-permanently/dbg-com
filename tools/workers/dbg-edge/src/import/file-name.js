/**
 * The Import Center's file names (order 161): HHMMSS_<plan number>_<name>.<ext>, for example
 * 072122_367_iproduct.csv; a suspension file adds _<yymmdd>_<n> to the name
 * (193730_394_Web_Sus_Announcement_260917_12.xls). The plan number routes a dropped file to its
 * plan. Since order 209 a plan may also carry a file-name pattern (parseNamePattern below).
 * Tests: test/import-connectors.test.mjs, test/import-name-patterns.test.mjs.
 */

const NAME = /^(\d{2})(\d{2})(\d{2})_(\d{1,6})_([^\\/]+)\.([A-Za-z0-9]{1,8})$/;

/** { time 'HH:MM:SS', number, name, ext (lowercase), date ('YYYY-MM-DD' or null), seq }, or null */
export function fileNameParts(fileName) {
  const m = NAME.exec(String(fileName || ''));
  if (!m) return null;
  const [, hh, mm, ss, number, base, ext] = m;
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59) return null;
  if (!base.replace(/_/g, '')) return null;
  let name = base;
  let date = null;
  let seq = null;
  const sus = /^(.+)_(\d{2})(\d{2})(\d{2})_(\d{1,4})$/.exec(base);
  const month = sus ? Number(sus[3]) : 0;
  const dayOf = sus ? Number(sus[4]) : 0;
  if (sus && month >= 1 && month <= 12 && dayOf >= 1 && dayOf <= 31) {
    [, name] = sus;
    date = `20${sus[2]}-${sus[3]}-${sus[4]}`;
    seq = Number(sus[5]);
  }
  return {
    time: `${hh}:${mm}:${ss}`, number: Number(number), name, ext: ext.toLowerCase(), date, seq,
  };
}

/**
 * order 209: a plan's file-name pattern (the sheet's column "pattern"), for files whose names carry
 * no plan number, like a host print report sr<YYYYMMDD>.txt: literal text (letters in any case),
 * <YYYYMMDD> or <YYMMDD> (the business date, at most one), <HHMMSS> and * (any text). The whole
 * name must match; a date must be a real day.
 */
const PLACEHOLDERS = {
  '<YYYYMMDD>': { re: '(\\d{4})(\\d{2})(\\d{2})', date: 'long' },
  '<YYMMDD>': { re: '(\\d{2})(\\d{2})(\\d{2})', date: 'short' },
  '<HHMMSS>': { re: '(\\d{2})(\\d{2})(\\d{2})', time: true },
  '*': { re: '(.*?)' },
};
const PIECES = /<[^<>]*>|\*|[^<*]+/g;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** { pattern } (trimmed), {} when empty, or { error } */
export function parseNamePattern(text) {
  const pattern = String(text ?? '').trim();
  if (!pattern) return {};
  if (/[\\/]/.test(pattern)) return { error: 'the file-name pattern is a name, not a path (no / or \\)' };
  const pieces = pattern.match(PIECES) || [];
  const unknown = pieces.find((p) => p.startsWith('<') && !PLACEHOLDERS[p]);
  if (unknown) return { error: `the file-name pattern has ${unknown}; known: <YYYYMMDD>, <YYMMDD>, <HHMMSS> and *` };
  if (pieces.filter((p) => PLACEHOLDERS[p]?.date).length > 1) return { error: 'the file-name pattern may hold one date only' };
  if (!pieces.some((p) => !PLACEHOLDERS[p])) return { error: 'the file-name pattern needs some literal text' };
  return { pattern };
}

const realDay = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** { date ('YYYY-MM-DD' or null), time ('HH:MM:SS' or null) } when the name matches, else null */
export function matchNamePattern(pattern, name) {
  if (!pattern || parseNamePattern(pattern).error) return null;
  const pieces = pattern.match(PIECES) || [];
  const m = new RegExp(`^${pieces.map((p) => PLACEHOLDERS[p]?.re || escape(p)).join('')}$`, 'i').exec(String(name || ''));
  if (!m) return null;
  let i = 1;
  let date = null;
  let time = null;
  for (let k = 0; k < pieces.length; k += 1) {
    const ph = PLACEHOLDERS[pieces[k]];
    if (ph?.date) {
      const y = ph.date === 'long' ? Number(m[i]) : 2000 + Number(m[i]);
      const [mo, d] = [Number(m[i + 1]), Number(m[i + 2])];
      if (!realDay(y, mo, d)) return null;
      date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      i += 3;
    } else if (ph?.time) {
      const [h, mi, s] = [m[i], m[i + 1], m[i + 2]];
      if (Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return null;
      time = `${h}:${mi}:${s}`;
      i += 3;
    } else if (ph) i += 1;
  }
  return { date, time };
}

/**
 * the plan a name routes to by pattern (order 209): { plan, parts } for exactly one plan (no
 * error) whose pattern matches, { ambiguous: [plan names], matches } for more, null for none.
 * parts as fileNameParts gives them, with the plan's number and the pattern.
 */
export function patternRoute(plans, name) {
  const matches = (plans || []).filter((p) => p.pattern && !p.error)
    .map((p) => ({ plan: p, hit: matchNamePattern(p.pattern, name) }))
    .filter((x) => x.hit);
  if (!matches.length) return null;
  if (matches.length > 1) {
    return { ambiguous: matches.map((x) => x.plan.plan), matches: matches.map((x) => x.plan) };
  }
  const [{ plan, hit }] = matches;
  const dot = String(name).lastIndexOf('.');
  return {
    plan,
    parts: {
      time: hit.time,
      number: plan.number,
      name: dot > 0 ? name.slice(0, dot) : name,
      ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : '',
      date: hit.date,
      seq: null,
      pattern: plan.pattern,
    },
  };
}

/**
 * The daily trading-volume pages of dbg-eurex (order 209), from the imported "Trading Quantities"
 * reports (trading-report.js): one page per business date and language, and one overview per
 * language with the newest report and every business date. They sit under www's daily trading
 * statistics: www lists them at /ex-en/data/statistics/trading-statistics, its German twin is
 * /ex-de/marktdaten/statistik/handelsstatistik (a page of dbg-eurex's own, never written here).
 *
 * Each page shows its report's business date in its title and first line, never "today"; the
 * overview shows the newest business date imported (never an older report as the newest), with
 * the header totals, the product groups with their call/put ratio and the top futures and options
 * products by volume. A report marked Testdaten says so on its pages. Tests:
 * test/trading-volumes.test.mjs.
 */

export const TRADING_PATHS = {
  en: '/ex-en/data/statistics/trading-statistics/daily-trading-volumes',
  de: '/ex-de/marktdaten/statistik/handelsstatistik/taegliche-handelsvolumen',
};
const SHARE_IMAGE = '/default-meta-image.png';

/** the page of a business date ('YYYY-MM-DD') in a language */
export const tradingPagePath = (date, lang) => `${TRADING_PATHS[lang === 'de' ? 'de' : 'en']}/${date}`;

const realDay = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s;
};

/** 'overview' | 'day' for a path of these pages, else null */
export function tradingVolumeKind(path) {
  const p = String(path || '');
  const base = Object.values(TRADING_PATHS).find((b) => p === b || p.startsWith(`${b}/`));
  if (!base) return null;
  if (p === base) return 'overview';
  const rest = p.slice(base.length + 1);
  return realDay(rest) ? 'day' : null;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const block = (name, rows) => `<div class="${name}">${rows.map((cells) => `<div>${cells.map((c) => `<div>${c}</div>`).join('')}</div>`).join('')}</div>`;
const locale = (lang) => (lang === 'de' ? 'de-DE' : 'en-GB');
const num = (v, lang, digits = 0) => (v === null || v === undefined ? '–'
  : new Intl.NumberFormat(locale(lang), {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(v));
const day = (date, lang, weekday = false) => new Intl.DateTimeFormat(locale(lang), {
  timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', ...(weekday ? { weekday: 'long' } : {}),
}).format(new Date(`${date}T12:00:00Z`));
const stamp = (at, lang) => new Intl.DateTimeFormat(locale(lang), {
  timeZone: 'Europe/Berlin', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
}).format(new Date(at));

const WORDS = {
  en: {
    title: 'Daily trading volumes',
    overview: 'Daily trading volumes at Eurex',
    business: 'Business date',
    newest: 'Newest report: business date',
    totals: 'Contracts traded',
    calls: 'Options, calls',
    puts: 'Options, puts',
    options: 'Options in total',
    futures: 'Futures in total',
    contracts: 'Total contracts',
    series: 'Series',
    groups: 'Product groups',
    group: 'Product group',
    volume: 'Volume',
    call: 'Call',
    put: 'Put',
    ratio: 'Call/put ratio',
    oi: 'Open interest',
    trades: 'Trades',
    product: 'Product',
    topFutures: 'Futures products with the highest volume',
    topOptions: 'Options products with the highest volume',
    all: 'All business dates',
    other: 'Deutsche Fassung',
    back: 'All daily trading volumes',
    source: (file, at) => `Source: Eurex report "Trading Quantities" (file ${esc(file)}), imported on ${esc(at)}.`,
    testdata: 'Testdaten: this report was built for the showcase from public futures figures, with invented numbers for the rest.',
    description: (d) => `Contracts traded at Eurex on ${d}: options and futures in total, product groups and the most traded products.`,
  },
  de: {
    title: 'Tägliche Handelsvolumen',
    overview: 'Tägliche Handelsvolumen an der Eurex',
    business: 'Handelstag',
    newest: 'Neuester Bericht: Handelstag',
    totals: 'Gehandelte Kontrakte',
    calls: 'Optionen, Calls',
    puts: 'Optionen, Puts',
    options: 'Optionen gesamt',
    futures: 'Futures gesamt',
    contracts: 'Kontrakte gesamt',
    series: 'Serien',
    groups: 'Produktgruppen',
    group: 'Produktgruppe',
    volume: 'Volumen',
    call: 'Call',
    put: 'Put',
    ratio: 'Call/Put-Verhältnis',
    oi: 'Open Interest',
    trades: 'Abschlüsse',
    product: 'Produkt',
    topFutures: 'Futures-Produkte mit dem höchsten Volumen',
    topOptions: 'Optionsprodukte mit dem höchsten Volumen',
    all: 'Alle Handelstage',
    other: 'English version',
    back: 'Alle täglichen Handelsvolumen',
    source: (file, at) => `Quelle: Eurex-Bericht „Trading Quantities“ (Datei ${esc(file)}), importiert am ${esc(at)}.`,
    testdata: 'Testdaten: Dieser Bericht wurde für den Showcase aus öffentlichen Futures-Zahlen gebaut, der Rest mit erfundenen Zahlen.',
    description: (d) => `An der Eurex am ${d} gehandelte Kontrakte: Optionen und Futures gesamt, Produktgruppen und die meistgehandelten Produkte.`,
  },
};

function figures(s, lang) {
  const w = WORDS[lang];
  const h = s.header;
  const totals = block('table', [
    [w.totals, w.contracts],
    [w.calls, num(h.calls, lang)],
    [w.puts, num(h.puts, lang)],
    [w.options, num(h.options, lang)],
    [w.futures, num(h.futures, lang)],
    [`<strong>${w.contracts}</strong>`, `<strong>${num(h.contracts, lang)}</strong>`],
    [w.series, num(h.series, lang)],
  ]);
  const groups = block('table', [
    [w.group, `${w.volume} ${w.call}`, `${w.volume} ${w.put}`, w.volume, w.ratio, w.oi],
    ...s.groups.map((g) => [esc(g.group), num(g.volumeCall, lang), num(g.volumePut, lang),
      num(g.volumeSum, lang),
      num(g.ratio, lang, 2), num(g.oiSum, lang)]),
  ]);
  const fut = block('table', [
    [w.product, w.volume, w.oi, w.trades],
    ...s.topFutures.map((f) => [esc(f.product), num(f.volume, lang), num(f.oi, lang),
      num(f.trades, lang)]),
  ]);
  const opt = block('table', [
    [w.product, `${w.volume} ${w.call}`, `${w.volume} ${w.put}`, w.volume, w.oi],
    ...s.topOptions.map((o) => [esc(o.product), num(o.volumeCall, lang), num(o.volumePut, lang),
      num(o.volume, lang), num(o.oi, lang)]),
  ]);
  return [
    `<h2>${w.totals}</h2>`, totals,
    `<h2>${w.groups}</h2>`, groups,
    `<h2>${w.topFutures}</h2>`, fut,
    `<h2>${w.topOptions}</h2>`, opt,
  ].join('\n');
}

const doc = (title, sections) => `<!DOCTYPE html>
<html><head><title>${esc(title)}</title></head><body><header></header><main>
${sections.map((x) => `<div>${x}</div>`).join('\n')}
</main><footer></footer></body></html>`;
const meta = (title, description) => block('metadata', [['Image', SHARE_IMAGE], ['Theme', 'eurex'], ['Title', esc(title)], ['Description', esc(description)]]);

/**
 * the page of one report (tradingSummary) in a language: { path, title, description, html };
 * `file` and `at` (ISO) say where it came from and when it was imported
 */
export function tradingDayPage(s, lang, { file, at }) {
  const l = lang === 'de' ? 'de' : 'en';
  const w = WORDS[l];
  const other = l === 'de' ? 'en' : 'de';
  const title = `${w.title}: ${day(s.date, l)}`;
  const description = w.description(day(s.date, l));
  const html = doc(title, [[
    `<p><a href="${TRADING_PATHS[l]}">${w.back}</a></p>`,
    `<h1>${esc(title)}</h1>`,
    `<p><strong>${w.business}: ${day(s.date, l, true)}</strong></p>`,
    s.testdata ? `<p><em>${w.testdata}</em></p>` : '',
    figures(s, l),
    `<p>${w.source(file, stamp(at, l))}</p>`,
    `<p><a href="${tradingPagePath(s.date, other)}" lang="${other}">${w.other}</a></p>`,
    meta(title, description),
  ].filter(Boolean).join('\n')]);
  return {
    path: tradingPagePath(s.date, l), title, description, html,
  };
}

/**
 * the overview in a language: the newest report (tradingSummary; it must be the newest of
 * `dates`) and every business date, newest first: { path, title, description, html }
 */
export function tradingOverviewPage(newest, dates, lang, { file = null, at = null } = {}) {
  const l = lang === 'de' ? 'de' : 'en';
  const w = WORDS[l];
  const other = l === 'de' ? 'en' : 'de';
  const sorted = [...new Set(dates)].sort().reverse();
  if (sorted[0] && sorted[0] > newest.date) throw new Error(`the overview shows the newest report (${sorted[0]}), not ${newest.date}`);
  const title = w.overview;
  const description = w.description(day(newest.date, l));
  const list = `<ul>${sorted.map((d) => `<li><a href="${tradingPagePath(d, l)}">${day(d, l, true)}</a> (${d})</li>`).join('')}</ul>`;
  const html = doc(title, [[
    `<h1>${esc(title)}</h1>`,
    `<p><strong>${w.newest} ${day(newest.date, l, true)}</strong> (${newest.date})</p>`,
    newest.testdata ? `<p><em>${w.testdata}</em></p>` : '',
    figures(newest, l),
    file && at ? `<p>${w.source(file, stamp(at, l))}</p>` : '',
    `<h2>${w.all}</h2>`,
    list,
    `<p><a href="${TRADING_PATHS[other]}" lang="${other}">${w.other}</a></p>`,
    meta(title, description),
  ].filter(Boolean).join('\n')]);
  return {
    path: TRADING_PATHS[l], title, description, html,
  };
}

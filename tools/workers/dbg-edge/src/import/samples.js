/**
 * Demo feed items for the import when a request brings none: fictitious issuers and figures,
 * so nothing can be mistaken for a real announcement.
 */
const ISSUERS = [
  {
    issuer: 'Mainufer Solar AG',
    isin: 'QZ000DEMO017',
    wkn: 'DEMO01',
    headline: 'Mainufer Solar AG hebt Umsatzprognose für das Geschäftsjahr 2026 an',
    paragraphs: [
      'Der Vorstand der Mainufer Solar AG hat heute beschlossen, die Umsatzprognose für das Geschäftsjahr 2026 auf 410 bis 430 Mio. EUR anzuheben (bisher 360 bis 380 Mio. EUR).',
      'Grund sind Aufträge aus dem Speichergeschäft, die früher als geplant abgerechnet werden. Die Prognose für das operative Ergebnis bleibt unverändert.',
    ],
  },
  {
    issuer: 'Taunus Logistik SE',
    isin: 'QZ000DEMO025',
    wkn: 'DEMO02',
    headline: 'Taunus Logistik SE beschließt Aktienrückkauf über bis zu 50 Mio. EUR',
    paragraphs: [
      'Der Vorstand der Taunus Logistik SE hat mit Zustimmung des Aufsichtsrats beschlossen, eigene Aktien im Wert von bis zu 50 Mio. EUR über die Börse zurückzukaufen.',
      'Der Rückkauf beginnt am nächsten Handelstag und endet spätestens nach sechs Monaten. Die erworbenen Aktien sollen eingezogen werden.',
    ],
  },
  {
    issuer: 'Nordend Pharma AG',
    isin: 'QZ000DEMO033',
    wkn: 'DEMO03',
    headline: 'Nordend Pharma AG erhält europäische Zulassung für Wirkstoff NP-17',
    paragraphs: [
      'Die Europäische Kommission hat den Wirkstoff NP-17 der Nordend Pharma AG zur Behandlung chronischer Migräne zugelassen.',
      'Die Gesellschaft erwartet erste Umsätze im zweiten Quartal 2027 und prüft eine Anpassung ihrer Mittelfristplanung.',
    ],
  },
];

/** One of the issuers, changing every second, dated now. */
export function sampleEqs(now = new Date()) {
  const item = ISSUERS[Math.floor(now.getTime() / 1000) % ISSUERS.length];
  return { type: 'ad-hoc', ...item, date: now.toISOString() };
}

const SECTIONS = [
  ['Gehandelte Kontrakte Eurex Exchange (Mio.)', [['Indexderivate', 55], ['Zinsderivate', 95], ['Aktienderivate', 24]]],
  ['OTC Clearing (Mrd. EUR)', [['Ausstehendes Nominalvolumen', 60000], ['Durchschnittliches Tagesvolumen', 480]]],
  ['Eurex Repo (Mrd. EUR)', [['Laufzeitbereinigtes Volumen', 520], ['GC Pooling', 280]]],
];

/** Figures for a month as CSV, the same for the same month (a small seeded spread). */
export function sampleFiguresCsv(month) {
  let seed = [...month].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7);
  const next = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const lines = ['section,label,current,previous'];
  SECTIONS.forEach(([section, rows]) => rows.forEach(([label, base]) => {
    const previous = base * (0.85 + next() * 0.2);
    const current = previous * (0.95 + next() * 0.5);
    const digits = base >= 1000 ? 0 : 1;
    lines.push(`"${section}","${label}",${current.toFixed(digits)},${previous.toFixed(digits)}`);
  }));
  return `${lines.join('\n')}\n`;
}

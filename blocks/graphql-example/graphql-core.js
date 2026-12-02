/**
 * The pure parts of the graphql-example block (order 84): the request it sends to /api/graphql,
 * the same query as a GET address, the authored query text, the answer as indented JSON and the
 * labels in the page language. Unit tests: test/graphql-example.test.mjs.
 */

const LABELS = {
  de: {
    query: 'Abfrage',
    answer: 'Live-Antwort',
    run: 'Erneut ausführen',
    get: 'Als GET-Adresse öffnen',
    loading: 'Abfrage läuft …',
    took: 'Antwort in {ms} ms (HTTP {status})',
    cost: ', Kosten {cost}',
    failed: 'Keine Antwort: {message}',
    more: '… {n} weitere Zeilen',
    example: 'Beispiel {n}',
  },
  en: {
    query: 'Query',
    answer: 'Live answer',
    run: 'Run again',
    get: 'Open as a GET address',
    loading: 'Running the query …',
    took: 'Answer in {ms} ms (HTTP {status})',
    cost: ', cost {cost}',
    failed: 'No answer: {message}',
    more: '… {n} more lines',
    example: 'Example {n}',
  },
};

const isGerman = (lang) => String(lang || '').toLowerCase().startsWith('de');

/** a label in the page language, with {name} placeholders filled from vars */
export function label(key, lang, vars = {}) {
  const text = LABELS[isGerman(lang) ? 'de' : 'en'][key];
  if (text === undefined) return key;
  return text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all));
}

export const GRAPHQL_PATH = '/api/graphql';

/** the POST the block sends: { query } as JSON */
export function graphqlRequest(query) {
  return {
    path: GRAPHQL_PATH,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query }),
    },
  };
}

/** the same query as a GET address (cacheable, for a link) */
export function getPath(query) {
  return `${GRAPHQL_PATH}?${new URLSearchParams({ query })}`;
}

/** the authored query without blank lines around it; the common indentation removed */
export function cleanQuery(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const indents = lines.filter((l) => l.trim()).map((l) => l.match(/^[ \t]*/)[0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(cut).trimEnd()).join('\n');
}

/** the answer as indented JSON, cut after maxLines (more: how many lines were left out) */
export function formatAnswer(body, maxLines = 40) {
  const lines = JSON.stringify(body, null, 2).split('\n');
  if (lines.length <= maxLines) return { text: lines.join('\n'), more: 0 };
  return { text: lines.slice(0, maxLines).join('\n'), more: lines.length - maxLines };
}

/** the cost a GraphQL answer counted (x-rate-limit: "graphql; cost=11; counted"), or null */
export const rateCost = (header) => {
  const m = /cost=(\d+)/.exec(header || '');
  return m ? Number(m[1]) : null;
};

/**
 * 'Answer in 124 ms (HTTP 200), cost 11' / 'Antwort in 124 ms (HTTP 200), Kosten 11'; the cost
 * (order 122) only when the answer names it
 */
export function timingLine(ms, status, lang, cost = null) {
  const nf = new Intl.NumberFormat(isGerman(lang) ? 'de-DE' : 'en-GB');
  const took = label('took', lang, { ms: nf.format(Math.round(ms)), status });
  return cost === null || cost === undefined ? took : `${took}${label('cost', lang, { cost })}`;
}

/**
 * The pure parts of the api-index block (order 122): the endpoints of /api/openapi.json grouped
 * by tag, a working example address for each GET, descriptions split into text and code spans,
 * and the labels in the page language. Unit tests: test/api-index.test.mjs.
 */

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head'];

const LABELS = {
  en: {
    endpoints: '{n} endpoints in {groups} groups',
    source: 'Read from {url} (version {version}) when this page loaded.',
    try: 'Try it',
    parameters: 'Parameters',
    name: 'Name',
    in: 'In',
    required: 'Required',
    description: 'Description',
    example: 'Example',
    yes: 'yes',
    no: 'no',
    none: 'No parameters.',
    loading: 'Reading the API description …',
    failed: 'The API description did not load: {message}',
  },
  de: {
    endpoints: '{n} Endpunkte in {groups} Gruppen',
    source: 'Gelesen aus {url} (Version {version}) beim Laden dieser Seite.',
    try: 'Ausprobieren',
    parameters: 'Parameter',
    name: 'Name',
    in: 'Ort',
    required: 'Pflicht',
    description: 'Beschreibung',
    example: 'Beispiel',
    yes: 'ja',
    no: 'nein',
    none: 'Keine Parameter.',
    loading: 'Die API-Beschreibung wird gelesen …',
    failed: 'Die API-Beschreibung wurde nicht geladen: {message}',
  },
};

/** a label in the page language, {name} placeholders filled from vars */
export function label(key, lang, vars = {}) {
  const set = String(lang || '').toLowerCase().startsWith('de') ? LABELS.de : LABELS.en;
  const text = set[key];
  if (text === undefined) return key;
  return text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all));
}

/**
 * an example address: path parameters from their examples (a path with slashes stays readable),
 * then the operation's x-example query, else its required query parameters (lists repeated)
 */
export function exampleHref(path, parameters = [], xExample = null) {
  const filled = String(path).replace(/\{(\w+)\}/g, (all, name) => {
    const p = parameters.find((x) => x.in === 'path' && x.name === name);
    if (!p || p.example === undefined) return all;
    return String(p.example).split('/').map(encodeURIComponent).join('/');
  });
  if (xExample) return `${filled}?${String(xExample).replace(/^\?/, '')}`;
  const query = new URLSearchParams();
  parameters.filter((p) => p.in === 'query' && p.required && p.example !== undefined).forEach((p) => {
    const values = Array.isArray(p.example) ? p.example : [p.example];
    values.forEach((v) => query.append(p.name, String(v)));
  });
  const q = query.toString();
  return q ? `${filled}?${q}` : filled;
}

/**
 * the endpoints grouped by their first tag, in the order of spec.tags:
 * [{ tag, description, endpoints }]
 */
export function endpointGroups(spec) {
  const tags = (spec?.tags || []).map((t) => t.name);
  const groups = new Map();
  Object.entries(spec?.paths || {}).forEach(([path, ops]) => {
    Object.entries(ops || {}).filter(([m]) => METHODS.includes(m)).forEach(([m, op]) => {
      const tag = op.tags?.[0] || 'other';
      const parameters = (op.parameters || []).map((p) => ({
        name: p.name,
        in: p.in,
        required: Boolean(p.required),
        description: p.description || '',
        example: p.example ?? null,
      }));
      const method = m.toUpperCase();
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push({
        method,
        path,
        operationId: op.operationId || null,
        summary: op.summary || '',
        description: op.description || '',
        parameters,
        example: method === 'GET' ? exampleHref(path, op.parameters || [], op['x-example'] || null) : null,
      });
    });
  });
  const order = [...tags, ...[...groups.keys()].filter((t) => !tags.includes(t))];
  return order.filter((t) => groups.has(t)).map((tag) => ({
    tag,
    description: spec.tags?.find((t) => t.name === tag)?.description || '',
    endpoints: groups.get(tag),
  }));
}

/** a description as text and code parts (`code`); nothing becomes HTML */
export function inlineParts(text) {
  const parts = [];
  const re = /`([^`]+)`/g;
  let at = 0;
  let m = re.exec(text || '');
  while (m) {
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ code: m[1] });
    at = re.lastIndex;
    m = re.exec(text);
  }
  if (text && at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

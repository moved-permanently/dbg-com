/**
 * A small, read-only GraphQL engine for /api/graphql (order 84): no dependencies (the Worker is
 * deployed without npm install). It parses queries (variables, aliases, arguments, fragments,
 * inline fragments, @include/@skip), validates them against TYPES (graphql-schema.js) before
 * anything runs, enforces LIMITS (length, depth, root fields, cost), executes the root fields
 * through their resolvers, and answers introspection (__schema, __type, __typename).
 * Unit tests: test/dbg-edge-graphql.test.mjs.
 */
// the parser, validation and execution recurse into each other, and GraphQL names its meta fields
// with two underscores (__typename, __schema, __type)
/* eslint-disable no-use-before-define, no-underscore-dangle */
import { TYPES } from './graphql-schema.js';

export const LIMITS = {
  length: 8000, depth: 6, rootFields: 5, cost: 500,
};
const SCALARS = ['String', 'Int', 'Float', 'Boolean', 'ID'];

class GraphQLError extends Error {
  constructor(message, extra = {}) {
    super(message);
    Object.assign(this, extra);
  }
}

/* ---------- parsing ---------- */

const PUNCT = /^(\.\.\.|[!$():=@[\]{}|&])/;

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/[\s,\uFEFF]/.test(c)) { i += 1; } else if (c === '#') {
      while (i < src.length && src[i] !== '\n') i += 1;
    } else if (src.startsWith('"""', i)) {
      const end = src.indexOf('"""', i + 3);
      if (end < 0) throw new GraphQLError('Syntax Error: unterminated block string');
      tokens.push({ t: 'string', v: src.slice(i + 3, end) });
      i = end + 3;
    } else if (c === '"') {
      let j = i + 1;
      let v = '';
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\n') throw new GraphQLError('Syntax Error: unterminated string');
        if (src[j] === '\\') {
          const e = src[j + 1];
          if (e === 'u') { v += String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16)); j += 6; } else {
            v += {
              n: '\n', t: '\t', r: '\r', b: '\b', f: '\f',
            }[e] ?? e;
            j += 2;
          }
        } else { v += src[j]; j += 1; }
      }
      if (src[j] !== '"') throw new GraphQLError('Syntax Error: unterminated string');
      tokens.push({ t: 'string', v });
      i = j + 1;
    } else if (PUNCT.test(src.slice(i))) {
      const p = PUNCT.exec(src.slice(i))[1];
      tokens.push({ t: 'punct', v: p });
      i += p.length;
    } else if (/[-0-9]/.test(c)) {
      const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(src.slice(i));
      if (!m) throw new GraphQLError(`Syntax Error: unexpected "${c}"`);
      tokens.push({ t: m[2] || m[3] ? 'float' : 'int', v: Number(m[0]) });
      i += m[0].length;
    } else if (/[_A-Za-z]/.test(c)) {
      const m = /^[_A-Za-z][_0-9A-Za-z]*/.exec(src.slice(i));
      tokens.push({ t: 'name', v: m[0] });
      i += m[0].length;
    } else throw new GraphQLError(`Syntax Error: unexpected "${c}"`);
  }
  return tokens;
}

/** the document: { operations: [{ operation, name, variables, selections }], fragments } */
export function parse(source) {
  const tokens = tokenize(String(source || ''));
  let pos = 0;
  const peek = (v) => tokens[pos] && (v === undefined || tokens[pos].v === v) && tokens[pos];
  const fail = (what) => {
    const at = tokens[pos];
    throw new GraphQLError(`Syntax Error: expected ${what}, found ${at ? `"${at.v}"` : 'the end'}`);
  };
  const expect = (v) => { if (!peek(v) || tokens[pos].t === 'string') fail(`"${v}"`); pos += 1; };
  const name = () => { if (!tokens[pos] || tokens[pos].t !== 'name') fail('a name'); pos += 1; return tokens[pos - 1].v; };
  const type = () => {
    let s;
    if (peek('[')) { pos += 1; s = `[${type()}]`; expect(']'); } else s = name();
    if (peek('!')) { pos += 1; s += '!'; }
    return s;
  };
  const value = (constant = false) => {
    const tk = tokens[pos];
    if (!tk) fail('a value');
    if (tk.t === 'punct' && tk.v === '$' && !constant) { pos += 1; return { variable: name() }; }
    if (tk.t === 'punct' && tk.v === '[') {
      pos += 1;
      const list = [];
      while (!peek(']')) list.push(value(constant));
      pos += 1;
      return { list };
    }
    if (tk.t === 'punct' && tk.v === '{') {
      pos += 1;
      const fields = {};
      while (!peek('}')) { const k = name(); expect(':'); fields[k] = value(constant); }
      pos += 1;
      return { fields };
    }
    pos += 1;
    if (tk.t === 'string' || tk.t === 'int' || tk.t === 'float') return tk.v;
    if (tk.t === 'name') {
      if (tk.v === 'true') return true;
      if (tk.v === 'false') return false;
      if (tk.v === 'null') return null;
      return { enum: tk.v };
    }
    pos -= 1;
    return fail('a value');
  };
  const args = () => {
    const out = {};
    if (!peek('(')) return out;
    pos += 1;
    while (!peek(')')) { const k = name(); expect(':'); out[k] = value(); }
    pos += 1;
    return out;
  };
  const directives = () => {
    const out = [];
    while (peek('@')) { pos += 1; out.push({ name: name(), args: args() }); }
    return out;
  };
  function selectionSet() {
    expect('{');
    const out = [];
    while (!peek('}')) {
      if (!tokens[pos]) fail('"}"');
      if (peek('...')) {
        pos += 1;
        if (peek('on') || peek('{') || peek('@')) {
          let typeCondition = null;
          if (peek('on')) { pos += 1; typeCondition = name(); }
          out.push({
            kind: 'inline', typeCondition, directives: directives(), selections: selectionSet(),
          });
        } else out.push({ kind: 'spread', name: name(), directives: directives() });
      } else {
        let alias = name();
        let field = alias;
        if (peek(':')) { pos += 1; field = name(); } else alias = null;
        out.push({
          kind: 'field', alias, name: field, args: args(), directives: directives(), selections: peek('{') ? selectionSet() : null,
        });
      }
    }
    pos += 1;
    return out;
  }
  const doc = { operations: [], fragments: {} };
  if (!tokens.length) throw new GraphQLError('Syntax Error: the query is empty');
  while (pos < tokens.length) {
    if (peek('{')) {
      doc.operations.push({
        operation: 'query', name: null, variables: [], selections: selectionSet(),
      });
    } else if (peek('fragment')) {
      pos += 1;
      const n = name();
      expect('on');
      const typeCondition = name();
      directives();
      doc.fragments[n] = { typeCondition, selections: selectionSet() };
    } else if (['query', 'mutation', 'subscription'].includes(tokens[pos].v)) {
      const operation = tokens[pos].v;
      pos += 1;
      const n = peek() && tokens[pos].t === 'name' ? name() : null;
      const variables = [];
      if (peek('(')) {
        pos += 1;
        while (!peek(')')) {
          expect('$');
          const v = { name: name() };
          expect(':');
          v.type = type();
          if (peek('=')) { pos += 1; v.default = value(true); }
          variables.push(v);
        }
        pos += 1;
      }
      directives();
      doc.operations.push({
        operation, name: n, variables, selections: selectionSet(),
      });
    } else fail('a query or a fragment');
  }
  return doc;
}

/* ---------- types and values ---------- */

const named = (t) => t.replace(/[[\]!]/g, '');
const kindOf = (n) => (SCALARS.includes(n) ? 'SCALAR' : TYPES[n]?.kind);

/** a literal or variable (ast) as a JS value of type `t`; throws a message */
function coerce(ast, t, vars, where) {
  if (ast && typeof ast === 'object' && 'variable' in ast) {
    if (!(ast.variable in vars)) throw new GraphQLError(`Variable "$${ast.variable}" is not defined`);
    return coerceJson(vars[ast.variable], t, where);
  }
  if (t.endsWith('!')) {
    if (ast === null || ast === undefined) throw new GraphQLError(`${where} of type "${t}" must not be null`);
    return coerce(ast, t.slice(0, -1), vars, where);
  }
  if (ast === null || ast === undefined) return null;
  if (t.startsWith('[')) {
    const inner = t.slice(1, -1);
    return (ast.list || [ast]).map((x) => coerce(x, inner, vars, where));
  }
  if (TYPES[t]?.kind === 'ENUM') {
    const v = ast.enum;
    if (!TYPES[t].values.includes(v)) throw new GraphQLError(`${where} expects ${t} (one of ${TYPES[t].values.join(', ')})`);
    return v;
  }
  return scalar(ast, t, where);
}

function scalar(v, t, where) {
  const ok = {
    String: typeof v === 'string', ID: typeof v === 'string' || Number.isInteger(v), Int: Number.isInteger(v), Float: typeof v === 'number', Boolean: typeof v === 'boolean',
  }[t];
  if (!ok) throw new GraphQLError(`${where} expects ${t}`);
  return v;
}

function coerceJson(v, t, where) {
  if (t.endsWith('!')) {
    if (v === null || v === undefined) throw new GraphQLError(`${where} of type "${t}" must not be null`);
    return coerceJson(v, t.slice(0, -1), where);
  }
  if (v === null || v === undefined) return null;
  if (t.startsWith('[')) return (Array.isArray(v) ? v : [v]).map((x) => coerceJson(x, t.slice(1, -1), where));
  if (TYPES[t]?.kind === 'ENUM') {
    if (!TYPES[t].values.includes(v)) throw new GraphQLError(`${where} expects ${t} (one of ${TYPES[t].values.join(', ')})`);
    return v;
  }
  return scalar(v, t, where);
}

/* ---------- validation and limits ---------- */

const INTROSPECTION = ['__schema', '__type'];

function included(sel, vars) {
  return (sel.directives || []).every((d) => {
    if (!['include', 'skip'].includes(d.name)) throw new GraphQLError(`Unknown directive "@${d.name}"`);
    const v = coerce(d.args.if, 'Boolean!', vars, `Argument "if" of @${d.name}`);
    return d.name === 'include' ? v : !v;
  });
}

/** the fields of a selection set for `typeName`, fragments resolved (in order, with directives) */
function collect(typeName, selections, doc, vars, seen = new Set()) {
  const out = [];
  selections.forEach((s) => {
    if (!included(s, vars)) return;
    if (s.kind === 'field') { out.push(s); return; }
    const frag = s.kind === 'spread' ? doc.fragments[s.name] : s;
    if (!frag) throw new GraphQLError(`Unknown fragment "${s.name}"`);
    if (s.kind === 'spread') {
      if (seen.has(s.name)) throw new GraphQLError(`Fragment "${s.name}" spreads itself`);
      seen.add(s.name);
    }
    if (frag.typeCondition && frag.typeCondition !== typeName) {
      if (!TYPES[frag.typeCondition]) throw new GraphQLError(`Unknown type "${frag.typeCondition}"`);
      return;
    }
    out.push(...collect(typeName, frag.selections, doc, vars, seen));
  });
  return out;
}

/** coerced arguments of a field (defaults, required, max) */
function argsOf(field, def, vars, typeName) {
  const out = {};
  Object.keys(field.args).forEach((a) => {
    if (!def.args?.[a]) throw new GraphQLError(`Unknown argument "${a}" on field "${typeName}.${field.name}"`);
  });
  Object.entries(def.args || {}).forEach(([a, ad]) => {
    const where = `Argument "${a}" of "${typeName}.${field.name}"`;
    let v = a in field.args ? coerce(field.args[a], ad.type, vars, where) : undefined;
    if (v === undefined || v === null) v = ad.default ?? v;
    if ((v === undefined || v === null) && ad.type.endsWith('!')) throw new GraphQLError(`Argument "${a}" of type "${ad.type}" is required on "${typeName}.${field.name}"`);
    if (ad.max !== undefined && v > ad.max) throw new GraphQLError(`${where}: the limit is ${ad.max} (found ${v})`);
    if (ad.type.startsWith('Int') && v < 0) throw new GraphQLError(`${where} must not be negative`);
    out[a] = v ?? null;
  });
  return out;
}

function validate(typeName, selections, doc, vars, depth, root, state) {
  const fields = collect(typeName, selections, doc, vars);
  if (root) {
    const counted = fields.filter((f) => !INTROSPECTION.includes(f.name) && f.name !== '__typename');
    if (counted.length > LIMITS.rootFields) throw new GraphQLError(`At most ${LIMITS.rootFields} root fields per query (found ${counted.length})`);
  }
  if (depth > LIMITS.depth) throw new GraphQLError(`The query is nested deeper than ${LIMITS.depth} levels`);
  fields.forEach((f) => {
    if (f.name === '__typename') return;
    if (root && INTROSPECTION.includes(f.name)) return; // introspection: no depth or cost limit
    const def = TYPES[typeName].fields[f.name];
    if (!def) throw new GraphQLError(`Cannot query field "${f.name}" on type "${typeName}"`);
    const args = argsOf(f, def, vars, typeName);
    if (root) state.cost += 1 + (def.cost === 'limit' ? args.limit : 0);
    const n = named(def.type);
    const objectType = kindOf(n) === 'OBJECT';
    if (objectType && !f.selections) throw new GraphQLError(`Field "${f.name}" of type "${def.type}" must have a selection of subfields`);
    if (!objectType && f.selections) throw new GraphQLError(`Field "${f.name}" of type "${def.type}" has no subfields`);
    if (objectType) validate(n, f.selections, doc, vars, depth + 1, false, state);
  });
  if (root && state.cost > LIMITS.cost) throw new GraphQLError(`The query's cost ${state.cost} is above ${LIMITS.cost} (each root field 1 plus its limit)`);
}

/* ---------- introspection ---------- */

function typeRef(t) {
  if (t.endsWith('!')) return { kind: 'NON_NULL', name: null, ofType: typeRef(t.slice(0, -1)) };
  if (t.startsWith('[')) return { kind: 'LIST', name: null, ofType: typeRef(t.slice(1, -1)) };
  return fullType(t, true);
}

function fullType(n, ref = false) {
  const kind = kindOf(n);
  if (!kind) return null;
  const t = TYPES[n] || {};
  const base = {
    kind, name: n, description: t.description || null, ofType: null, specifiedByURL: null,
  };
  if (ref) return base;
  return {
    ...base,
    __typename: '__Type',
    fields: kind === 'OBJECT' ? Object.entries(t.fields).map(([fn, d]) => ({
      name: fn,
      description: d.description || null,
      args: Object.entries(d.args || {}).map(([an, ad]) => ({
        name: an, description: ad.description || null, type: typeRef(ad.type), defaultValue: ad.default === undefined ? null : JSON.stringify(ad.default).replace(/^"(.*)"$/, (m, v) => (TYPES[named(ad.type)]?.kind === 'ENUM' ? v : m)), isDeprecated: false, deprecationReason: null,
      })),
      type: typeRef(d.type),
      isDeprecated: false,
      deprecationReason: null,
    })) : null,
    interfaces: kind === 'OBJECT' ? [] : null,
    possibleTypes: null,
    enumValues: kind === 'ENUM' ? t.values.map((v) => ({
      name: v, description: null, isDeprecated: false, deprecationReason: null,
    })) : null,
    inputFields: null,
  };
}

const ifArg = {
  name: 'if', description: null, type: typeRef('Boolean!'), defaultValue: null, isDeprecated: false, deprecationReason: null,
};
const schemaObject = () => ({
  __typename: '__Schema',
  description: 'The read-only data API of the Deutsche Börse Group showcase.',
  queryType: fullType('Query'),
  mutationType: null,
  subscriptionType: null,
  types: [...Object.keys(TYPES), ...SCALARS].map((n) => fullType(n)),
  directives: ['include', 'skip'].map((name) => ({
    name, description: null, locations: ['FIELD', 'FRAGMENT_SPREAD', 'INLINE_FRAGMENT'], args: [ifArg], isRepeatable: false,
  })),
});

/** introspection objects are plain records: each field is the property of that name */
function loose(value, selections, doc, vars) {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map((v) => loose(v, selections, doc, vars));
  if (!selections || typeof value !== 'object') return value;
  const out = {};
  collect(value.kind ? '__Type' : '__Any', selections, doc, vars).forEach((f) => {
    const v = f.name === '__typename' ? (value.__typename || null) : value[f.name];
    out[f.alias || f.name] = loose(v === undefined ? null : v, f.selections, doc, vars);
  });
  return out;
}

/* ---------- execution ---------- */

function complete(value, t, field, doc, vars, path) {
  if (t.endsWith('!')) {
    const v = complete(value, t.slice(0, -1), field, doc, vars, path);
    if (v === null || v === undefined) throw new GraphQLError(`Cannot return null for non-nullable field "${field.name}"`, { path });
    return v;
  }
  if (value === null || value === undefined) return null;
  if (t.startsWith('[')) return value.map((v, i) => complete(v, t.slice(1, -1), field, doc, vars, [...path, i]));
  const n = named(t);
  if (kindOf(n) !== 'OBJECT') return value;
  const out = {};
  collect(n, field.selections, doc, vars).forEach((f) => {
    const key = f.alias || f.name;
    if (f.name === '__typename') { out[key] = n; return; }
    const def = TYPES[n].fields[f.name];
    out[key] = complete(value[f.name], def.type, f, doc, vars, [...path, key]);
  });
  return out;
}

/** runs a request { query, variables, operationName }: { data, errors } or { errors } (invalid) */
export async function execute(request, { resolvers, call }) {
  const { query, variables = {}, operationName = null } = request;
  let doc;
  let op;
  let vars;
  const state = { cost: 0 };
  try {
    if (typeof query !== 'string' || !query.trim()) throw new GraphQLError('A query is required');
    if (query.length > LIMITS.length) throw new GraphQLError(`The query is longer than ${LIMITS.length} characters`);
    doc = parse(query);
    const ops = doc.operations;
    op = operationName ? ops.find((o) => o.name === operationName) : ops[0];
    if (!op) throw new GraphQLError(operationName ? `Unknown operation "${operationName}"` : 'The document has no operation');
    if (!operationName && ops.length > 1) throw new GraphQLError('Several operations: name the one to run (operationName)');
    if (op.operation !== 'query') throw new GraphQLError(`This API is read-only: ${op.operation} is not supported`);
    vars = {};
    op.variables.forEach((v) => {
      const given = variables && v.name in variables ? variables[v.name] : undefined;
      if (given === undefined) {
        if (v.default !== undefined) vars[v.name] = typeof v.default === 'object' && v.default?.enum ? v.default.enum : v.default;
        else if (v.type.endsWith('!')) throw new GraphQLError(`Variable "$${v.name}" of type "${v.type}" is required`);
        else vars[v.name] = null;
      } else vars[v.name] = given;
    });
    validate('Query', op.selections, doc, vars, 1, true, state);
  } catch (e) {
    return { errors: [{ message: e.message }] };
  }
  const data = {};
  const errors = [];
  const ctx = { call };
  const fields = collect('Query', op.selections, doc, vars);
  await Promise.all(fields.map(async (f) => {
    const key = f.alias || f.name;
    if (f.name === '__typename') { data[key] = 'Query'; return; }
    if (f.name === '__schema') { data[key] = loose(schemaObject(), f.selections, doc, vars); return; }
    if (f.name === '__type') {
      const n = coerce(f.args.name, 'String!', vars, 'Argument "name" of "__type"');
      data[key] = loose(fullType(n), f.selections, doc, vars);
      return;
    }
    const def = TYPES.Query.fields[f.name];
    try {
      const value = await resolvers[f.name](argsOf(f, def, vars, 'Query'), ctx);
      data[key] = complete(value, def.type, f, doc, vars, [key]);
    } catch (e) {
      data[key] = null;
      errors.push({ message: e.message, path: e.path || [key], extensions: { code: e.code || 'internal' } });
    }
  }));
  // keep the order of the query's fields
  const keys = [...new Set(fields.map((f) => f.alias || f.name))];
  const ordered = Object.fromEntries(keys.map((k) => [k, data[k]]));
  return errors.length ? { data: ordered, errors } : { data: ordered };
}

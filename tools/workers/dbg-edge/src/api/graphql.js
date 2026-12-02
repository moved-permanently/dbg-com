/**
 * The engine of /api/graphql (order 84), since order 91 graphql-js, the reference implementation
 * (`graphql` on npm, pinned exactly in tools/workers/dbg-edge/package.json): it parses, validates
 * (the specified rules of the GraphQL spec) and executes the query against the SDL schema
 * (graphql-schema.js), introspection included. The endpoint's own limits are validation rules
 * too, checked before anything runs: the query's length, read-only (queries only), depth (without
 * introspection), root fields, cost (each root field 1 plus its `limit`; `content` on page(path:)
 * 10 more, order 111), `content` only on page(path:) and each argument's `@max` from the schema;
 * they see the request's variable values. Unit tests:
 * test/dbg-edge-graphql.test.mjs, test/dbg-edge-graphql-js.test.mjs.
 */
import {
  GraphQLError, Kind, execute as executeGraphql, parse, specifiedRules, validate, version,
} from 'graphql';
import { schema } from './graphql-schema.js';
import { CONTENT_COST } from './page-content.js';

export const GRAPHQL_VERSION = version;
// the lists /api/news reads across www's pages: up to 300 (the IR lists, order 105; the press
// lists, order 114)
const PAGED_NEWS = ['DBG_PRESS', 'DBG_AD_HOC', 'DBG_VOTING_RIGHTS', 'DBG_REGULATORY', 'EUREX_CIRCULARS', 'EUREX_NEWS'];
const NEWS_LIMIT = 50;
export const LIMITS = {
  length: 8000, depth: 6, rootFields: 5, cost: 500,
};

// introspection (__schema, __type, __typename) counts neither for depth nor for root fields or cost
const isMeta = (name) => name.startsWith('__');

/**
 * the fields of a selection set, through fragment spreads and inline fragments (once each);
 * `context` has getFragment(name) (a ValidationContext, or the document's fragments)
 */
function fieldsOf(selectionSet, context, seen = new Set()) {
  return (selectionSet?.selections || []).flatMap((s) => {
    if (s.kind === Kind.FIELD) return [s];
    if (s.kind === Kind.INLINE_FRAGMENT) return fieldsOf(s.selectionSet, context, seen);
    if (s.kind === Kind.FRAGMENT_SPREAD && !seen.has(s.name.value)) {
      seen.add(s.name.value);
      return fieldsOf(context.getFragment(s.name.value)?.selectionSet, context, seen);
    }
    return [];
  });
}

/** how deep the fields of a selection set nest (a leaf field is 1) */
function depthOf(selectionSet, context, seen = new Set()) {
  const fields = fieldsOf(selectionSet, context, new Set(seen))
    .filter((f) => !isMeta(f.name.value));
  return fields.reduce((most, f) => Math.max(most, 1 + depthOf(f.selectionSet, context, seen)), 0);
}

/** the default of an argument from the SDL (graphql-js 17 keeps it as a literal) */
function defaultOf(arg) {
  if (arg.defaultValue !== undefined) return arg.defaultValue;
  if (arg.default?.value !== undefined) return arg.default.value;
  const literal = arg.default?.literal;
  return literal?.kind === Kind.INT ? Number(literal.value) : null;
}

/** an argument's value: a literal, else the variable's value, else the variable's default */
function numberOf(valueNode, variables, defaults) {
  if (!valueNode) return null;
  if (valueNode.kind === Kind.INT) return Number(valueNode.value);
  if (valueNode.kind === Kind.VARIABLE) {
    const name = valueNode.name.value;
    const given = variables?.[name];
    if (given === undefined || given === null) return defaults.get(name) ?? null;
    return Number.isFinite(Number(given)) ? Number(given) : null;
  }
  return null;
}

const variableDefaults = (operation) => new Map((operation.variableDefinitions || [])
  .filter((v) => v.defaultValue?.kind === Kind.INT)
  .map((v) => [v.variable.name.value, Number(v.defaultValue.value)]));

/** page(path:) asks for its content (directly or through fragments) */
const asksContent = (field, context) => field.name.value === 'page'
  && fieldsOf(field.selectionSet, context).some((f) => f.name.value === 'content');

/**
 * the root fields of an operation (without introspection) and their cost: 1 plus the limit each;
 * a page(path:) with its content 1 plus CONTENT_COST
 */
function rootCost(operation, context, variables) {
  const rootFields = schema.getQueryType().getFields();
  const defaults = variableDefaults(operation);
  const fields = fieldsOf(operation.selectionSet, context).filter((f) => !isMeta(f.name.value));
  const cost = fields.reduce((sum, f) => {
    const limitArg = rootFields[f.name.value]?.args.find((a) => a.name === 'limit');
    if (asksContent(f, context)) return sum + 1 + CONTENT_COST;
    if (!limitArg) return sum + 1;
    const given = numberOf(f.arguments?.find((a) => a.name.value === 'limit')?.value, variables, defaults);
    return sum + 1 + (given ?? defaultOf(limitArg) ?? 0);
  }, 0);
  return { fields, cost };
}

/**
 * the weight of a GraphQL request for the rate limit (order 96): the computed cost of the
 * operation it runs, at least 1 (also when it does not parse)
 */
export function queryCost({ query, variables, operationName } = {}) {
  if (typeof query !== 'string' || !query.trim() || query.length > LIMITS.length) return 1;
  let document;
  try {
    document = parse(query);
  } catch (e) {
    return 1;
  }
  const operations = document.definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION);
  const operation = operationName
    ? operations.find((o) => o.name?.value === operationName)
    : operations[0];
  if (!operation) return 1;
  const fragments = new Map(document.definitions
    .filter((d) => d.kind === Kind.FRAGMENT_DEFINITION).map((d) => [d.name.value, d]));
  const vars = variables && typeof variables === 'object' ? variables : {};
  return Math.max(1, rootCost(operation, { getFragment: (n) => fragments.get(n) }, vars).cost);
}

const error = (context, message, node) => {
  context.reportError(new GraphQLError(message, { nodes: node }));
};

/** queries only: the endpoint has no mutations or subscriptions */
function readOnlyRule(context) {
  return {
    OperationDefinition(node) {
      if (node.operation === 'query') return;
      error(context, `The endpoint is read-only: ${node.operation} is not supported, only queries`, node);
    },
  };
}

/**
 * The endpoint's limits as graphql-js validation rules, for the request's variable values:
 * [readOnly, depth, root fields and cost, @max of each argument]
 */
export function limitRules(variables = {}, limits = LIMITS) {
  const defaultsOf = variableDefaults;

  const depthRule = (context) => ({
    OperationDefinition(node) {
      const depth = depthOf(node.selectionSet, context);
      if (depth > limits.depth) error(context, `The query is too deep: depth ${depth}, more than ${limits.depth}`, node);
    },
  });

  const costRule = (context) => ({
    OperationDefinition(node) {
      const { fields, cost } = rootCost(node, context, variables);
      if (fields.length > limits.rootFields) {
        error(context, `Too many root fields: ${fields.length}, at most ${limits.rootFields}`, node);
        return;
      }
      if (cost > limits.cost) error(context, `The query costs ${cost}, more than ${limits.cost} (each root field 1 plus its limit)`, node);
    },
  });

  const maxRule = (context) => {
    let defaults = new Map();
    return {
      OperationDefinition(node) { defaults = defaultsOf(node); },
      Argument(node) {
        const arg = context.getArgument();
        const max = arg?.astNode?.directives?.find((d) => d.name.value === 'max');
        if (!max) return;
        const limit = Number(max.arguments.find((a) => a.name.value === 'value').value.value);
        const given = numberOf(node.value, variables, defaults);
        if (given !== null && given > limit) {
          const field = context.getFieldDef();
          error(context, `Argument "${arg.name}" of "Query.${field?.name}": the ${arg.name} is ${limit} (found ${given})`, node);
        }
      },
    };
  };

  // news: up to 300 for the lists read across www's pages (orders 105 and 114), 50 for the rest
  const newsRule = (context) => {
    let defaults = new Map();
    return {
      OperationDefinition(node) { defaults = defaultsOf(node); },
      Field(node) {
        if (node.name.value !== 'news' || context.getParentType()?.name !== 'Query') return;
        const arg = (name) => node.arguments?.find((a) => a.name.value === name)?.value;
        const limit = numberOf(arg('limit'), variables, defaults);
        if (limit === null || limit <= NEWS_LIMIT) return;
        const sourceNode = arg('source');
        let source = 'ALL';
        if (sourceNode?.kind === Kind.ENUM) source = sourceNode.value;
        else if (sourceNode?.kind === Kind.VARIABLE) source = String(variables?.[sourceNode.name.value] ?? 'ALL');
        if (PAGED_NEWS.includes(source)) return;
        error(context, `Argument "limit" of "Query.news": the limit is ${NEWS_LIMIT} for ${source} (300 for ${PAGED_NEWS.join(', ')}) (found ${limit})`, node);
      },
    };
  };

  // a page's content (order 111) only on page(path:): never for each page of a list
  const contentRule = (context) => ({
    OperationDefinition(node) {
      const walk = (set, chain) => fieldsOf(set, context).forEach((f) => {
        const name = f.name.value;
        if (isMeta(name) || chain.length > limits.depth) return;
        if (name === 'content' && !(chain.length === 1 && chain[0] === 'page')) {
          error(context, `content is only available on page(path:), not under ${chain.join('.') || 'the root'}`, f);
        }
        if (f.selectionSet) walk(f.selectionSet, [...chain, name]);
      });
      walk(node.selectionSet, []);
    },
  });

  return [readOnlyRule, depthRule, costRule, maxRule, newsRule, contentRule];
}

/** the messages of the limit rules alone for a query (for tests and the README) */
export function limitErrors(query, variables = {}, limits = LIMITS) {
  return validate(schema, parse(query), limitRules(variables, limits)).map((e) => e.message);
}

/** a GraphQL error as JSON: a field's error also names its route's error code */
function formatError(e) {
  // an unexpected failure in a resolver (no route error code): no runtime message (order 118)
  const unexpected = e.path && e.originalError && !e.originalError.code;
  const out = { message: unexpected ? 'internal error' : e.message };
  if (e.locations) out.locations = e.locations;
  if (e.path) {
    out.path = e.path;
    out.extensions = { code: e.originalError?.code || e.extensions?.code || 'internal' };
  }
  return out;
}

/**
 * runs a request { query, variables, operationName }: { data, errors? }, or { errors } when it
 * is not valid (nothing ran)
 */
export async function execute(request, { resolvers, call, alternates = null }) {
  const { query, operationName = null } = request || {};
  const variables = request?.variables && typeof request.variables === 'object' ? request.variables : {};
  if (typeof query !== 'string' || !query.trim()) return { errors: [{ message: 'A query is required' }] };
  if (query.length > LIMITS.length) {
    return { errors: [{ message: `The query is longer than ${LIMITS.length} characters` }] };
  }
  let document;
  try {
    document = parse(query);
  } catch (e) {
    return { errors: [formatError(e)] };
  }
  // read-only first, so a mutation is answered as such, then the spec's rules, then the limits
  const [readOnly, ...limitsRules] = limitRules(variables);
  const invalid = validate(schema, document, [readOnly, ...specifiedRules, ...limitsRules]);
  if (invalid.length) return { errors: invalid.map(formatError) };
  const rootValue = Object.fromEntries(Object.entries(resolvers)
    .map(([name, resolve]) => [name, (args, context) => resolve(args, context)]));
  const result = await executeGraphql({
    schema,
    document,
    rootValue,
    contextValue: { call, alternates },
    variableValues: variables,
    operationName,
  });
  // plain objects (graphql-js answers with null-prototype objects)
  const data = 'data' in result ? JSON.parse(JSON.stringify(result.data)) : undefined;
  const errors = result.errors?.map(formatError);
  if (data === undefined) return { errors: errors || [{ message: 'The query did not run' }] };
  return errors?.length ? { data, errors } : { data };
}

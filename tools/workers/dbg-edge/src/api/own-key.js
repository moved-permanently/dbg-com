/**
 * Whether a request value is one of a table's own keys (order 151): `TABLE[value]` alone also
 * finds the names every object has (constructor, __proto__, toString …), so a check such as
 * `if (!PAGE[lang])` let them through. A module of its own, so every route can import it without
 * an import cycle; http.js re-exports it. Tests: test/dbg-edge-security-151.test.mjs.
 */
// a named export, as the other request helpers (http.js re-exports it)
// eslint-disable-next-line import/prefer-default-export
export const isOwnKey = (table, key) => typeof key === 'string' && key !== '' && Object.hasOwn(table, key);

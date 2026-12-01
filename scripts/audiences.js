/*
 * Audiences of the experimentation plugin (no customer system needed). Unit tests:
 * test/audiences.test.mjs. Loaded only together with the plugin, on pages whose metadata asks
 * for an audience or an experiment (scripts.js).
 *
 *   erstbesuch / wiederkehrend  first visit vs returning visitor: the first check of a page view
 *                               reads the visit mark in localStorage and sets it, so the next page
 *                               view (of a page with audiences) is a returning visit
 *   smartphone / desktop        viewport below / from the site's 769 px breakpoint
 */
export const VISIT_KEY = 'dbg-demo-visited';
const BREAKPOINT = 769;

/** the audience functions, given a storage and the viewport width */
export function createAudiences({ storage, width }) {
  let returning;
  const isReturning = () => {
    if (returning === undefined) {
      try {
        returning = Boolean(storage.getItem(VISIT_KEY));
        storage.setItem(VISIT_KEY, new Date().toISOString());
      } catch (e) {
        returning = false; // no storage (private mode): every visit is a first visit
      }
    }
    return returning;
  };
  return {
    erstbesuch: async () => !isReturning(),
    wiederkehrend: async () => isReturning(),
    smartphone: async () => width() < BREAKPOINT,
    desktop: async () => width() >= BREAKPOINT,
  };
}

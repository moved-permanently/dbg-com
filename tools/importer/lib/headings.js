/*
 * Heading outline of an imported page. Unit tests: test/importer-headings.test.mjs.
 */

/**
 * the levels with no skipped level going down (an h3 right after the h1 becomes an h2); headings
 * that were siblings stay siblings, and a heading never gets deeper than it was
 */
export function headingLevels(levels) {
  const stack = []; // [original level, new level] of the open headings
  return levels.map((level) => {
    while (stack.length && stack[stack.length - 1][0] >= level) stack.pop();
    const parent = stack[stack.length - 1];
    const next = parent ? Math.min(level, parent[1] + 1) : level;
    stack.push([level, next]);
    return next;
  });
}

/**
 * the levels with an h1 (order 131): when none of them is 1, the first heading becomes it (www
 * titles some pages with an h2: Presse Social Media, Interim Reports; order 73 gave them an h1)
 */
export function titleFirst(levels) {
  const list = [...(levels || [])];
  if (list.length && !list.includes(1)) list[0] = 1;
  return list;
}

export default headingLevels;

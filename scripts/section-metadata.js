/**
 * Section metadata (a `Section Metadata` table at the end of a section): the `style` row
 * becomes section classes, every other row a data attribute of the section.
 * The vendored aem.js does not read section metadata; scripts.js applies this.
 * Unit tests: test/section-metadata.test.mjs.
 */

const toClassName = (s) => String(s).toLowerCase().trim().replace(/[^0-9a-z]+/g, '-')
  .replace(/^-+|-+$/g, '');

const toCamelCase = (s) => toClassName(s).replace(/-([a-z0-9])/g, (m, c) => c.toUpperCase());

/** rows [[key, value], …] -> { classes: [...], data: { camelKey: value } } */
export function sectionMetadata(rows = []) {
  const classes = [];
  const data = {};
  rows.forEach(([key = '', value = ''] = []) => {
    const k = toClassName(key);
    const v = String(value).trim();
    if (!k || !v) return;
    if (k === 'style') {
      v.split(',').map(toClassName).filter(Boolean).forEach((c) => classes.push(c));
    } else {
      data[toCamelCase(key)] = v;
    }
  });
  return { classes, data };
}

export default sectionMetadata;

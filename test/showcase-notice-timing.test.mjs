/* order 144: the showcase notice opens as soon as the page has rendered (the end of loadLazy), not 1.5 s into the delayed phase: painted late, its text was the largest paint (LCP about 3.6 s) of the short IR list pages */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../scripts/scripts.js', import.meta.url), 'utf8');
const body = (name) => {
  const start = src.indexOf(`function ${name}(`);
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    if (src[i] === '}') { depth -= 1; if (!depth) return src.slice(open, i + 1); }
  }
  return '';
};

test('loadLazy starts the showcase notice after the sections, the header and the footer; loadDelayed no longer does', () => {
  const lazy = body('loadLazy');
  const at = lazy.indexOf("import('./showcase-notice.js')");
  assert.ok(at > 0, 'in loadLazy');
  assert.ok(at > lazy.indexOf('await loadSections(main)') && at > lazy.indexOf('loadFooter('), 'after the page has rendered');
  assert.doesNotMatch(body('loadDelayed'), /showcase-notice/);
  assert.doesNotMatch(src, /setTimeout\(\(\) => \{\s*import\('\.\/showcase-notice\.js'\)/, 'no 1.5 s timer');
});

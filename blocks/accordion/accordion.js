/**
 * Accordion item (source accordion-navigation-container > details.accordion-details).
 *
 * Authored: ONE accordion block per item. Its first cell holds the item title (a paragraph);
 * any further cells or rows are the start of the panel. The panel then ADOPTS the content that
 * follows the block in the same section — default content and data tables (blocks cannot nest
 * in a cell, so an item's tables are authored as `table` blocks right after its accordion
 * block) — up to the next accordion block, any other block, or the end of the section:
 *
 *   accordion | Angaben zum Wertpapier
 *   table     | … rows …
 *   accordion | Handelsparameter
 *   table     | … rows …
 *   <p><sub>1) footnote</sub></p>
 *
 * Adopted wrappers are moved whole (EW9); the title paragraph is moved into a
 * `div.accordion-title` and the whole headline row toggles (EW7: no button or summary hosts
 * authored text; the button is the chevron-only toggle with an aria-label).
 * A run of items whose section has no heading right before the first item gets the source's
 * empty `accordion-title-header` spacing (class `accordion-untitled` on the first wrapper).
 */

// lightbox-image: article accordions hold floated figures (added by cluster-article)
// chart (order 101): www's Statistiken and Inklusion items hold their charts (group pages only)
const ADOPTABLE = ['default-content-wrapper', 'table-wrapper', 'lightbox-image-wrapper', 'chart-wrapper'];

/**
 * the wrappers an item takes into its panel: on Eurex pages only tables and lightbox images —
 * the Eurex importer writes the panel's text into the block, and the text after an item is the
 * page's own (Management Boards' Supervisory Board heading was hidden in the last panel)
 */
export const adoptableClasses = (eurex) => (eurex
  ? ADOPTABLE.filter((c) => !['default-content-wrapper', 'chart-wrapper'].includes(c))
  : [...ADOPTABLE]);

const adoptable = (node, classes) => !!node && classes.some((c) => node.classList.contains(c));

/**
 * where an item's panel ends in the run of wrappers it would adopt (order 119): an h2 that comes
 * after the run's last table, chart or picture starts the page's own content again (on www the
 * Hotlines' "Contact information of our business units" and the Reports pages' "Unsere
 * Erklärungen" are outside the items); an h2 that a table follows belongs to the item
 * (Aktienrückkauf's ISIN headings).
 * @param {{kind: 'text'|'table'|'chart'|'image', tags?: string[]}[]} run the wrappers in order,
 *   text wrappers with their children's tag names
 * @returns {{wrappers: number, children: number}} adopt this many whole wrappers, then this many
 *   children of the next one
 */
export function panelCut(run) {
  const list = run || [];
  let last = -1;
  list.forEach((w, i) => { if (w.kind !== 'text') last = i; });
  for (let i = last + 1; i < list.length; i += 1) {
    const at = (list[i].tags || []).indexOf('H2');
    if (at >= 0) return { wrappers: i, children: at };
  }
  return { wrappers: list.length, children: 0 };
}

const kindOf = (node) => {
  if (node.classList.contains('default-content-wrapper')) return 'text';
  if (node.classList.contains('chart-wrapper')) return 'chart';
  if (node.classList.contains('lightbox-image-wrapper')) return 'image';
  return 'table';
};

function collectNodes(block) {
  const out = [];
  block.querySelectorAll(':scope > div > div').forEach((cell) => {
    const kids = [...cell.children];
    if (kids.length) out.push(...kids);
    else if (cell.textContent.trim()) {
      // HARNESS-ONLY fallback (EW5): bare text in a cell is wrapped by moving its nodes.
      const p = document.createElement('p');
      p.append(...cell.childNodes);
      out.push(p);
    }
  });
  return out;
}

let seq = 0;

/** a panel is closed when `hidden` is true or "until-found" (variant findable; order 72) */
export const isClosed = (hidden) => hidden === true || hidden === 'until-found';

/** what `hidden` becomes when a panel closes: findable panels stay findable */
export const closedHidden = (findable) => (findable ? 'until-found' : true);

export default function decorate(block) {
  const wrapper = block.parentElement;
  const nodes = collectNodes(block);
  const title = nodes.shift();

  seq += 1;
  const id = `accordion-panel-${seq}`;

  const titleBox = document.createElement('div');
  titleBox.className = 'accordion-title';
  if (title) titleBox.append(title);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'accordion-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', id);
  toggle.setAttribute('aria-label', title ? title.textContent : 'Details');

  const head = document.createElement('div');
  head.className = 'accordion-summary';
  head.append(titleBox, toggle);

  const panel = document.createElement('div');
  panel.className = 'accordion-content';
  panel.id = id;
  panel.hidden = true;
  panel.append(...nodes);

  // adopt the following siblings of this block's wrapper (capture next before moving)
  if (wrapper && wrapper.classList.contains('accordion-wrapper')) {
    const classes = adoptableClasses(document.body.classList.contains('eurex'));
    const run = [];
    let next = wrapper.nextElementSibling;
    while (adoptable(next, classes)) {
      run.push(next);
      next = next.nextElementSibling;
    }
    // an h2 after the item's last table, chart or picture stays page content (panelCut)
    const cut = panelCut(run.map((n) => ({
      kind: kindOf(n), tags: [...n.children].map((c) => c.tagName),
    })));
    run.slice(0, cut.wrappers).forEach((n) => panel.append(n));
    const rest = run[cut.wrappers];
    if (rest && cut.children > 0) {
      const part = document.createElement('div');
      part.className = rest.className;
      part.append(...[...rest.children].slice(0, cut.children));
      panel.append(part);
    }
    const prev = wrapper.previousElementSibling;
    const first = !prev || !prev.classList.contains('accordion-wrapper');
    const titled = prev && prev.classList.contains('default-content-wrapper')
      && prev.lastElementChild && /^H[1-6]$/.test(prev.lastElementChild.tagName);
    if (first && !titled) wrapper.classList.add('accordion-untitled');
  }

  const item = document.createElement('div');
  item.className = 'accordion-item';
  item.append(head, panel);
  block.replaceChildren(item);

  // variant `findable`: a closed panel is hidden="until-found" — like the source's closed
  // <details>, its text stays in the page for find-in-page (added by cluster-article)
  if (block.classList.contains('findable') && panel.hidden) {
    panel.setAttribute('hidden', 'until-found');
    panel.addEventListener('beforematch', () => {
      panel.hidden = false;
      item.classList.add('open');
      toggle.setAttribute('aria-expanded', 'true');
    });
  }

  // variant `open`: the source item is expanded at load (details[open]; added by cluster-article)
  if (block.classList.contains('open')) {
    panel.hidden = false;
    item.classList.add('open');
    toggle.setAttribute('aria-expanded', 'true');
  }

  const findable = block.classList.contains('findable');
  head.addEventListener('click', () => {
    // hidden is "until-found" for a closed findable panel, not true (order 72)
    const open = isClosed(panel.hidden);
    const closed = closedHidden(findable);
    if (open) panel.hidden = false;
    else if (closed === true) panel.hidden = true;
    else panel.setAttribute('hidden', closed);
    item.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  });
}

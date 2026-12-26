import {
  FOLDERS, PAGE_SIZE, folderCounts, filterPages, loadIndex, loadFolder,
} from './path-browser-core.js';

/**
 * the path browser of the editorial override: the folders of the feed, a folder's pages with a
 * filter, a page to choose. el: the block's element helper; onChoose({ path, title, date });
 * isOut(path): whether the page is out of the feed already (then it cannot be chosen).
 * { node, open, close }; the data is read when it opens for the first time.
 */
export default function pathBrowser(el, { fetchFn, onChoose, isOut }) {
  const node = el('div', {
    class: 'ic-browser', role: 'group', 'aria-label': 'Browse the pages of the feed', hidden: true,
  });
  let index = null;

  const pageItem = (page) => {
    const out = isOut(page.path);
    const choose = el(
      'button',
      { type: 'button', class: 'ic-browser-item', disabled: out },
      el('span', { class: 'ic-browser-title' }, page.title),
      el('span', { class: 'ic-browser-sub' }, [page.date, page.path.split('/').pop(), out && 'already out of the feed'].filter(Boolean).join(' · ')),
    );
    choose.addEventListener('click', () => onChoose(page));
    return el('li', {}, choose);
  };

  const showFolder = async (folder) => {
    const back = el('button', { type: 'button', class: 'ic-browser-back' }, 'All folders');
    // eslint-disable-next-line no-use-before-define
    back.addEventListener('click', () => showFolders(folder));
    const status = el('p', { class: 'ic-index-note', 'aria-live': 'polite' }, 'Loading …');
    node.replaceChildren(
      el('p', { class: 'ic-browser-crumbs' }, back, ' / ', el('strong', {}, folder.title)),
      status,
    );
    back.focus();
    const pages = await loadFolder(folder, index, fetchFn);
    if (!status.isConnected) return;
    const filter = el('input', {
      type: 'search', class: 'ic-release-input', placeholder: 'Filter by title or date, for example blackrock oct 2026', 'aria-label': `Filter ${folder.title}`,
    });
    const list = el('ul', { class: 'ic-browser-list' });
    const more = el('button', { type: 'button', class: 'button secondary ic-browser-more' }, 'Show more');
    let shown = PAGE_SIZE;
    const render = () => {
      const hits = filterPages(pages, filter.value);
      status.textContent = hits.length
        ? `${Math.min(shown, hits.length)} of ${hits.length} pages, newest first` : 'No page matches.';
      list.replaceChildren(...hits.slice(0, shown).map(pageItem));
      more.hidden = hits.length <= shown;
    };
    filter.addEventListener('input', () => {
      shown = PAGE_SIZE;
      render();
    });
    // Enter in the filter must not submit the form around the browser
    filter.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    more.addEventListener('click', () => {
      const next = shown;
      shown += PAGE_SIZE;
      render();
      list.children[next]?.querySelector('button').focus();
    });
    status.before(filter);
    status.after(list, more);
    render();
    filter.focus();
  };

  const showFolders = (from = null) => {
    const counts = folderCounts(index);
    const items = FOLDERS.map((folder) => {
      const open = el(
        'button',
        { type: 'button', class: 'ic-browser-item' },
        el('span', { class: 'ic-browser-title' }, folder.title),
        el('span', { class: 'ic-browser-sub' }, `${counts[folder.path]} pages · ${folder.path}`),
      );
      open.addEventListener('click', () => showFolder(folder));
      return el('li', {}, open);
    });
    node.replaceChildren(el('p', { class: 'ic-browser-crumbs' }, el('strong', {}, 'All folders')), el('ul', { class: 'ic-browser-list' }, items));
    items[Math.max(FOLDERS.indexOf(from), 0)].querySelector('button').focus();
  };

  return {
    node,
    open: async () => {
      node.hidden = false;
      if (!index) {
        node.replaceChildren(el('p', { class: 'ic-index-note' }, 'Loading …'));
        const r = await loadIndex(fetchFn);
        if (r.error) {
          node.replaceChildren(el('p', { class: 'ic-error', role: 'alert' }, 'The list of pages could not be loaded. Paste the address of the page instead.'));
          return;
        }
        index = r.data;
      }
      if (!node.hidden) showFolders();
    },
    close: () => { node.hidden = true; },
  };
}

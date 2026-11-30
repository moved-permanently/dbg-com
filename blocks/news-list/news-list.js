/**
 * news-list — dated release list (source .outerList > li.item: date line + linked title).
 *
 * Authored: one row per release — cell 1 the date (paragraph), cell 2 the title as a
 * heading with a link. Missing cells are tolerated (a row with only a title still renders).
 * Authored elements are MOVED into a <ul>; nothing is re-created from text.
 */
export default function decorate(block) {
  const ul = document.createElement('ul');
  ul.className = 'news-list-items';
  [...block.children].forEach((row) => {
    const cells = [...row.children];
    if (!cells.some((c) => c.textContent.trim())) return;
    const li = document.createElement('li');
    li.className = 'news-list-item';
    cells.forEach((cell) => {
      const heading = cell.querySelector('h1, h2, h3, h4, h5, h6');
      if (heading) {
        heading.classList.add('news-list-title');
        li.append(heading);
      } else if (cell.textContent.trim()) {
        const p = cell.querySelector('p') || document.createElement('p');
        if (!p.parentElement) p.append(...cell.childNodes);
        p.classList.add('news-list-date');
        li.append(p);
      }
    });
    ul.append(li);
  });
  block.replaceChildren(ul);
}

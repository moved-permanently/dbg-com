/**
 * Profile teaser (source contact-big-teaser): grey box, name + role + facts + CV button on
 * the left, portrait overhanging on the right.
 *
 * Authored: one row — a content cell (h2 name, bold role paragraph, text paragraphs, a bold
 * link as the button) and an image cell, in either order (classified by content). Every
 * authored element is MOVED (EW1).
 */
export default function decorate(block) {
  const content = document.createElement('div');
  content.className = 'profile-content';
  const media = document.createElement('div');
  media.className = 'profile-media';
  block.querySelectorAll(':scope > div > div').forEach((cell) => {
    const pic = cell.querySelector('picture, img');
    const target = pic && !cell.textContent.trim() ? media : content;
    target.append(...cell.children);
  });
  block.replaceChildren(content, ...(media.children.length ? [media] : []));
}

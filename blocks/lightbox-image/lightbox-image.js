/**
 * lightbox-image — floated article figure (source .teaser-lightbox.float--left /
 * div.image.float--left):
 * the image floats left of the following text (margin 0 20px 20px 0, natural size) and opens
 * full-size in a modal from the zoom button (source lightbox-container).
 *
 * Authored: one cell holding the image (a <picture>/<img> with its alt text), optionally
 * followed by caption paragraphs (caption, copyright: order 166), shown under the picture.
 * The picture and the caption paragraphs are MOVED (EW1); the zoom/close buttons carry no
 * authored text (EW7); the modal shows a presentational copy of the picture (EW4:
 * instrumentation stripped). Re-entrant (EW9).
 */
function stripInstrumentation(node) {
  [node, ...node.querySelectorAll('*')].forEach((n) => {
    [...n.attributes].forEach((a) => {
      if (a.name.startsWith('data-aue') || a.name.startsWith('data-richtext')) n.removeAttribute(a.name);
    });
  });
  return node;
}

/**
 * the aspect-ratio of a "small natural" picture (order 175): "auto W / H" from its width and height
 * attributes, so it has its shape before the file arrives and the file's own ratio after; '' when
 * the attributes are missing. The variant's aspect-ratio: auto (CSS) alone dropped the ratio the
 * browser takes from the attributes: the lazy picture was 0 px high until loaded (CLS 0.185).
 */
export function naturalRatio({ width, height } = {}) {
  const w = Number(width);
  const h = Number(height);
  return w > 0 && h > 0 ? `auto ${w} / ${h}` : '';
}

function iconButton(cls, icon, label) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.setAttribute('aria-label', label);
  const i = document.createElement('i');
  i.className = `icon icon-${icon}`;
  b.append(i);
  return b;
}

export default function decorate(block) {
  if (block.querySelector(':scope > .lightbox-trigger')) return;
  const pic = block.querySelector('picture') || block.querySelector('img');
  if (!pic) return;
  const trigger = document.createElement('div');
  trigger.className = 'lightbox-trigger';
  trigger.append(pic);
  if (block.classList.contains('natural')) {
    const img = pic.tagName === 'IMG' ? pic : pic.querySelector('img');
    const ratio = img ? naturalRatio({ width: img.getAttribute('width'), height: img.getAttribute('height') }) : '';
    if (ratio) img.style.aspectRatio = ratio;
  }
  const zoom = iconButton('lightbox-zoom', 'zoom-in', 'Zoom');
  trigger.append(zoom);

  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox-modal';
  const frame = document.createElement('div');
  frame.className = 'lightbox-frame';
  const close = iconButton('lightbox-close', 'close', 'Close');
  frame.append(close, stripInstrumentation(pic.cloneNode(true)));
  dialog.append(frame);

  // caption lines under the picture, as wide as the picture (order 166)
  const lines = [...block.querySelectorAll('p')]
    .filter((p) => p.textContent.trim() && !p.querySelector('picture, img'));
  const parts = [trigger];
  if (lines.length) {
    const caption = document.createElement('div');
    caption.className = 'lightbox-caption';
    caption.append(...lines);
    parts.push(caption);
  }
  block.replaceChildren(...parts, dialog);
  zoom.addEventListener('click', () => dialog.showModal());
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
}

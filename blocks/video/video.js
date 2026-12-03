/**
 * video — inline video teaser (source .teaser-media-container: native player with a poster,
 * Teilen / Download buttons right-aligned below, the caption heading under them).
 *
 * Authored rows (classified by content, any order):
 *   media row:   a link to the .mp4 and optionally a poster picture; with a picture it is the
 *                player's poster and nothing of the film loads before Play, without one the
 *                player shows the first frame (metadata only). The player is named after the
 *                caption, else after the poster's alt (an empty alt adds nothing)
 *   caption row: a heading (the video's title)
 * A row without an .mp4 link and without a heading is kept as text under the caption.
 *
 * @ew-exempt video link — read as the <video> source and the Download target, never displayed
 */
import { posterSource, playerName } from './video-core.js';

function iconButton(cls, icon, label, tag = 'button') {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  el.className = cls;
  const i = document.createElement('i');
  i.className = `icon icon-${icon}`;
  i.setAttribute('aria-hidden', 'true');
  el.append(i, document.createTextNode(` ${label}`));
  return el;
}

function shareList(url, title) {
  const ul = document.createElement('ul');
  ul.className = 'video-share-list';
  ul.hidden = true;
  const enc = encodeURIComponent;
  [
    ['LinkedIn', `https://www.linkedin.com/shareArticle?mini=true&url=${enc(url)}&title=${enc(title)}`],
    ['X', `https://twitter.com/intent/tweet?text=${enc(title)}&url=${enc(url)}`],
    ['Facebook', `https://www.facebook.com/sharer.php?u=${enc(url)}`],
  ].forEach(([name, href]) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = name;
    li.append(a);
    ul.append(li);
  });
  return ul;
}

export default function decorate(block) {
  let src = '';
  let picture = null;
  let caption = null;
  const extra = [];
  [...block.children].forEach((row) => {
    const link = [...row.querySelectorAll('a[href]')].find((a) => /\.mp4(\?|#|$)/i.test(a.href));
    const pic = row.querySelector('picture, img');
    const heading = row.querySelector('h1, h2, h3, h4, h5, h6');
    if (link || pic) {
      if (link) src = link.href;
      if (pic && !picture) picture = pic.closest('picture') || pic;
    } else if (heading) {
      caption = heading;
    } else if (row.textContent.trim()) {
      extra.push(...row.querySelectorAll(':scope > div > *'));
    }
  });

  const media = document.createElement('div');
  media.className = 'video-media';
  if (src) {
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    // with an authored picture, that picture is the poster and the film is fetched only on Play
    // (Chrome fetched the whole 13.7 MB film with preload 'metadata' on the group page); without
    // one, metadata only, so the player shows the first frame
    const img = picture && (picture.querySelector('img') || picture);
    if (img && img.src) {
      const sources = [...picture.querySelectorAll('source')].map((el) => ({
        type: el.type, media: el.media, srcset: el.srcset,
      }));
      video.poster = posterSource(sources, img.src, (q) => window.matchMedia(q).matches);
      video.preload = 'none';
    } else {
      video.preload = 'metadata';
    }
    video.src = src;
    // the caption names the player, else the poster's alt (order 200)
    const name = playerName(caption?.textContent, img?.alt);
    if (name) video.setAttribute('aria-label', name);
    media.append(video);
  } else if (picture) {
    media.append(picture);
  }

  const desc = document.createElement('div');
  desc.className = 'video-desc';
  const buttons = document.createElement('div');
  buttons.className = 'video-buttons';
  const share = iconButton('video-share', 'share', 'Teilen');
  const title = caption ? caption.textContent.trim() : document.title;
  const list = shareList(window.location.href, title);
  share.setAttribute('aria-expanded', 'false');
  share.addEventListener('click', () => {
    list.hidden = !list.hidden;
    share.setAttribute('aria-expanded', String(!list.hidden));
  });
  const shareWrap = document.createElement('div');
  shareWrap.className = 'video-share-wrap';
  shareWrap.append(share, list);
  buttons.append(shareWrap);
  if (src) {
    const dl = iconButton('video-download', 'download', 'Download', 'a');
    dl.href = src;
    dl.setAttribute('download', '');
    buttons.append(dl);
  }
  desc.append(buttons);
  if (caption) {
    caption.classList.add('video-caption');
    desc.append(caption);
  }
  desc.append(...extra);
  block.replaceChildren(media, desc);
}

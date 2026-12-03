/**
 * Pictures that are a link (order 189). The table builder drops pictures in cells (a company
 * logo beside text), but www's QSB / QAR ambassadors tables link each LinkedIn profile with a
 * logo as the link's only content, so the profile links vanished. Such a picture stays, and its
 * alt names the link: www's alt when it is words, else the service the link goes to (or the
 * site, or the address).
 */
import { altText } from './alt-text.js';

const PLACEHOLDER = /^(this is an embedded image|dies ist ein eingebettetes bild)$/i;
const SERVICES = [
  [/(^|\.)linkedin\.com$/, 'LinkedIn'], [/(^|\.)xing\.com$/, 'XING'], [/(^|\.)(twitter|x)\.com$/, 'X'],
  [/(^|\.)facebook\.com$/, 'Facebook'], [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)youtube\.com$/, 'YouTube'],
];

/** whether a picture in a table cell stays: it is the only content of a link */
export function keepsCellPicture({ inLink = false, linkText = '' } = {}) {
  return !!inLink && !String(linkText).trim();
}

/** the alt of a picture that is a link's only content */
export function linkedPictureAlt({ alt = '', href = '' } = {}) {
  const words = altText(alt).trim();
  if (words && !PLACEHOLDER.test(words)) return words;
  const h = String(href || '');
  if (/^mailto:/i.test(h)) return h.replace(/^mailto:/i, '').split('?')[0];
  let host = '';
  try { host = new URL(h).hostname.toLowerCase(); } catch (e) { return ''; }
  const known = SERVICES.find(([rx]) => rx.test(host));
  return known ? known[1] : host.replace(/^www\./, '');
}

export default linkedPictureAlt;

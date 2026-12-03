/**
 * Alts that say nothing to a reader (order 196). Besides the placeholder (lib/alt-text.js, order
 * 194), www gives pictures: a file-name-like token ("dark-blue-number" on DB1 Ventures,
 * "gettyimages-886514416_ret_lr"), a single generic word ("intro", "Bild5"), a photo credit
 * ("martinjoppen.de", "© Deutsche Börse Group / Martin Joppen"), the page title or the heading
 * right above repeated (a board member's portrait under their name), or the same alt on a
 * different picture of the page. Product names (D7, 360T) and words joined by a hyphen
 * (Post-Trading, Max-Ebner) describe their picture.
 * @param {{alt?: string, title?: string, h1?: string, heading?: string, others?: string[]}} [c]
 *   the alt, the page's title and h1, the heading right above the picture, and the alts of the
 *   page's other pictures (other picture numbers)
 * @returns {string|null} the kind: 'file name', 'generic word', 'credit', 'page title', 'heading',
 *   'repeated'; null for an alt that describes its picture (or none)
 */
const GENERIC = /^(intro|image|img|picture|pic|photo|foto|bild|grafik|graphic|teaser|header|banner|visual|keyvisual|stage|thumbnail|preview|placeholder|default)\s*\d*$/i;
const CREDIT = /(^©|\bmartinjoppen\.de\b|^(image|photo|foto|bild|picture)\s*:|\/\s*martin joppen$)/i;
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

function fileNameLike(a) {
  if (/\s/.test(a)) return false;
  if (a.includes('_')) return true;
  // lowercase words joined by hyphens: a slug (road-to-ipo); capitalised words are names
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(a)) return true;
  // lowercase letters run into a number (christmasgiving2024)
  return /^[a-z]{5,}\d+$/.test(a);
}

export function weakAltKind({
  alt = '', title = '', h1 = '', heading = '', others = [],
} = {}) {
  const a = String(alt || '').trim();
  if (!a) return null;
  if (GENERIC.test(a)) return 'generic word';
  if (CREDIT.test(a)) return 'credit';
  if (fileNameLike(a)) return 'file name';
  const n = norm(a);
  if (n === norm(title) || n === norm(h1)) return 'page title';
  if (n === norm(heading)) return 'heading';
  if (others.some((o) => norm(o) === n)) return 'repeated';
  return null;
}

export default weakAltKind;

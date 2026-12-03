/**
 * The page language for <html lang>: a `lang` metadata value wins, then the language folder of
 * the path (/ex-en/, /dbg-en/ English, /dbg-de/ German), then the site (Eurex English, the group
 * German). Unit tests: test/lang.test.mjs.
 */
import { brandFor } from './brand.js';

const TAG = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;
const FOLDER = /^\/[a-z]+-(de|en)(\/|$)/i;

export function pageLanguage({ meta = '', path = '/', hostname = '' } = {}) {
  const tag = String(meta || '').trim();
  if (TAG.test(tag)) {
    const [primary, ...rest] = tag.split('-');
    return [primary.toLowerCase(), ...rest].join('-');
  }
  const folder = FOLDER.exec(path || '');
  if (folder) return folder[1].toLowerCase();
  return brandFor(hostname) === 'Eurex' ? 'en' : 'de';
}

/**
 * The language of the page's main content when it differs from the page language: a
 * `content-language` metadata value (the Taiwanese Eurex pages, zh-TW, under /ex-en with an
 * English header, footer and labels). Empty when it is the page language or no language tag.
 * Unit tests: test/lang-part.test.mjs.
 */
export function partLanguage(meta, pageLang = '') {
  const tag = String(meta || '').trim();
  if (!TAG.test(tag)) return '';
  const [primary, ...rest] = tag.split('-');
  if (primary.toLowerCase() === String(pageLang).toLowerCase().split('-')[0]) return '';
  return [primary.toLowerCase(), ...rest].join('-');
}

export default pageLanguage;

/**
 * The path of a chrome fragment (kind "nav" or "footer") for a page: a `nav`/`footer`
 * metadata value wins, then the English group site (/dbg-en/...) and German Eurex
 * (/ex-de/...) have their own (/dbg-en/nav, /ex-de/nav), every other page the root one
 * (/nav). Unit tests: test/lang-switch.test.mjs.
 */
export function chromePath(kind, { meta = '', path = '/' } = {}) {
  if (meta) {
    try {
      return new URL(meta, 'https://x.invalid').pathname;
    } catch (e) {
      return meta;
    }
  }
  if (/^\/dbg-en(\/|$)/.test(path || '')) return `/dbg-en/${kind}`;
  // German Eurex (order 137) has its own; English Eurex keeps the root one (/nav, /footer)
  if (/^\/ex-de(\/|$)/.test(path || '')) return `/ex-de/${kind}`;
  return `/${kind}`;
}

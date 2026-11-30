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

export default pageLanguage;

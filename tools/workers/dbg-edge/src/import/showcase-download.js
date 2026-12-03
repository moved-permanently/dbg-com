/**
 * GET /api/import/sample/{vendor-products|vendor-pairs|suspensions} (order 162): the showcase's
 * files for the Import Center's file drop, in DBG's formats and with DBG's file names, built from
 * public data only: the two vendor list files from the public vendor list (showcase-files.js,
 * invented numbers), the suspension file from the public daily notice (showcase-sus.js). Public
 * like the other samples; downloaded as files.
 */
import { showcaseVendorFiles } from './showcase-files.js';
import { publicVendors } from './mds-public.js';
import { SUS_NAME, SUS_XLS } from './showcase-sus.js';

export const SHOWCASE_FILES = ['vendor-products', 'vendor-pairs', 'suspensions'];

const berlinTime = (now) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).format(now).replace(/:/g, '');

/** the file as a download */
export function showcaseFile(name, now = new Date()) {
  let file;
  let type = 'text/csv; charset=windows-1252';
  if (name === 'suspensions') {
    file = { name: SUS_NAME, bytes: Uint8Array.from(atob(SUS_XLS), (c) => c.charCodeAt(0)) };
    type = 'application/vnd.ms-excel';
  } else {
    const time = berlinTime(now);
    const files = showcaseVendorFiles(publicVendors(), time === '235959' ? '235958' : time);
    file = name === 'vendor-products' ? files.products : files.pairs;
  }
  return new Response(file.bytes, {
    headers: {
      'content-type': type,
      'content-disposition': `attachment; filename="${file.name}"`,
      'x-file-name': file.name,
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}

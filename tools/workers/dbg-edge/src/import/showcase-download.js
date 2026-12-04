/**
 * GET /api/import/sample/{vendor-products|vendor-pairs|vendor-master|suspensions|
 * suspensions-faulty} (orders 162, 166b, 198): the showcase's files for the Import Center's
 * file drop, in DBG's formats and with DBG's file names, built from public data only: the three
 * vendor list files from the public vendor list (showcase-files.js, invented numbers), the
 * suspension file from the public daily notice (showcase-sus.js), and its faulty twin (the
 * public row plus invented Testdaten rows, one with a wrong ISIN check digit) that shows the
 * refusal on the drop field. Public like the other samples; downloaded as files.
 */
import { showcaseVendorFiles, showcaseMasterFile } from './showcase-files.js';
import { publicVendors } from './mds-public.js';
import {
  SUS_NAME, SUS_XLS, SUS_FAULTY_NAME, SUS_FAULTY_XLS,
} from './showcase-sus.js';

export const SHOWCASE_FILES = ['vendor-products', 'vendor-pairs', 'vendor-master', 'suspensions', 'suspensions-faulty'];
const XLS_FILES = { suspensions: [SUS_NAME, SUS_XLS], 'suspensions-faulty': [SUS_FAULTY_NAME, SUS_FAULTY_XLS] };

const berlinTime = (now) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).format(now).replace(/:/g, '');

/** the file as a download */
export function showcaseFile(name, now = new Date()) {
  let file;
  let type = 'text/csv; charset=windows-1252';
  if (XLS_FILES[name]) {
    const [fileName, b64] = XLS_FILES[name];
    file = { name: fileName, bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) };
    type = 'application/vnd.ms-excel';
  } else {
    const time = berlinTime(now);
    const at = time === '235959' ? '235958' : time;
    if (name === 'vendor-master') file = showcaseMasterFile(publicVendors(), at);
    else {
      const files = showcaseVendorFiles(publicVendors(), at);
      file = name === 'vendor-products' ? files.products : files.pairs;
    }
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

/**
 * The Import Center's file names (order 161): HHMMSS_<plan number>_<name>.<ext>, for example
 * 072122_367_iproduct.csv; a suspension file adds _<yymmdd>_<n> to the name
 * (193730_394_Web_Sus_Announcement_260917_12.xls). The plan number routes a dropped file to its
 * plan. Tests: test/import-connectors.test.mjs.
 */

const NAME = /^(\d{2})(\d{2})(\d{2})_(\d{1,6})_([^\\/]+)\.([A-Za-z0-9]{1,8})$/;

/** { time 'HH:MM:SS', number, name, ext (lowercase), date ('YYYY-MM-DD' or null), seq }, or null */
// eslint-disable-next-line import/prefer-default-export
export function fileNameParts(fileName) {
  const m = NAME.exec(String(fileName || ''));
  if (!m) return null;
  const [, hh, mm, ss, number, base, ext] = m;
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59) return null;
  if (!base.replace(/_/g, '')) return null;
  let name = base;
  let date = null;
  let seq = null;
  const sus = /^(.+)_(\d{2})(\d{2})(\d{2})_(\d{1,4})$/.exec(base);
  const month = sus ? Number(sus[3]) : 0;
  const dayOf = sus ? Number(sus[4]) : 0;
  if (sus && month >= 1 && month <= 12 && dayOf >= 1 && dayOf <= 31) {
    [, name] = sus;
    date = `20${sus[2]}-${sus[3]}-${sus[4]}`;
    seq = Number(sus[5]);
  }
  return {
    time: `${hh}:${mm}:${ss}`, number: Number(number), name, ext: ext.toLowerCase(), date, seq,
  };
}

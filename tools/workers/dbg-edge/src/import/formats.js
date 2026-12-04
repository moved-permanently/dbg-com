/**
 * The Import Center's formats of order 162, registered into order 161's interface: the xls and
 * pdf-as-is connectors (they replace the placeholders of connectors.js) and the targets
 * md-products, md-vendors, md-vendor-master (the market data vendor list; plan 187 from order
 * 198), suspensions (plan 394) and file-as-is
 * (a file published unchanged). plans.js imports this module once. The Excel reader (xls.js) is
 * loaded only when a plan reads Excel, as the GraphQL engine is.
 */
import { ApiError } from '../api/errors.js';
import { registerConnector } from './connectors.js';
import { registerTarget } from './plan-targets.js';
import { writeProducts, writePairs, writeMaster } from './vendor-store.js';
import { writeSuspensions, writeFileAsIs, pdfAsIs } from './suspension-store.js';

registerConnector('xls', {
  accepts: ['.xls', '.xlsx'],
  description: 'Excel: old .xls (Excel 97-2003) and .xlsx, the plan\'s sheet (column sheet) or the first; the first non-empty row is the header',
  read: async ({ name, bytes }, plan = {}) => {
    const { readWorkbook, sheetTable } = await import('./xls.js');
    let book;
    try {
      book = await readWorkbook(bytes);
    } catch (e) {
      if (e instanceof ApiError) throw new ApiError(400, 'refused', `${name}: ${e.message}`);
      throw e;
    }
    const wanted = plan.sheet ? plan.sheet.trim() : null;
    const sheet = wanted ? book.sheets.find((s) => s.name.trim() === wanted) : book.sheets[0];
    if (!sheet) throw new ApiError(400, 'refused', `${name}: no sheet "${plan.sheet}" (sheets: ${book.sheets.map((s) => s.name).join(', ')})`);
    const { header, records } = sheetTable(sheet);
    return {
      files: [{
        name,
        sheet: sheet.name,
        format: book.format,
        header,
        records,
        encoding: null,
        delimiter: null,
      }],
    };
  },
});
registerConnector('pdf-as-is', pdfAsIs);

registerTarget('md-products', {
  required: ['id', 'name'],
  description: 'the information products of the market data vendor list (plan 367: ID, IPRODUCT, SORTORDER)',
  write: writeProducts,
});
registerTarget('md-vendors', {
  required: ['vendor', 'product'],
  description: 'which vendor number has which information product (plan 250: ID_VENDOR, ID_IPRODUCT)',
  write: writePairs,
});
registerTarget('md-vendor-master', {
  required: ['id', 'contract', 'name'],
  description: 'the vendor master of the market data vendor list (plan 187: ID, ID_P_CONTRACT, NAME, URL, STRASSE_POSTFACH, PLZ_ORT, PLZ_LAND, PHONE, FAX): one vendor per ID with its contracts',
  write: writeMaster,
});
registerTarget('suspensions', {
  required: ['isin', 'name'],
  description: 'suspensions of price determination (plan 394): every ISIN checked, a notice page published',
  write: writeSuspensions,
});
registerTarget('file-as-is', {
  required: [],
  description: 'the file published unchanged (pdf-as-is: the daily notice of the Open Market)',
  write: writeFileAsIs,
});

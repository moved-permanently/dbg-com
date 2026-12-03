/**
 * A PDF kept as it is (order 162, the pdf-as-is connector): the file is published unchanged; only
 * its header is checked and its date read, from the creation date (else the modification date) of
 * its info dictionary, which PDF writers keep uncompressed. Tests:
 * test/dbg-edge-suspensions.test.mjs.
 */

/** true for a file that starts as a PDF does (%PDF-) */
export function isPdf(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return b.length > 5 && String.fromCharCode(...b.subarray(0, 5)) === '%PDF-';
}

/** 'YYYY-MM-DD' of /CreationDate (else /ModDate), or null */
export function pdfDate(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const text = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.length, 4 * 1024 * 1024)));
  const m = /\/CreationDate\s*\(D:(\d{4})(\d{2})(\d{2})/.exec(text)
    || /\/ModDate\s*\(D:(\d{4})(\d{2})(\d{2})/.exec(text);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

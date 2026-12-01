/**
 * www pe14 tabs can nest: a tabs module inside one of another module's panels (Publications: the
 * year tabs inside "Statements and Position Papers"; Frankfurt Stock Exchange: the vertical history
 * tabs inside the History panel). Order 94. Unit tests: test/importer-tabs-own.test.mjs.
 */

/**
 * The buttons or panels that belong to this tabs module: those not inside one of its own panels
 * (.content-container), where a nested module keeps its buttons and panels.
 */
export function ownItems(items, element) {
  return (items || []).filter((n) => {
    const host = n.parentElement?.closest('.content-container');
    return !host || !element.contains(host);
  });
}

export default ownItems;

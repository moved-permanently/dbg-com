/*
 * www's image map (order 143: Our Story, Was wir tun): the areas of its data-areas JSON become the
 * image-map block's rows: the link (its text the area's alt, or the target page named from its
 * address where the alt says only "hover") and the shape with its numbers.
 * Unit tests: test/importer-image-map.test.mjs.
 */

/** a readable name from an address's last segment: "trading-clearing" -> "Trading clearing" */
export function slugLabel(href) {
  const seg = String(href || '').replace(/\/+$/, '').split('/').pop() || '';
  const words = seg.replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

/** the block rows [{ href, label, area: "circle x,y,r" }]: areas with a target and a known shape */
export function mapRows(areas) {
  return (areas || []).flatMap((a) => {
    // www also writes a rectangle as "rectangle" (annual report 2021's letter picture, order 176)
    const shape = String(a.description || a.shape || '').toLowerCase().replace(/^rectangle$/, 'rect');
    const coords = String(a.coords || '').split(',').map((n) => n.trim()).filter(Boolean);
    const known = (shape === 'circle' && coords.length === 3) || (shape === 'rect' && coords.length === 4);
    if (!a.targetUrl || !known) return [];
    const alt = String(a.alt || '').trim();
    const label = alt && !/^hover$/i.test(alt) ? alt : slugLabel(a.targetUrl);
    return [{ href: a.targetUrl, label, area: `${shape} ${coords.join(',')}` }];
  });
}

export default mapRows;

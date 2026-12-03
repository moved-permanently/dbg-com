import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRows, slugLabel } from '../tools/importer/lib/image-map.js';

// order 143: www's image map (data-areas JSON) becomes the image-map block's rows: the link (its
// text the area's alt, or the target page named from its address when the alt says only "hover")
// and the shape with its numbers
test('slugLabel: a readable name from the target address', () => {
  assert.equal(slugLabel('/dbg-en/about-us/deutsche-boerse-group/trading-clearing'), 'Trading clearing');
  assert.equal(slugLabel('/dbg-de/ueber-uns/x/wachstumskapital/'), 'Wachstumskapital');
  assert.equal(slugLabel(''), '');
});

test('mapRows: one row per area with a target, alt or the address as the link text', () => {
  const rows = mapRows([
    {
      alt: 'hover', description: 'circle', coords: '591,232,92', targetUrl: '/dbg-en/about-us/deutsche-boerse-group/trading-clearing',
    },
    {
      alt: 'Data', description: 'circle', coords: '851, 500, 90', targetUrl: '/dbg-en/about-us/deutsche-boerse-group/data',
    },
    { alt: 'none', description: 'circle', coords: '1,2,3' },
    {
      alt: 'bad', description: 'poly', coords: '1,2,3,4,5,6', targetUrl: '/x',
    },
  ]);
  assert.deepEqual(rows, [
    { href: '/dbg-en/about-us/deutsche-boerse-group/trading-clearing', label: 'Trading clearing', area: 'circle 591,232,92' },
    { href: '/dbg-en/about-us/deutsche-boerse-group/data', label: 'Data', area: 'circle 851,500,90' },
  ]);
  assert.deepEqual(mapRows(undefined), []);
});

// order 176: the annual report 2021's letter picture is a map with one area, written
// "rectangle" on www: the block had no row, so the picture led nowhere (www: to the letter)
test('mapRows: www\'s "rectangle" is a rect area', () => {
  assert.deepEqual(mapRows([{
    alt: 'hover', description: 'rectangle', coords: '0,0,900,450', targetUrl: '/dbg-de/investor-relations/finanzberichte/brief-an-die-aktionaere-2021',
  }]), [{ href: '/dbg-de/investor-relations/finanzberichte/brief-an-die-aktionaere-2021', label: 'Brief an die aktionaere 2021', area: 'rect 0,0,900,450' }]);
  assert.deepEqual(mapRows([{ description: 'rectangle', coords: '0,0,900', targetUrl: '/x' }]), []);
});

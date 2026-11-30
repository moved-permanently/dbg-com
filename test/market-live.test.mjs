import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sortItems, formatPercent, trend } from '../scripts/market.js';
import { chartGeometry, summarize } from '../blocks/price-chart/geometry.js';

// Real answers of the simulated DAX feed, saved on 30 Nov 2026 (meta.mock is true).
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url)));

test('live snapshot has every field the index-snapshot block shows', () => {
  const data = fixture('index-DE0008469008-live.json');
  ['name', 'last', 'change', 'changePercent', 'dayHigh', 'dayLow', 'prevClose', 'time'].forEach((key) => {
    assert.ok(data[key] !== undefined && data[key] !== null, key);
  });
  assert.equal(data.meta.mock, true);
  assert.equal(trend(data.change), data.change > 0 ? 'up' : 'down');
  assert.match(formatPercent(data.changePercent, 'de-DE'), /^[+−]\d+,\d\d %$/);
});

test('live constituents sort on every column of the index-table block', () => {
  const { items } = fixture('index-DE0008469008-constituents-live.json');
  assert.equal(items.length, 40);
  ['name', 'last', 'changePercent', 'volume', 'turnover'].forEach((key) => {
    const sorted = sortItems(items, key, 'asc', 'de-DE');
    assert.equal(sorted.length, 40, key);
    if (key !== 'name') sorted.slice(1).forEach((item, i) => assert.ok(item[key] >= sorted[i][key], key));
  });
});

test('live intraday series fits the session and the plot', () => {
  const { points, prevClose } = fixture('index-DE0008469008-intraday-live.json');
  const g = chartGeometry(points, prevClose, {
    width: 700, height: 300, top: 12, right: 72, bottom: 28, left: 4,
  });
  assert.equal(g.coords.length, points.length);
  assert.ok(g.coords.at(-1).x <= 700 - 72);
  g.coords.forEach((c) => assert.ok(c.y >= 12 && c.y <= 272));
  const s = summarize(points, prevClose);
  assert.ok(s.low <= s.last && s.last <= s.high);
});

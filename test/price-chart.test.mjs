import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  niceTicks, chartGeometry, nearestIndex, hourTicks, summarize,
} from '../blocks/price-chart/geometry.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url)));
const BOX = {
  width: 600, height: 300, top: 10, right: 60, bottom: 30, left: 10,
};

test('nice ticks are round numbers that cover the range', () => {
  assert.deepEqual(niceTicks(25359.51, 25619.03, 4), [25300, 25400, 25500, 25600, 25700]);
  assert.deepEqual(niceTicks(0, 1, 5), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.deepEqual(niceTicks(100, 100, 4), [99, 99.5, 100, 100.5, 101]);
});

test('geometry maps the series into the plot box, previous close included', () => {
  const { points, prevClose } = fixture('index-DE0008469008-intraday.json');
  const g = chartGeometry(points, prevClose, BOX);
  assert.equal(g.coords.length, points.length);
  assert.equal(g.coords[0].x, 10, 'first point at the left edge');
  const xs = g.coords.map((c) => c.x);
  assert.deepEqual(xs, [...xs].sort((a, b) => a - b), 'x grows with time');
  g.coords.forEach((c) => {
    assert.ok(c.y >= 10 && c.y <= 270, `y ${c.y} inside the plot`);
    assert.ok(c.x >= 10 && c.x <= 540, `x ${c.x} inside the plot`);
  });
  const high = g.coords.find((c) => c.v === 25619.03);
  const low = g.coords.find((c) => c.v === 25359.51);
  assert.ok(high.y < low.y, 'higher values are drawn higher');
  assert.ok(g.prevY > high.y && g.prevY < low.y, 'previous close lies between high and low');
  assert.match(g.path, /^M10(\.\d+)?,\d+(\.\d+)?( L\d+(\.\d+)?,\d+(\.\d+)?){7}$/);
  assert.equal(g.yTicks[0].value, 25300);
  assert.equal(g.yTicks.at(-1).y, 10, 'top tick at the top of the plot');
});

test('the time axis spans a full session so the line grows during the day', () => {
  const points = [{ t: '2026-11-30T08:00:00Z', v: 1 }, { t: '2026-11-30T09:00:00Z', v: 2 }];
  const g = chartGeometry(points, 1.5, { ...BOX, sessionMinutes: 510 });
  const plotWidth = 600 - 10 - 60;
  assert.ok(Math.abs(g.coords[1].x - (10 + (plotWidth * 60) / 510)) <= 0.05, 'coordinates are rounded to 0.1 px');
  assert.equal(g.xFrom, Date.parse('2026-11-30T08:00:00Z'));
  assert.equal(g.xTo, Date.parse('2026-11-30T16:30:00Z'));
});

test('one point or no previous close still draws', () => {
  const g = chartGeometry([{ t: '2026-11-30T08:00:00Z', v: 25000 }], null, BOX);
  assert.equal(g.coords.length, 1);
  assert.equal(g.prevY, null);
  assert.match(g.path, /^M10,\d+(\.\d+)?$/);
  assert.equal(chartGeometry([], 1, BOX).path, '');
});

test('nearest point to a pointer position', () => {
  const coords = [{ x: 10 }, { x: 50 }, { x: 90 }, { x: 200 }];
  assert.equal(nearestIndex(coords, 0), 0);
  assert.equal(nearestIndex(coords, 29), 0);
  assert.equal(nearestIndex(coords, 31), 1);
  assert.equal(nearestIndex(coords, 150), 3);
  assert.equal(nearestIndex(coords, 999), 3);
  assert.equal(nearestIndex([], 5), -1);
});

test('full-hour ticks between two times', () => {
  const from = Date.parse('2026-11-30T08:00:00Z');
  const to = Date.parse('2026-11-30T16:30:00Z');
  assert.deepEqual(hourTicks(from, to, 2).map((ms) => new Date(ms).toISOString().slice(11, 16)), ['08:00', '10:00', '12:00', '14:00', '16:00']);
  assert.equal(hourTicks(from + 1, from + 60000, 1).length, 0);
});

test('summary for the text alternative', () => {
  const { points, prevClose } = fixture('index-DE0008469008-intraday.json');
  assert.deepEqual(summarize(points, prevClose), {
    from: '2026-11-30T08:00:00Z',
    to: '2026-11-30T16:50:00Z',
    open: 25607.65,
    high: 25619.03,
    low: 25359.51,
    last: 25373.68,
    changePercent: -0.27,
  });
  assert.equal(summarize([], 1), null);
});

/**
 * chart — the source's data charts (dbx-chart, amCharts), redrawn as inline SVG from authored
 * values. Added by cluster-static.
 *
 * Authored: one row per slice — cell 1 the label, cell 2 the value in the page language
 * (`90,0%` on German pages, `90.0%` on English pages: chartNumber).
 * Variant `donut` (source data-js-type="donut-chart", 400 px high): slices clockwise from
 * 12 o'clock in the source palette, each labelled outside its slice ("label: value").
 * The authored rows stay in the block as a visually hidden list (EW: the values remain
 * the editable source of the drawing).
 *
 * Variant `stacked` (source data-js-type stacked-and-clustered column chart, 400 px high;
 * added by residual-b): the first row names the series (cell 1 empty, then one cell per
 * series), every further row is a category — cell 1 the label (e.g. a year), then one value
 * per series. Columns stack the series bottom-up in the source palette on a gridded value
 * axis, each segment labelled with its value; the legend sits under the category axis: one row
 * when it fits, else centred rows (legendRows; from the third row on the chart grows).
 * Series colours: --chart-color-1 … --chart-color-8 when set (e.g. the Eurex palette), else the
 * group palette.
 *
 * Variant `column-line` (source data-js-type="column-line-mix": Eurex traded contracts and open
 * interest): authored as `stacked` (header row: category name, then two series; one row per
 * category). The first series is drawn as columns on the left axis, the second as a line with
 * points on the right axis, each axis with its own scale; colours --chart-column-color and
 * --chart-line-color (default primary and secondary colour). The values stay in the block as a
 * visually hidden table for assistive tech.
 */
const COLORS = ['#000099', '#0099FF', '#7DCDFF', '#B4E1FF', '#6E6E6E', '#919191', '#AFAFAF', '#D2D2D2'];
const NS = 'http://www.w3.org/2000/svg';

function el(name, attrs) {
  const n = document.createElementNS(NS, name);
  Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, String(v)));
  return n;
}

function arc(cx, cy, r, ri, a0, a1) {
  const p = (rad, a) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(r, a0);
  const [x1, y1] = p(r, a1);
  const [x2, y2] = p(ri, a1);
  const [x3, y3] = p(ri, a0);
  return `M${x0} ${y0}A${r} ${r} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${ri} ${ri} 0 ${large} 0 ${x3} ${y3}Z`;
}

function drawDonut(box, data) {
  const w = box.clientWidth;
  if (!w) return;
  const h = 400;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(115, w / 2 - 60);
  const ri = r * 0.5;
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const svg = el('svg', {
    width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-hidden': 'true',
  });
  let a = 0;
  data.forEach((d, i) => {
    const a1 = a + (d.value / total) * Math.PI * 2;
    svg.append(el('path', { d: arc(cx, cy, r, ri, a, a1 - 0.0001), fill: COLORS[i % COLORS.length] }));
    const mid = (a + a1) / 2;
    const sx = cx + (r + 4) * Math.sin(mid);
    const sy = cy - (r + 4) * Math.cos(mid);
    const ex = cx + (r + 26) * Math.sin(mid);
    const ey = cy - (r + 26) * Math.cos(mid);
    const right = Math.sin(mid) >= 0;
    svg.append(el('path', {
      d: `M${sx} ${sy}L${ex} ${ey}`, stroke: '#404040', 'stroke-width': 1, fill: 'none',
    }));
    const t = el('text', {
      x: ex + (right ? 6 : -6), y: ey - 4, 'text-anchor': right ? 'start' : 'end', class: 'chart-label',
    });
    [`${d.label}:`, d.text].forEach((line, j) => {
      const ts = el('tspan', { x: ex + (right ? 6 : -6), dy: j ? 15 : 0 });
      ts.textContent = line;
      t.append(ts);
    });
    svg.append(t);
    a = a1;
  });
  box.replaceChildren(svg);
}

const isEnglish = (lang) => /^en\b/i.test(lang || '');

/**
 * a chart value in the page language (<html lang>): on English pages "." is the decimal mark and
 * "," groups thousands (90.5, 1,234.5), on German pages the other way round (90,5, 1.234,5);
 * text around the number (%, €, Mrd.) is ignored, no number is 0
 */
export function chartNumber(text, lang) {
  const plain = isEnglish(lang)
    ? String(text ?? '').replace(/,/g, '')
    : String(text ?? '').replace(/\./g, '').replace(',', '.');
  const n = parseFloat((plain.match(/-?\d+(?:\.\d+)?/) || [''])[0]);
  return Number.isFinite(n) ? n : 0;
}

/** the locale of the axis and value labels for the page language */
export const chartLocale = (lang) => (isEnglish(lang) ? 'en-GB' : 'de-DE');

const pageLang = () => document.documentElement.lang;

function niceStep(max) {
  const raw = max / 7;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((m) => m * mag).find((st) => st >= raw) || mag * 10;
}

/**
 * a stacked series colour: --chart-color-1 … --chart-color-8 when the page sets them (the Eurex
 * palette), else the group palette as before
 */
const seriesFill = (j) => `fill: var(--chart-color-${(j % COLORS.length) + 1}, ${COLORS[j % COLORS.length]})`;

/**
 * the legend entries (their widths) in rows of at most `available` px, `gap` between entries on
 * a row, in the authored order; an entry wider than the space gets a row of its own
 */
export function legendRows(widths, available, gap) {
  const rows = [];
  widths.forEach((wd, i) => {
    const row = rows[rows.length - 1];
    if (row && row.width + gap + wd <= available) {
      row.items.push(i);
      row.width += gap + wd;
    } else {
      rows.push({ items: [i], width: wd });
    }
  });
  return rows;
}

/**
 * the class of a stacked segment's value label, or null: a segment with value 0 has no bar to
 * label (its value stays in the hidden list); one too thin for its number gets chart-value-small
 * (a theme can hide those)
 */
export function segmentLabel(value, height) {
  if (!value) return null;
  return height < 16 ? 'chart-value chart-value-small' : 'chart-value';
}

function drawStacked(box, series, cats, lang) {
  const fmt = (n) => n.toLocaleString(chartLocale(lang));
  const w = box.clientWidth;
  if (!w || !cats.length) return;
  const h = 400;
  const pad = {
    top: 15, right: 18, bottom: 62, left: 73,
  };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;
  const total = Math.max(...cats.map((c) => c.values.reduce((a, b) => a + b, 0)), 1);
  const step = niceStep(total);
  const top = Math.ceil(total / step) * step;
  const y = (v) => pad.top + ph - (v / top) * ph;
  const svg = el('svg', {
    width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-hidden': 'true',
  });
  const band = pw / cats.length;
  for (let v = 0; v <= top; v += step) {
    svg.append(el('path', {
      d: `M${pad.left} ${y(v)}H${pad.left + pw}`, stroke: '#e0e0e0', 'stroke-width': 1,
    }));
    const t = el('text', {
      x: pad.left - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'chart-label',
    });
    t.textContent = fmt(v);
    svg.append(t);
  }
  cats.forEach((c, i) => {
    const x0 = pad.left + i * band;
    svg.append(el('path', {
      d: `M${x0} ${pad.top}V${pad.top + ph}`, stroke: '#e0e0e0', 'stroke-width': 1,
    }));
    const bx = x0 + band * 0.14;
    const bw = band * 0.72;
    let acc = 0;
    c.values.forEach((v, j) => {
      const yTop = y(acc + v);
      svg.append(el('rect', {
        x: bx,
        y: yTop,
        width: bw,
        height: y(acc) - yTop,
        fill: COLORS[j % COLORS.length],
        style: seriesFill(j),
      }));
      const cls = segmentLabel(v, y(acc) - yTop);
      if (cls) {
        const t = el('text', {
          x: bx + bw / 2, y: (yTop + y(acc)) / 2 + 4, 'text-anchor': 'middle', class: cls,
        });
        t.textContent = fmt(v);
        svg.append(t);
      }
      acc += v;
    });
    const t = el('text', {
      x: x0 + band / 2, y: pad.top + ph + 16, 'text-anchor': 'middle', class: 'chart-label',
    });
    t.textContent = c.label;
    svg.append(t);
  });
  // in the document already, so the legend texts can be measured
  box.replaceChildren(svg);
  const legend = el('g', { class: 'chart-legend' });
  let lx = 0;
  const offsets = [];
  const texts = [];
  series.forEach((name, j) => {
    offsets.push(lx);
    const g = el('g', { transform: `translate(${lx} 0)` });
    g.append(el('rect', {
      x: 0,
      y: 0,
      width: 12,
      height: 12,
      rx: 2,
      fill: COLORS[j % COLORS.length],
      style: seriesFill(j),
    }));
    const t = el('text', { x: 17, y: 11, class: 'chart-label' });
    t.textContent = name;
    g.append(t);
    legend.append(g);
    texts.push(t);
    lx += 17 + name.length * 6.6 + 30;
  });
  const lx0 = pad.left + (pw - lx + 30) / 2;
  legend.setAttribute('transform', `translate(${lx0} ${pad.top + ph + 28})`);
  svg.append(legend);
  // the entries as drawn (swatch and measured text; the estimate when the box is not rendered)
  const widths = texts.map((t, j) => 17 + (t.getComputedTextLength() || series[j].length * 6.6));
  const fits = lx0 >= 0 && widths.every((wd, j) => lx0 + offsets[j] + wd <= w);
  if (fits) return; // one row as before
  // too wide for the chart (phones, long series names): rows, each centred
  const rows = legendRows(widths, w - 16, 30);
  rows.forEach((row, r) => {
    let x = Math.max(8, (w - row.width) / 2);
    row.items.forEach((j) => {
      legend.children[j].setAttribute('transform', `translate(${x} ${r * 20})`);
      x += widths[j] + 30;
    });
  });
  legend.setAttribute('transform', `translate(0 ${pad.top + ph + (rows.length > 1 ? 26 : 28)})`);
  const extra = Math.max(0, rows.length - 2) * 20; // a third row and more: the chart grows
  if (extra) {
    svg.setAttribute('height', h + extra);
    svg.setAttribute('viewBox', `0 0 ${w} ${h + extra}`);
  }
}

function decorateStacked(block) {
  const lang = pageLang();
  const [head, ...rows] = [...block.children].map((r) => [...r.children]
    .map((c) => c.textContent.trim()));
  const series = (head || []).slice(1);
  const cats = rows.filter((r) => r[0]).map((r) => ({
    label: r[0], texts: r.slice(1), values: series.map((_, j) => chartNumber(r[j + 1], lang)),
  }));
  const list = document.createElement('ul');
  list.className = 'chart-data';
  cats.forEach((c) => {
    const li = document.createElement('li');
    li.textContent = `${c.label}: ${series.map((n, j) => `${n} ${c.texts[j] || ''}`).join(', ')}`;
    list.append(li);
  });
  const box = document.createElement('div');
  box.className = 'chart-canvas';
  block.replaceChildren(box, list);
  if (window.ResizeObserver) {
    new ResizeObserver(() => drawStacked(box, series, cats, lang)).observe(box);
  }
  // the legend is laid out from measured text: draw again when web fonts finish loading (the
  // site fonts load after the block, and the fallback font measures differently)
  document.fonts?.addEventListener?.('loadingdone', () => drawStacked(box, series, cats, lang));
}

/** the decimals a tick label needs for an axis step (0.2 -> 1, 0.25 -> 2, 10000 -> 0) */
export function axisDecimals(step) {
  const t = String(+Number(step).toPrecision(12));
  return t.includes('.') ? t.split('.')[1].length : 0;
}

const roundTop = (max) => {
  const step = niceStep(max || 1);
  return { step, top: Math.max(step, Math.ceil((max || 0) / step) * step) };
};

/**
 * the column-line chart model from the authored rows: the first series as columns, the second as
 * the line, numbers read in the page language, each axis with its own round top and step
 */
export function columnLineModel(head = [], rows = [], lang = '') {
  const cats = rows.filter((r) => r && r[0]).map((r) => ({
    label: r[0], texts: [r[1] || '', r[2] || ''], column: chartNumber(r[1], lang), line: chartNumber(r[2], lang),
  }));
  const col = roundTop(Math.max(0, ...cats.map((c) => c.column)));
  const lin = roundTop(Math.max(0, ...cats.map((c) => c.line)));
  return {
    category: head[0] || '',
    columns: { name: head[1] || '', ...col },
    line: { name: head[2] || '', ...lin },
    cats,
  };
}

function drawColumnLine(box, m, lang) {
  const tick = (n, step) => {
    const d = axisDecimals(step);
    const opts = { minimumFractionDigits: d, maximumFractionDigits: d };
    return n.toLocaleString(chartLocale(lang), opts);
  };
  const w = box.clientWidth;
  if (!w || !m.cats.length) return;
  const h = 400;
  const pad = {
    top: 15, right: 64, bottom: 62, left: 56,
  };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;
  const yl = (v) => pad.top + ph - (v / m.columns.top) * ph;
  const yr = (v) => pad.top + ph - (v / m.line.top) * ph;
  const svg = el('svg', {
    width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-hidden': 'true',
  });
  for (let v = 0; v <= m.columns.top + 1e-9; v += m.columns.step) {
    svg.append(el('path', { d: `M${pad.left} ${yl(v)}H${pad.left + pw}`, class: 'chart-grid' }));
    const t = el('text', {
      x: pad.left - 8, y: yl(v) + 4, 'text-anchor': 'end', class: 'chart-label',
    });
    t.textContent = tick(+v.toFixed(6), m.columns.step);
    svg.append(t);
  }
  for (let v = 0; v <= m.line.top + 1e-9; v += m.line.step) {
    const t = el('text', {
      x: pad.left + pw + 8, y: yr(v) + 4, 'text-anchor': 'start', class: 'chart-label chart-label-line',
    });
    t.textContent = tick(+v.toFixed(6), m.line.step);
    svg.append(t);
  }
  const band = pw / m.cats.length;
  const every = Math.max(1, Math.ceil(48 / band)); // narrow screens: every n-th category label
  const points = [];
  m.cats.forEach((c, i) => {
    const x0 = pad.left + i * band;
    const bw = band * 0.6;
    svg.append(el('rect', {
      x: x0 + (band - bw) / 2, y: yl(c.column), width: bw, height: Math.max(0, pad.top + ph - yl(c.column)), class: 'chart-column',
    }));
    points.push([x0 + band / 2, yr(c.line)]);
    const t = el('text', {
      x: x0 + band / 2, y: pad.top + ph + 16, 'text-anchor': 'middle', class: 'chart-label',
    });
    t.textContent = c.label;
    if (i % every === 0) svg.append(t);
  });
  svg.append(el('path', { d: points.map(([x, yy], i) => `${i ? 'L' : 'M'}${x} ${yy}`).join(''), class: 'chart-line' }));
  points.forEach(([x, yy]) => svg.append(el('circle', {
    cx: x, cy: yy, r: 4, class: 'chart-point',
  })));
  const legend = el('g', { class: 'chart-legend' });
  const g1 = el('g', {});
  g1.append(el('rect', {
    x: 0, y: 0, width: 12, height: 12, rx: 2, class: 'chart-column',
  }));
  const t1 = el('text', { x: 17, y: 11, class: 'chart-label' });
  t1.textContent = m.columns.name;
  g1.append(t1);
  const w1 = 17 + m.columns.name.length * 6.6 + 30;
  const w2 = 24 + m.line.name.length * 6.6;
  const twoLines = w1 + w2 > w - 16; // the legend on two lines when it does not fit
  const off = twoLines ? 0 : w1;
  const g2 = el('g', { transform: `translate(${off} ${twoLines ? 20 : 0})` });
  g2.append(el('path', { d: 'M0 6H18', class: 'chart-line' }));
  g2.append(el('circle', {
    cx: 9, cy: 6, r: 4, class: 'chart-point',
  }));
  const t2 = el('text', { x: 24, y: 11, class: 'chart-label' });
  t2.textContent = m.line.name;
  g2.append(t2);
  legend.append(g1, g2);
  const lw = twoLines ? Math.max(w1 - 30, w2) : w1 + w2;
  legend.setAttribute('transform', `translate(${Math.max(8, pad.left + (pw - lw) / 2)} ${pad.top + ph + (twoLines ? 26 : 34)})`);
  svg.append(legend);
  box.replaceChildren(svg);
}

function decorateColumnLine(block) {
  const lang = pageLang();
  const [head, ...rows] = [...block.children].map((r) => [...r.children]
    .map((c) => c.textContent.trim()));
  const m = columnLineModel(head, rows, lang);
  // the values for assistive tech: a real table, visually hidden (the SVG is aria-hidden); the
  // hiding sits on a wrapper, a table ignores the 1px width and would widen phone pages
  const table = document.createElement('table');
  const hidden = document.createElement('div');
  hidden.className = 'chart-data';
  hidden.append(table);
  const tr = document.createElement('tr');
  [m.category, m.columns.name, m.line.name].forEach((n) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = n;
    tr.append(th);
  });
  const thead = document.createElement('thead');
  thead.append(tr);
  const tbody = document.createElement('tbody');
  m.cats.forEach((c) => {
    const row = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = c.label;
    row.append(th);
    c.texts.forEach((t) => {
      const td = document.createElement('td');
      td.textContent = t;
      row.append(td);
    });
    tbody.append(row);
  });
  table.append(thead, tbody);
  const box = document.createElement('div');
  box.className = 'chart-canvas';
  block.replaceChildren(box, hidden);
  if (window.ResizeObserver) {
    new ResizeObserver(() => drawColumnLine(box, m, lang)).observe(box);
  }
}

export default function decorate(block) {
  if (block.classList.contains('column-line')) {
    decorateColumnLine(block);
    return;
  }
  if (block.classList.contains('stacked')) {
    decorateStacked(block);
    return;
  }
  const lang = pageLang();
  const data = [...block.children].map((row) => {
    const [l, v] = [...row.children].map((c) => c.textContent.trim());
    return { label: l || '', text: v || '', value: chartNumber(v, lang) };
  }).filter((d) => d.label && d.value > 0);
  const list = document.createElement('ul');
  list.className = 'chart-data';
  data.forEach((d) => {
    const li = document.createElement('li');
    li.textContent = `${d.label}: ${d.text}`;
    list.append(li);
  });
  const box = document.createElement('div');
  box.className = 'chart-canvas';
  block.replaceChildren(box, list);
  if (block.classList.contains('donut') && window.ResizeObserver) {
    new ResizeObserver(() => drawDonut(box, data)).observe(box);
  }
}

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
 * axis, each segment labelled with its value; the legend sits under the category axis.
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
        x: bx, y: yTop, width: bw, height: y(acc) - yTop, fill: COLORS[j % COLORS.length],
      }));
      const t = el('text', {
        x: bx + bw / 2, y: (yTop + y(acc)) / 2 + 4, 'text-anchor': 'middle', class: 'chart-value',
      });
      t.textContent = fmt(v);
      svg.append(t);
      acc += v;
    });
    const t = el('text', {
      x: x0 + band / 2, y: pad.top + ph + 16, 'text-anchor': 'middle', class: 'chart-label',
    });
    t.textContent = c.label;
    svg.append(t);
  });
  const legend = el('g', { class: 'chart-legend' });
  let lx = 0;
  series.forEach((name, j) => {
    const g = el('g', { transform: `translate(${lx} 0)` });
    g.append(el('rect', {
      x: 0, y: 0, width: 12, height: 12, rx: 2, fill: COLORS[j % COLORS.length],
    }));
    const t = el('text', { x: 17, y: 11, class: 'chart-label' });
    t.textContent = name;
    g.append(t);
    legend.append(g);
    lx += 17 + name.length * 6.6 + 30;
  });
  const lx0 = pad.left + (pw - lx + 30) / 2;
  legend.setAttribute('transform', `translate(${lx0} ${pad.top + ph + 28})`);
  svg.append(legend);
  box.replaceChildren(svg);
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
}

export default function decorate(block) {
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

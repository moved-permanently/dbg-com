/*
 * www chart data (dbx-chart chartbox JSON) -> rows of the chart block.
 * Unit tests: test/importer-chart.test.mjs.
 *
 * The chart block reads values the German way ("." thousands, "," decimals), so values are
 * written with a decimal comma; English pages drop the decimals of whole numbers (90%).
 */

const VARIANTS = { 'donut-chart': 'donut', 'stacked-and-clustered-column-chart': 'stacked' };

/** the chart block variant of a www chart type (data-js-type), or null */
export const chartVariant = (type) => VARIANTS[type] || null;

const percent = (v, lang) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v ?? '');
  const s = lang === 'en' && Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
  return `${s}%`;
};

/** the chart block's rows for a www chart type and its chartbox data */
export function chartRows(type, data, lang) {
  if (!Array.isArray(data) || !data.length) return [];
  const variant = chartVariant(type);
  if (variant === 'donut') {
    return (data[0] || []).map((s) => [String(s.label ?? ''), percent(s.labelValue, lang)]);
  }
  if (variant === 'stacked') {
    const series = (data[0] || []).slice(1).map((s) => String(s.xAxis ?? ''));
    const rows = data.map((cat) => [String(cat[0]?.yAxis ?? ''), ...cat.slice(1).map((s) => String(s.yAxis ?? ''))]);
    return [['', ...series], ...rows];
  }
  return [];
}

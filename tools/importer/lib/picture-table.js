/**
 * A www table of pictures (order 176). The table builder drops pictures in cells (the career
 * pages' company logo beside text), but the annual report 2021 pages show their key figures as
 * tables of three pictures (Finanzielle / Nicht-finanzielle Leistungsindikatoren), which then
 * vanished. A table whose cells hold only pictures or nothing (at least one picture, no text
 * beside it) keeps its pictures. rows: per row, per cell { text, media }.
 */
const hasText = (c) => !!String(c?.text || '').replace(/[\s\u00a0\u200b]+/g, '');

export function pictureTable(rows = []) {
  const cells = rows.flat();
  return cells.some((c) => c?.media) && !cells.some(hasText);
}

export default pictureTable;

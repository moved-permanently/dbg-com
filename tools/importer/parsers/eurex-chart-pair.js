/* eslint-disable */
/* global WebImporter */
/**
 * A dbx row of two charts next to each other (DAX, EURO STOXX 50, STOXX) -> its own section:
 * heading + chart, heading + chart, with Section Metadata `style | chart-pair` (`wide-second`
 * when the source gives the second chart two thirds, as STOXX's sector chart). styles/eurex.css
 * puts the two side by side from desktop width and stacks them on phones.
 */
import { block, frag, heading, hr, txt } from './eurex-utils.js';
import chartParser from './eurex-chart.js';

export default function parse(element, ctx) {
  const { document } = ctx;
  const cols = [...element.children].filter((c) => c.querySelector('.dbx-chart'));
  const out = [hr(document)];
  cols.forEach((col) => {
    const h = col.querySelector('h2, h3');
    if (h && txt(h)) out.push(heading(document, 2, txt(h)));
    const chart = col.querySelector('.dbx-chart');
    const holder = document.createElement('div');
    holder.append(chart);
    chartParser(chart, ctx);
    out.push(...holder.childNodes);
  });
  const wide = /dbx-col-xl-8/.test(cols[1] ? cols[1].className : '');
  out.push(block(document, 'Section Metadata', [['style', wide ? 'chart-pair, wide-second' : 'chart-pair']]));
  out.push(hr(document));
  element.replaceWith(frag(document, out));
}

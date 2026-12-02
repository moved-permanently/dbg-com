/**
 * graphql-example (order 84): example queries against the read-only GraphQL endpoint
 * (POST /api/graphql, docs/api/README.md), each with its live answer and how long it took.
 * Rows: `title | query` (the query as text or a code block; a row with one cell is a query alone).
 * The examples run one after another when the block loads; "Run again" repeats one.
 */
import { loadCSS } from '../../scripts/aem.js';
import { apiUrl, API_TIMEOUT_MS } from '../../scripts/api.js';
import { el, pageLang, nextId } from '../../scripts/market.js';
import {
  graphqlRequest, getPath, cleanQuery, formatAnswer, timingLine, label, rateCost,
} from './graphql-core.js';

/** the query text of a cell: a code block, else its paragraphs line by line */
function queryText(cell) {
  if (!cell) return '';
  const code = cell.querySelector('pre, code');
  if (code) return cleanQuery(code.textContent);
  const paragraphs = [...cell.querySelectorAll('p')];
  if (paragraphs.length) return cleanQuery(paragraphs.map((p) => p.innerText ?? p.textContent).join('\n'));
  return cleanQuery(cell.innerText ?? cell.textContent);
}

function readExamples(block) {
  const examples = [...block.children].map((row) => {
    const cells = [...row.children];
    const queryCell = cells.length > 1 ? cells[1] : cells[0];
    return {
      title: cells.length > 1 ? cells[0].textContent.trim() : '',
      query: queryText(queryCell),
    };
  }).filter((e) => e.query);
  block.textContent = '';
  return examples;
}

async function run(example, view, lang) {
  // busy: the button stays focusable (aria-disabled, not disabled), so a keyboard user who
  // pressed "Run again" keeps their place; a second press while it runs does nothing
  if (view.item.getAttribute('aria-busy') === 'true') return;
  const { path, init } = graphqlRequest(example.query);
  view.item.setAttribute('aria-busy', 'true');
  view.run.setAttribute('aria-disabled', 'true');
  view.timing.textContent = label('loading', lang);
  const started = performance.now();
  try {
    const signal = AbortSignal.timeout(API_TIMEOUT_MS);
    const resp = await fetch(apiUrl(path), { ...init, signal });
    const body = await resp.json().catch(() => ({}));
    const ms = performance.now() - started;
    const { text, more } = formatAnswer(body);
    view.answer.textContent = more ? `${text}\n${label('more', lang, { n: more })}` : text;
    // the cost the rate limit counted (order 122; readable on other origins via CORS expose)
    view.timing.textContent = timingLine(ms, resp.status, lang, rateCost(resp.headers.get('x-rate-limit')));
    view.item.classList.toggle('has-errors', !resp.ok || Boolean(body.errors));
  } catch (error) {
    view.answer.textContent = '';
    view.timing.textContent = label('failed', lang, { message: error?.message || String(error) });
    view.item.classList.add('has-errors');
  } finally {
    view.item.removeAttribute('aria-busy');
    view.run.removeAttribute('aria-disabled');
  }
}

function renderExample(example, index, lang) {
  const item = el('section', 'graphql-example-item');
  const headId = nextId('graphql-example');
  const head = el('h2', '', example.title || label('example', lang, { n: index + 1 }));
  head.id = headId;
  item.setAttribute('aria-labelledby', headId);

  const cols = el('div', 'graphql-example-cols');
  const queryCol = el('div', 'graphql-example-col');
  const queryPre = el('pre', 'graphql-example-query');
  queryPre.append(el('code', '', example.query));
  queryPre.tabIndex = 0;
  queryPre.setAttribute('aria-label', `${label('query', lang)}: ${head.textContent}`);
  queryCol.append(el('h3', '', label('query', lang)), queryPre);

  const answerCol = el('div', 'graphql-example-col');
  const answer = el('code');
  const answerPre = el('pre', 'graphql-example-answer');
  answerPre.append(answer);
  answerPre.tabIndex = 0;
  answerPre.setAttribute('aria-label', `${label('answer', lang)}: ${head.textContent}`);
  const timing = el('p', 'graphql-example-timing');
  timing.setAttribute('role', 'status');
  answerCol.append(el('h3', '', label('answer', lang)), answerPre, timing);
  cols.append(queryCol, answerCol);

  const actions = el('p', 'graphql-example-actions');
  const runButton = el('button', 'graphql-example-run', label('run', lang));
  runButton.type = 'button';
  const getLink = el('a', 'graphql-example-get', label('get', lang));
  getLink.href = apiUrl(getPath(example.query));
  actions.append(runButton, getLink);

  item.append(head, cols, actions);
  const view = {
    item, answer, timing, run: runButton,
  };
  runButton.addEventListener('click', () => run(example, view, lang));
  return { item, view };
}

export default async function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const examples = readExamples(block);
  const rendered = examples.map((example, i) => renderExample(example, i, lang));
  block.append(...rendered.map((r) => r.item));
  // one after another: the answers (and their times) don't compete with each other
  const runAll = async () => {
    // eslint-disable-next-line no-restricted-syntax
    for (const [i, r] of rendered.entries()) {
      // eslint-disable-next-line no-await-in-loop
      await run(examples[i], r.view, lang);
    }
  };
  runAll();
}

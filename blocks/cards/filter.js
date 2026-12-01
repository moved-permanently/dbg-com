/**
 * cards variant tags: www's topic filter row on Insights ("Alle (220)", "Podcasts (56)" …), built
 * from the topics the cards in the page carry; no requests. Pure parts, tested in
 * test/cards-filter.test.mjs.
 */

const PARAM = 'topic';

/** the filter row gives a button to topics on at least this many cards (www shows 12 buttons) */
export const MIN_CARDS = 3;

/**
 * One entry per topic with the number of cards that carry it, the most frequent first; ties keep
 * the order in which the topics first appear in the page.
 * @param {string[][]} tagLists each card's topics
 * @param {number} [min] only topics on at least this many cards
 * @returns {{topic: string, count: number}[]}
 */
export function topicCounts(tagLists, min = 1) {
  const counts = new Map();
  (tagLists || []).forEach((tags) => {
    new Set(tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
  });
  return [...counts].map(([topic, count], i) => ({ topic, count, i }))
    .filter((x) => x.count >= min)
    .sort((a, b) => b.count - a.count || a.i - b.i)
    .map(({ topic, count }) => ({ topic, count }));
}

/**
 * The topics that get a button: those on at least min cards, plus the active topic when it is
 * smaller (opened from a shared link), at the end.
 * @param {string[][]} tagLists each card's topics
 * @param {string|null} active the active topic
 * @param {number} [min]
 * @returns {{topic: string, count: number}[]}
 */
export function rowTopics(tagLists, active, min = MIN_CARDS) {
  const row = topicCounts(tagLists, min);
  if (active && !row.some((x) => x.topic === active)) {
    const extra = topicCounts(tagLists).find((x) => x.topic === active);
    if (extra) row.push(extra);
  }
  return row;
}

/**
 * The topic in the address (?topic=…) when the page has it, else null (all cards).
 * @param {string} search location.search
 * @param {string[]} topics the page's topics
 * @returns {string|null}
 */
export function activeTopic(search, topics) {
  const t = new URLSearchParams(search || '').get(PARAM);
  return t && (topics || []).includes(t) ? t : null;
}

/**
 * The address with the topic set (or removed for null), other parameters and the anchor kept.
 * @param {string} href the current address
 * @param {string|null} topic
 * @returns {string}
 */
export function filterHref(href, topic) {
  const url = new URL(href);
  if (topic) url.searchParams.set(PARAM, topic); else url.searchParams.delete(PARAM);
  return url.toString();
}

/**
 * The indexes of the cards that carry the topic; without a topic, every card.
 * @param {string[][]} tagLists each card's topics
 * @param {string|null} topic
 * @returns {number[]}
 */
export function matching(tagLists, topic) {
  return (tagLists || []).map((tags, i) => (!topic || (tags || []).includes(topic) ? i : -1))
    .filter((i) => i >= 0);
}

const TEXTS = {
  de: {
    all: 'Alle', group: 'Beiträge nach Thema filtern', one: 'Beitrag', many: 'Beiträge', on: 'zum Thema',
  },
  en: {
    all: 'All', group: 'Filter articles by topic', one: 'article', many: 'articles', on: 'on',
  },
};

/**
 * The filter row's texts in the page language: the buttons ("Alle (153)", "Podcast (53)"), the
 * group's name and what a screen reader hears after a change ("53 Beiträge zum Thema Podcast").
 * @param {string} lang the page language (de…, else English)
 */
export function filterLabels(lang) {
  const x = String(lang || '').toLowerCase().startsWith('de') ? TEXTS.de : TEXTS.en;
  return {
    all: (n) => `${x.all} (${n})`,
    topic: (t, n) => `${t} (${n})`,
    group: x.group,
    status: (n, t) => (t
      ? `${n} ${n === 1 ? x.one : x.many} ${x.on} ${t}`
      : `${x.all} ${n} ${x.many}`),
  };
}

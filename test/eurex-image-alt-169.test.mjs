import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const blob = (id, name) => `https://www.eurex.com/resource/blob/${id}/0000/data/${name}`;
const PLACEHOLDER = 'This is an embedded image';

// order 169: the published pages that kept www's placeholder alt. Pictures that carry meaning get
// their words: a link's only content, key figures, diagrams; portraits and event photos (names in
// the text beside them) are decorative and get an empty alt
test('imageAlt: the forum key figures, the speakers link and three diagrams get their words', () => {
  assert.equal(imageAlt(blob(5105274, 'insights.png'), PLACEHOLDER), 'Derivatives Insights Asia 2026 in figures: 197 total unique attendees, 6 sessions, 26 speakers, 10 sponsors and partners');
  assert.equal(imageAlt(blob(5285452, 'event-insights.jpg'), PLACEHOLDER), 'Derivatives Insights US 2026 in figures: 91 total unique attendees, 5 sessions, 19 speakers, 7 sponsors and partners');
  assert.equal(imageAlt(blob(5105426, 'see-all-speakers-link.jpg'), PLACEHOLDER), 'See all speakers');
  assert.match(imageAlt(blob(3714106, 'visual.png'), PLACEHOLDER), /^Volatility interruption: /);
  assert.match(imageAlt(blob(4788574, 'workflow.png'), PLACEHOLDER), /^Sponsored access workflow: /);
  assert.match(imageAlt(blob(4859942, 'W66-ESU-DE.png'), PLACEHOLDER, 'de'), /^Parameter zur Berechnung des ESU-Entgelts/);
});

test('imageAlt: a portrait with the placeholder alt becomes decorative', () => {
  assert.equal(imageAlt(blob(5105300, 'bettina.jpg'), PLACEHOLDER), '');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedSource, sectionsToHtml } from '../scripts/shared-content.js';

const GROUP = 'deutsche-boerse.goeslive.today';
const EUREX = 'eurex.goeslive.today';

test('sharedSource: a path or a link to the own host is a fragment of this site (.plain.html)', () => {
  assert.deepEqual(sharedSource('/fragments/shared/press-contact-en', GROUP), { kind: 'local', path: '/fragments/shared/press-contact-en' });
  assert.deepEqual(sharedSource(`https://${GROUP}/fragments/shared/press-contact-en`, GROUP), { kind: 'local', path: '/fragments/shared/press-contact-en' });
  assert.deepEqual(sharedSource('/fragments/x.plain.html', 'localhost'), { kind: 'local', path: '/fragments/x' });
});

test('sharedSource: a link to the other brand host goes through that host\'s content API (CORS)', () => {
  assert.deepEqual(sharedSource(`https://${GROUP}/fragments/shared/press-contact-en`, EUREX), { kind: 'api', url: `https://${GROUP}/api/content/fragments/shared/press-contact-en` });
  assert.deepEqual(sharedSource(`https://${EUREX}/fragments/legal`, GROUP), { kind: 'api', url: `https://${EUREX}/api/content/fragments/legal` });
});

test('sharedSource: previews of a site read its content from its brand host', () => {
  // an Eurex preview page shows the group fragment from the group host
  assert.deepEqual(sharedSource(`https://${GROUP}/fragments/shared/press-contact-en`, 'main--dbg-eurex--moved-permanently.aem.page'), { kind: 'api', url: `https://${GROUP}/api/content/fragments/shared/press-contact-en` });
  // a link to the group's own preview host from an Eurex page: the group's brand host
  assert.deepEqual(sharedSource('https://main--dbg-com--moved-permanently.aem.live/fragments/a', EUREX), { kind: 'api', url: `https://${GROUP}/api/content/fragments/a` });
  // on the group preview, a group link is this site's own fragment
  assert.deepEqual(sharedSource(`https://${GROUP}/fragments/a`, 'main--dbg-com--moved-permanently.aem.page'), { kind: 'local', path: '/fragments/a' });
  // local development: another brand's fragment through its API
  assert.deepEqual(sharedSource(`https://${EUREX}/fragments/a`, 'localhost'), { kind: 'api', url: `https://${EUREX}/api/content/fragments/a` });
});

test('sharedSource: anything else is refused (other hosts, other schemes, no path)', () => {
  ['https://example.com/fragments/a', 'http://deutsche-boerse.goeslive.today/fragments/a', 'javascript:alert(1)', '', '//evil.example/x', 'https://main--other--someone.aem.page/fragments/a', `https://${GROUP}/`]
    .forEach((href) => assert.equal(sharedSource(href, EUREX), null, href));
});

test('sectionsToHtml: the content API\'s sections back as authored section markup', () => {
  const html = sectionsToHtml([
    { metadata: {}, content: [{ type: 'default', html: '<h2>Press contact</h2>' }, { type: 'block', name: 'teaser-grid', variants: ['cols-2', 'contact', 'person'], rows: [['<h3>Media Relations</h3><p>+49 69 211-0</p>']] }] },
    { metadata: { style: 'blue' }, content: [{ type: 'default', html: '<p>Note</p>' }] },
  ]);
  assert.equal(html, '<div><h2>Press contact</h2><div class="teaser-grid cols-2 contact person"><div><div><h3>Media Relations</h3><p>+49 69 211-0</p></div></div></div></div>'
    + '<div><p>Note</p><div class="section-metadata"><div><div>style</div><div>blue</div></div></div></div>');
});

test('sectionsToHtml: block names and variants are reduced to class-safe words; empty sections dropped', () => {
  const html = sectionsToHtml([
    { metadata: {}, content: [{ type: 'block', name: 'Teaser Grid"><script>', variants: ['cols-2', 'x" onload="y'], rows: [['a', 'b']] }] },
    { metadata: {}, content: [] },
  ]);
  assert.equal(html, '<div><div class="teaser-grid-script cols-2 x-onload-y"><div><div>a</div><div>b</div></div></div></div>');
  assert.equal(sectionsToHtml(null), '');
});

/**
 * embed: third-party frames that set cookies load only after a click on a placeholder (order 73:
 * the walls.io social wall set AWSALBCORS, best practices 77). EQS teasers, YouTube and Deutsche
 * Börse's own frames (xms) are not listed and load as before.
 * Unit tests: test/embed-consent.test.mjs.
 */

const PROVIDERS = [
  { hosts: ['walls.io'], name: 'walls.io', kind: 'social' },
  { hosts: ['google.com'], name: 'Google', kind: 'content' },
];

/** the provider a frame URL needs a click for ({ name, kind }), or null */
export function consentProvider(href) {
  let host;
  try {
    host = new URL(String(href || '')).hostname.toLowerCase();
  } catch (e) {
    return null;
  }
  const hit = PROVIDERS.find((p) => p.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
  return hit ? { name: hit.name, kind: hit.kind } : null;
}

const TEXT = {
  de: {
    social: {
      button: (n) => `Social Wall von ${n} laden`,
      note: (n) => `Erst nach dem Klick wird die Social Wall von ${n} geladen; ${n} kann dabei Cookies setzen.`,
      link: (n) => `Social Wall direkt bei ${n} öffnen`,
    },
    content: {
      button: (n) => `Inhalt von ${n} laden`,
      note: (n) => `Erst nach dem Klick wird der Inhalt von ${n} geladen; ${n} kann dabei Cookies setzen.`,
      link: (n) => `Inhalt direkt bei ${n} öffnen`,
    },
  },
  en: {
    social: {
      button: (n) => `Load social wall from ${n}`,
      note: (n) => `The social wall is loaded from ${n} only after the click; ${n} may set cookies.`,
      link: (n) => `Open the social wall on ${n}`,
    },
    content: {
      button: (n) => `Load content from ${n}`,
      note: (n) => `The content is loaded from ${n} only after the click; ${n} may set cookies.`,
      link: (n) => `Open the content on ${n}`,
    },
  },
};

/** the placeholder's words in the page language ("en-GB", "de"; German when unknown) */
export function consentText(provider, lang = 'de') {
  const set = TEXT[String(lang || '').toLowerCase().split('-')[0]] || TEXT.de;
  const t = set[provider?.kind] || set.content;
  const name = provider?.name || '';
  return { button: t.button(name), note: t.note(name), link: t.link(name) };
}

export default consentProvider;

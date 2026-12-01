import { graphql } from '../../../lib/api.mjs';
import { pressList, pressQuery } from '../../../lib/map.mjs';

export const dynamicParams = false;
export function generateStaticParams() {
  return [{ lang: 'en' }, { lang: 'de' }];
}

const TEXT = {
  en: {
    title: 'Press releases', source: 'Source', asOf: 'as of', of: 'of', more: 'the newest; the full list is on www.deutsche-boerse.com', showcase: 'on the showcase', links: 'Links marked "on the showcase" go to the showcase\'s own copy of the release; the others to www.deutsche-boerse.com.',
  },
  de: {
    title: 'Pressemitteilungen', source: 'Quelle', asOf: 'Stand', of: 'von', more: 'die neuesten; die ganze Liste steht auf www.deutsche-boerse.com', showcase: 'im Showcase', links: 'Links mit „im Showcase“ führen zur eigenen Kopie der Mitteilung im Showcase, die anderen zu www.deutsche-boerse.com.',
  },
};
const fmt = (lang, n) => new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB').format(n);

export default async function Press({ params }) {
  const { lang } = await params;
  const t = TEXT[lang];
  const list = pressList(await graphql(pressQuery(lang)));
  return (
    <div lang={lang}>
      <h1>{t.title}</h1>
      <ul>
        {list.items.map((item) => (
          <li key={item.url || item.title}>
            <time dateTime={item.date}>{item.date}</time>
            {' · '}
            {item.url ? <a href={item.url}>{item.title}</a> : item.title}
            {item.showcase ? <span className="note"> ({t.showcase})</span> : null}
          </li>
        ))}
      </ul>
      {list.more ? (
        <p className="note">
          {list.items.length}{list.total ? ` ${t.of} ${fmt(lang, list.total)}` : ''}: {t.more}
        </p>
      ) : null}
      <p className="note">{t.links}</p>
      <p className="note">{t.source}: {list.source}, {t.asOf} {list.asOf} (GraphQL <code>news(source: DBG_PRESS)</code>, read when this site was built)</p>
    </div>
  );
}

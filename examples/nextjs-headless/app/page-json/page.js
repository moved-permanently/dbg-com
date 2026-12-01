import { graphql } from '../../lib/api.mjs';
import { PAGE_QUERY, pageView } from '../../lib/map.mjs';
import Nodes from '../../components/Nodes';

const PATH = '/dbg-en/about-us/deutsche-boerse-group';

export default async function PageFromJson() {
  // one API since order 111: the page's content from GraphQL (page(path:) { content })
  const page = pageView(await graphql(PAGE_QUERY, { path: PATH }));
  return (
    <article lang={page.lang || undefined}>
      <p className="note">
        Rendered from GraphQL <code>page(path: "{page.path}") {'{ content }'}</code>; the published page: <a href={page.url}>{page.url}</a>
      </p>
      {page.sections.map((section, s) => (
        <section key={s}>
          {section.items.map((item, i) => {
            if (item.type === 'content') return <Nodes key={i} nodes={item.nodes} />;
            return (
              <div key={i} className="block">
                <p className="block-name">{item.name}{item.variants.length ? ` (${item.variants.join(', ')})` : ''}</p>
                {item.entries ? (
                  <ul className="entries">
                    {item.entries.map((e, k) => (
                      <li key={k} className="entry">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {e.image ? <img src={e.image.src} alt={e.image.alt} width={e.image.width} height={e.image.height} loading="lazy" /> : null}
                        {e.title ? <p className="entry-title">{e.link ? <a href={e.link.href}>{e.title}</a> : e.title}</p> : null}
                        {e.text.map((line, n) => <p key={n}>{line}</p>)}
                        {e.link && !e.title ? <p><a href={e.link.href}>{e.link.label}</a></p> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.known && item.cells ? item.cells.map((cell, c) => <Nodes key={c} nodes={cell} />) : null}
              </div>
            );
          })}
        </section>
      ))}
    </article>
  );
}

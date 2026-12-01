import { pageJson } from '../../lib/api.mjs';
import { contentView } from '../../lib/map.mjs';
import Nodes from '../../components/Nodes';

const PATH = '/dbg-en/about-us/deutsche-boerse-group';

export default async function PageFromJson() {
  const page = contentView(await pageJson(PATH));
  return (
    <article lang={page.lang || undefined}>
      <p className="note">
        Rendered from <code>/api/content{page.path}</code>; the published page: <a href={page.url}>{page.url}</a>
      </p>
      {page.sections.map((section, s) => (
        <section key={s}>
          {section.items.map((item, i) => {
            if (item.type === 'content') return <Nodes key={i} nodes={item.nodes} />;
            return (
              <div key={i} className="block">
                <p className="block-name">{item.name}{item.variants.length ? ` (${item.variants.join(', ')})` : ''}</p>
                {item.known ? item.cells.map((cell, c) => <Nodes key={c} nodes={cell} />) : null}
              </div>
            );
          })}
        </section>
      ))}
    </article>
  );
}

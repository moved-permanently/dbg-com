/** plain nodes (lib/map.mjs) as React elements: headings, paragraphs, lists, images */
function Parts({ parts }) {
  return parts.map((p, i) => (p.href ? <a key={i} href={p.href}>{p.text}</a> : <span key={i}>{p.text}</span>));
}

export default function Nodes({ nodes }) {
  return nodes.map((n, i) => {
    if (n.type === 'heading') {
      const H = `h${Math.min(6, n.level)}`;
      return <H key={i}>{n.text}</H>;
    }
    if (n.type === 'paragraph') return <p key={i}><Parts parts={n.parts} /></p>;
    if (n.type === 'list') {
      const L = n.ordered ? 'ol' : 'ul';
      return <L key={i}>{n.items.map((item, j) => <li key={j}><Parts parts={item} /></li>)}</L>;
    }
    if (n.type === 'image') {
      // eslint-disable-next-line @next/next/no-img-element
      return <img key={i} src={n.src} alt={n.alt} width={n.width} height={n.height} loading="lazy" />;
    }
    return null;
  });
}

export default function Home() {
  return (
    <>
      <h1>A headless example</h1>
      <p>
        These pages are static HTML built by Next.js from the showcase’s public API only: no
        access to its content source, no token. The same content the editors maintain for the
        showcase website appears here in another frontend.
      </p>
      <ul>
        <li><a href="/press/en/">Press releases (English)</a> and <a href="/press/de/">Pressemitteilungen (Deutsch)</a>: GraphQL <code>news</code></li>
        <li><a href="/instrument/DE0005810055/">One instrument by ISIN</a>: GraphQL <code>instrument</code></li>
        <li><a href="/search/">Search</a>: <code>/api/search</code> from the browser while you type (order 128), the same ranking as the showcase&apos;s own search</li>
        <li><a href="/page-json/">One published page</a>: GraphQL <code>page(path:) {'{ content }'}</code>, headings, text and images; blocks the example does not know are a named box</li>
      </ul>
    </>
  );
}

import SearchClient from '../../components/SearchClient';

/*
 * /search/ (order 128): a static page whose form asks the showcase's /api/search from the
 * browser, so the results are always current without a rebuild (unlike the press list, read at
 * build time). The same ranking as the search on the showcase's own pages.
 */
export const metadata = { title: 'Search: headless example' };

export default function Search() {
  return (
    <div lang="en">
      <h1>Search</h1>
      <p>
        Full-text search over the published pages of both brands, from the browser:
        {' '}<code>GET /api/search?q=…&amp;lang=…</code>, ranked the same way as the search on the showcase&apos;s pages.
      </p>
      <SearchClient />
    </div>
  );
}

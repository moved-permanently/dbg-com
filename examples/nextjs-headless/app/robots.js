/** a demo: no search engine should index it (robots.txt; every page also says noindex) */
export const dynamic = 'force-static';

export default function robots() {
  return { rules: [{ userAgent: '*', disallow: '/' }] };
}

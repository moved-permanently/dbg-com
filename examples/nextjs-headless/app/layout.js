export const metadata = {
  title: 'Deutsche Börse Group showcase: headless example',
  description: 'Static pages built only from the showcase’s public API (GraphQL and page-as-JSON).',
  robots: { index: false, follow: false },
};

const css = `
  body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #1a1a1a; }
  header, main, footer { max-width: 900px; margin: 0 auto; padding: 16px 20px; }
  header { border-bottom: 1px solid #ddd; }
  header a { margin-right: 16px; }
  a { color: #00006e; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; }
  th, td { padding: 6px 12px 6px 0; text-align: left; border-bottom: 1px solid #eee; }
  .block { margin: 16px 0; padding: 12px 16px; border: 1px dashed #999; background: #fafafa; }
  .block-name { margin: 0 0 8px; font: 12px/1.4 ui-monospace, monospace; color: #555; }
  .entries { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; padding: 0; list-style: none; }
  .entry { background: #fff; border: 1px solid #ddd; padding: 12px; }
  .entry img { max-width: 100%; height: auto; display: block; margin-bottom: 8px; }
  .entry-title { font-weight: 600; }
  .note { color: #555; font-size: 14px; }
`;

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <style>{css}</style>
        <header>
          <a href="/">Overview</a>
          <a href="/press/en/">Press (EN)</a>
          <a href="/press/de/">Presse (DE)</a>
          <a href="/instrument/DE0005810055/">Instrument</a>
          <a href="/page-json/">Page content</a>
          <a href="/search/">Search</a>
        </header>
        <main>{children}</main>
        <footer className="note">
          Built from the public API of https://deutsche-boerse.goeslive.today at build time
          (GraphQL). A showcase, not an official Deutsche Börse website.
        </footer>
      </body>
    </html>
  );
}

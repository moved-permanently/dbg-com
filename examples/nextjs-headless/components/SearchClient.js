'use client';

/*
 * The search form of /search/ (order 128): runs in the browser and asks the showcase's public
 * /api/search while the visitor types (250 ms pause, an older request cancelled), shows the
 * ranked pages of both brands with a link to each on its brand host. The page itself is static.
 */
import { useEffect, useRef, useState } from 'react';
import { searchUrl, searchView } from '../lib/map.mjs';

const TEXT = {
  en: {
    label: 'Search the showcase', brand: 'Brand', both: 'Both brands', lang: 'Language', none: 'No results.', hint: 'Type at least two letters.', count: (n) => `${n} ${n === 1 ? 'result' : 'results'}`, failed: 'The search did not answer: ', more: 'More results', other: 'other language',
  },
};

export default function SearchClient() {
  const t = TEXT.en;
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('en');
  const [brand, setBrand] = useState('');
  const [view, setView] = useState(null);
  const [status, setStatus] = useState(t.hint);
  const controller = useRef(null);

  useEffect(() => {
    const url = searchUrl({ q, lang, brand });
    if (!url) {
      setView(null);
      setStatus(t.hint);
      return undefined;
    }
    const timer = setTimeout(async () => {
      controller.current?.abort();
      controller.current = new AbortController();
      try {
        const res = await fetch(url, { signal: controller.current.signal, headers: { accept: 'application/json' } });
        const next = searchView(await res.json());
        setView(next);
        setStatus(next.total ? t.count(next.total) : t.none);
      } catch (e) {
        if (e.name !== 'AbortError') setStatus(`${t.failed}${e.message}`);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, lang, brand]);

  async function more() {
    const url = searchUrl({
      q, lang, brand, offset: view.items.length,
    });
    const next = searchView(await (await fetch(url, { headers: { accept: 'application/json' } })).json());
    setView({ ...view, items: [...view.items, ...next.items] });
  }

  return (
    <div className="search">
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="q">{t.label}</label>
        <input id="q" type="search" value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
        <label htmlFor="brand">{t.brand}</label>
        <select id="brand" value={brand} onChange={(e) => setBrand(e.target.value)}>
          <option value="">{t.both}</option>
          <option value="dbg">Deutsche Börse Group</option>
          <option value="eurex">Eurex</option>
        </select>
        <label htmlFor="lang">{t.lang}</label>
        <select id="lang" value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="en">English</option>
          <option value="de">Deutsch</option>
        </select>
      </form>
      <p className="note" role="status" aria-live="polite">{status}</p>
      {view ? (
        <ol className="results">
          {view.items.map((i) => (
            <li key={i.key}>
              <p className="note">{i.brand} · {i.type}{i.date ? ` · ${i.date}` : ''}{i.other ? ` · ${t.other}` : ''}</p>
              <p className="entry-title">{i.href ? <a href={i.href}>{i.title}</a> : i.title}</p>
              {i.description ? <p>{i.description}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {view && view.items.length < view.total ? <button type="button" onClick={more}>{t.more}</button> : null}
    </div>
  );
}

# Neue Website Größe S

Für die IT: wie aus der Website-Vorlage in wenigen Minuten eine neue, kleine Website auf dem
gemeinsamen Code von dbg-com entsteht, so wie dbg-eurex. Werkzeug: `tools/new-site/new-site.mjs`
(Probelauf, schreibt nichts nach DA oder Edge Delivery). Die Vorlage liegt in DA unter
[/library/site-template/](https://da.live/#/moved-permanently/dbg-com/library/site-template), mit
Startseite, Header (nav), Footer, einer Landingpage, einem Artikel und den Website-Metadaten.

## Größen

| Größe | Was die Website bekommt | Code-Änderung |
|---|---|---|
| **S** | Vorlage mit eigenem Namen, Titel, Sprache (de/en), eigenen Seiten und Texten; Aussehen der Gruppe | keine |
| **M** | S plus eigenes Theme: Farben, Schrift, Abstände (`styles/<theme>.css`, Metadaten `Theme`, wie `eurex`) | ein Stylesheet, Review, Merge in `main` |
| **L** | M plus eigene Blöcke oder Anbindungen (APIs über den Worker, Daten, Formulare) | Blöcke mit Tests, ggf. Worker-Route, Review |

Alle Größen nutzen denselben Code: Ein Merge in `main` gilt für alle Websites. Ein Theme oder Block
einer Marke darf die anderen nicht verändern (Theme nur über `body.<theme>`, Blöcke nur auf Seiten,
die sie verwenden).

## Schritte (Größe S)

| # | Schritt | Wer | Dauer |
|---|---|---|---|
| 1 | Probelauf: `node tools/new-site/new-site.mjs <site> --title "<Titel>" --lang de` (optional `--host <host>`, `--brand-theme <theme>`) | IT | ca. 1 s (gemessen: 1,1 s) |
| 2 | Plan prüfen: `tools/new-site/out/<site>/` mit Dokumenten, `site-config.json`, `calls.md`, ggf. `origins.diff` | IT | 5 Min. |
| 3 | Die Aufrufe aus `calls.md` als eine Liste freigeben | Ben | 5 Min. |
| 4 | Site-Konfiguration und Query-Index anlegen (Aufrufe 1 und 2, Admin-Rechte in der Org) | Ben | 2 Min. |
| 5 | Bilder kopieren, Dokumente in DA anlegen, Vorschau (Aufrufe ab 3) | IT, per Skript | unter 1 Min. (Schätzung: 12 Aufrufe, je 1–2 s) |
| 6 | Seite auf `main--<site>--moved-permanently.aem.page` prüfen | IT | 5 Min. |
| 7 | Platzhalter in eckigen Klammern in DA ersetzen, Seiten umbenennen, Links in nav/footer anpassen | Redaktion | 30–60 Min. für fünf Seiten |
| 8 | Eigener Host (optional): `origins.diff` per Pull Request, Worker `dbg-edge` deployen, Host als Custom Domain in Cloudflare | IT und DNS-Verantwortliche | 15–30 Min., DNS ggf. länger |
| 9 | Start: `robots: noindex, nofollow` aus `metadata.json` und `Disallow` aus der robots.txt der Site-Konfiguration entfernen, veröffentlichen | Redaktion, Ben | 5 Min. |

Ohne eigenen Host läuft die Website sofort unter `main--<site>--moved-permanently.aem.page`
(Vorschau) und `.aem.live` (veröffentlicht).

## Was das Werkzeug prüft

- Der Name ist neu: Es liest die Liste der Websites der DA-Org `moved-permanently` und lehnt
  vorhandene Namen ab, ebenso `dbg-com`, `dbg-eurex` und alles, was mit `lh-` beginnt.
- Der Name passt in den Host `main--<site>--moved-permanently.aem.page` (höchstens 38 Zeichen,
  Kleinbuchstaben, Ziffern, einzelne Bindestriche).
- Ein Theme gibt es im Code (`styles/<theme>.css`), ein Host steht noch nicht in `ORIGINS`.

## Was das Werkzeug ausfüllt

- Markenname (nav, Footer, Seitentitel der Startseite), Jahr im Copyright, Sprache in
  `metadata.json`; bei `de` die Wörter, die Besucher lesen (DE, Suchen, Menü, MEHR ERFAHREN,
  Nach oben).
- Bilder zeigen auf die Medien der neuen Website; `calls.md` kopiert sie dorthin.
- Die Website bleibt dunkel, bis sie startet: `noindex, nofollow` in `metadata.json`,
  `Disallow: /` in der robots.txt der Site-Konfiguration.
- `site-config.json` enthält keine Geheimnisse: keine Admin-Liste, keine API-Schlüssel. Die Admins
  der Website trägt ein, wer die Konfiguration anlegt.

## Was eine Person bleibt

- **Site-Konfiguration** mit Admin-Rechten in der Org anlegen (Ben), inklusive der Admins der neuen
  Website.
- **DNS und Host**: Custom Domain in Cloudflare, Deploy des Workers `dbg-edge` nach dem Merge von
  `origins.diff`.
- **Inhalte**: die Platzhalter ersetzen und die Seiten freigeben; veröffentlicht wird nichts von
  selbst.
- **Größe M und L**: Theme bzw. Blöcke im Code, mit Review und Tests wie jede Änderung an `main`.

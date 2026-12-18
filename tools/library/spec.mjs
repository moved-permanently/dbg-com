/**
 * The block library's words (build-library.mjs): per block its title, whether every row is an item
 * authors add, delete and reorder (multi: the index's editor sheet), search words, field labels
 * and, per variant (the options exactly as in the table header; a second entry of the same
 * options as "<options>#2"), the plain words of its heading and the first sentence of its
 * description. The words come from the blocks' code (blocks/<block>/<block>.js and .css).
 * labels: per template row index ('item' for multi blocks) a list per cell of labels by position;
 * fields without one are named by their kind (compose.mjs defaultLabels); columnLabels: an
 * item's cells are columns ("Column 1", "Column 2, line 2"); usedOn: the page a block is on when
 * the query index lists none (the editors' meta pages); byColumns: each entry names its
 * column count, and build-library.mjs --columns adds one per further column count the pages use.
 */

export const SPEC = {
  accordion: {
    title: 'Accordion',
    tags: 'Akkordeon, aufklappen, Klappbox, FAQ, Fragen, toggle, collapse',
    labels: { 0: [['Item title']] },
    variants: {
      '': ['closed item', 'One item whose title opens the text, tables and pictures that follow it in the section, up to the next block. Add one accordion block per item'],
      findable: ['closed item, text found by the browser search', 'An accordion item whose closed text the browser\'s search finds and opens'],
      'open, findable': ['open item, text found by the browser search', 'An accordion item that is open when the page loads; its text stays findable when closed'],
      open: ['open item', 'An accordion item that is open when the page loads'],
    },
  },
  approvals: {
    title: 'Approvals',
    usedOn: '/migration-status/freigaben',
    tags: 'Freigabe, Vier-Augen-Prinzip, Veröffentlichung, approval, publish',
    labels: { 0: [['IGNORE']] },
    variants: {
      '': ['four-eyes publishing of group pages', 'The form to ask for a page to be published and the list of requests a second person approves; for the editors\' meta pages only'],
    },
  },
  'audit-trail': {
    title: 'Audit trail',
    usedOn: '/migration-status/audit',
    tags: 'Änderungsprotokoll, Protokoll, Änderungen, log, changes',
    labels: { 0: [['IGNORE']] },
    variants: {
      '': ['who previewed and published which page', 'The change log of both brands with filters by period, brand, action, path and person; for the editors\' meta pages only'],
    },
  },
  breadcrumb: {
    title: 'Breadcrumb',
    tags: 'Brotkrumen, Pfad, Navigation, Teilen, Drucken',
    labels: { 0: [['Links']] },
    variants: {
      '': ['path of links above the page title', 'The trail of links from the home page to this page, home first; adds Share and Print beside the page title'],
    },
  },
  cards: {
    title: 'Cards',
    multi: true,
    tags: 'Karten, Kacheln, Teaser, Raster, grid, tiles',
    labels: { item: [['Image'], ['Title', 'Text']] },
    variants: {
      '': ['image cards, four per row', 'Grey cards with image, linked title, text and an arrow, four per row on wide screens; one card per row of the block'],
      listing: ['image cards with space above for a list title', 'The same image cards for listing pages, with the space a list title leaves above them'],
      'listing, no-title': ['image cards without space above', 'Image cards with title and text, without the space above for a list title, e.g. inside an accordion'],
      'listing, no-title, figures': ['key figure tiles', 'Tiles with a title and a large blue figure, such as the number of employees; they link nowhere and have no arrow'],
      'listing, no-title, title-only': ['image cards with a title only, no space above', 'Image cards that show only their linked title, without the space above for a list title'],
      'listing, half': ['two wide image cards per row', 'Two larger image cards side by side, also on phones'],
      'listing, tiles, no-title, sub-first': ['grey tiles, small line above the large title', 'Grey tiles with a large title and a small line above it, four per row, e.g. key facts with a category; most pages have one paragraph per tile'],
      'listing, tiles, no-title, sub-first#2': ['grey tiles with small line, large title and text', 'The same tiles with three lines each: the small line, the large title and a text'],
      'listing, tiles, no-title': ['grey tiles with a large title, four per row', 'Grey text tiles with a large title and an arrow, four per row at every width'],
      'listing, title-only': ['image cards with a title only, space above', 'Image cards that show only their linked title, with the space above for a list title'],
      'listing, no-title, more, tags': ['tagged cards with a topic filter and Show more', 'Cards with grey topic chips, a filter row by topic above them and a Show more button after six cards. The paragraph before each title holds the card\'s topics, separated by commas'],
    },
  },
  'career-search': {
    title: 'Career search',
    tags: 'Karriere, Jobsuche, Stellen, Jobs, career, jobs',
    variants: {
      '': ['picture with a job search field', 'A full-width picture with a heading, a claim and a job search field that opens the careers portal'],
    },
  },
  chart: {
    title: 'Chart',
    multi: true,
    tags: 'Diagramm, Grafik, Statistik, Kreisdiagramm, Säulendiagramm, chart',
    labels: { item: [['Label'], ['Value'], ['Value 2']] },
    variants: {
      donut: ['ring chart', 'A ring chart drawn from the rows, each slice labelled outside: one row per slice with its label and its value in the page language (90,0% on German pages)'],
      stacked: ['stacked columns with a legend', 'Columns that stack several series, with the values on the segments and a legend below; the first row names the series, then one row per category'],
      'column-line': ['columns with a line on a second axis', 'Two series per category: the first as columns on the left axis, the second as a line on the right axis'],
      'column-line#2': ['columns with a line, first chart of a pair', 'The first of two charts that stand side by side in a section with the style chart-pair on Eurex pages, each under its own heading'],
      'column-line#3': ['columns with a line, second chart of a pair', 'The second of two charts that stand side by side in a section with the style chart-pair on Eurex pages'],
    },
  },
  columns: {
    title: 'Columns',
    tags: 'Spalten, Zitat, Porträt, quote, columns',
    variants: {
      quote: ['quote beside a portrait', 'A quote with the portrait of the person beside it, one row per quote'],
      'text, contacts': ['grid of contact entries', 'Columns of contact entries, the Eurex contact grid'],
      facts: ['product facts on a navy band', 'The facts row of a Eurex product page: its section becomes a navy band with a green title'],
      text: ['two columns of text', 'Two half-width columns of text, top-aligned, stacked on phones'],
    },
  },
  'content-api': {
    title: 'Content API',
    tags: 'API, JSON, Inhalt, headless',
    variants: {
      '': ['a page as JSON beside its rendering', 'A published page as JSON from the content API next to the same page drawn from that JSON alone. Rows path and brand preset the page'],
    },
  },
  embed: {
    title: 'Embed',
    multi: true,
    tags: 'Einbettung, iframe, Kursdaten, Social Media, Wall, embed',
    labels: { item: [['Title'], ['Link'], ['Height']] },
    variants: {
      '': ['framed widgets with titles, up to three per row', 'Third-party frames such as market data widgets, each with a title, up to three per row: one row per frame with title, link and height in px'],
      social: ['one full-width social media wall', 'One full-width frame, such as the social media wall, under the larger section title. Frames of providers that set cookies load only after a click'],
    },
  },
  'financial-calendar': {
    title: 'Financial calendar',
    multi: true,
    tags: 'Finanzkalender, Termine, Kalender, Hauptversammlung, events',
    labels: { item: [['Start'], ['End'], ['Event'], ['IGNORE'], ['IGNORE']] },
    variants: {
      '': ['year and month calendar of events', 'An interactive calendar with year and month views; one row per event with start, end (dd.MM.yyyy HH:mm), title, links and an optional calendar file'],
    },
  },
  fragment: {
    title: 'Fragment',
    tags: 'Fragment, Baustein, wiederverwenden, einbinden, include',
    labels: { 0: [['Fragment link']] },
    variants: {
      '': ['content of another document', 'Shows the content of another document, from its link'],
    },
  },
  'further-information': {
    title: 'Further information',
    tags: 'Weitere Informationen, Links, Linkliste, related links',
    labels: { 0: [['Heading', 'Links']] },
    variants: {
      '': ['grey box with a list of links', 'The Weitere Informationen box: a heading and a list of links with arrows'],
      links: ['plain link list in the text', 'A heading and a list of links between grey rules, in the running text'],
      band: ['full-width grey band with a white link box', 'The article pages\' further-information row: a grey band across the page with the heading on it and the links in a white box'],
      contents: ['overview of the article\'s parts', 'The Overview of content box: a navy title and the article\'s parts in two columns, the part on this page in green'],
      'band, icon-links': ['grey box with links side by side', 'The grey Weitere Informationen box before the footer with its links side by side in columns, each with an arrow'],
      'band, compact': ['grey band with a smaller heading', 'The listing pages\' further-information row: the same band with a smaller heading'],
    },
  },
  'futures-prices': {
    title: 'Futures prices',
    tags: 'Futures, Kurse, Eurex, Preise, Verfall, prices',
    variants: {
      '': ['Eurex futures quotes per expiry', 'A table of Eurex futures quotes per expiry for one product, 15 minutes delayed and refreshed every minute; row product, e.g. FDAX'],
      '#2': ['Eurex futures quotes, Euro Stoxx 50 example', 'The same table for Euro Stoxx 50 futures, product FESX'],
    },
  },
  glossary: {
    title: 'Glossary',
    multi: true,
    tags: 'Börsenlexikon, Lexikon, Glossar, Begriffe, A-Z',
    labels: { item: [['Term'], ['Definition']] },
    variants: {
      '': ['A to Z term list with search', 'A searchable A to Z list of terms with letter index, sorting and pages; one row per term with its link and short definition'],
    },
  },
  'index-snapshot': {
    title: 'Index snapshot',
    tags: 'Index, DAX, Kurs, Indexstand, market data',
    variants: {
      '': ['one index with its last value', 'One index with last value, change, day range and time, refreshed every 30 seconds; row isin'],
    },
  },
  'index-table': {
    title: 'Index table',
    tags: 'Index, Indexwerte, DAX, Tabelle, constituents',
    variants: {
      '': ['the stocks of an index in a table', 'A sortable table of the stocks in an index, refreshed every minute; row isin, optional rows title and sort'],
    },
  },
  'info-box': {
    title: 'Info box',
    tags: 'Infobox, Kasten, Hinweis, grauer Kasten, box',
    labels: { 0: [['Heading', 'Text']] },
    variants: {
      embedded: ['grey text box in the text column', 'A grey box with a heading and text inside the article\'s text column; looks like the default box'],
      '': ['grey text box', 'A grey box with an optional heading and text, lists or pictures'],
      event: ['grey event box with date, time and place', 'A grey event box: a heading, then date, time and place lines'],
    },
  },
  'instrument-search': {
    title: 'Instrument search',
    tags: 'Wertpapiersuche, ISIN, WKN, Instrumente, Suche, search',
    variants: {
      '': ['search over all instruments', 'A search over all instruments by ISIN, WKN or name with filters, sorting and pages; the search stays in the address so it can be shared'],
      '#2': ['search over Eurex products only', 'The same search limited to Eurex products: row scope eurex'],
    },
  },
  'lightbox-image': {
    title: 'Lightbox image',
    tags: 'Bild, Zoom, vergrößern, Lightbox, Abbildung, image',
    labels: { 0: [['Image']] },
    variants: {
      '': ['picture beside the text that opens large', 'A picture at its own size floating left of the text that follows it, with a zoom button that opens it large; optional caption below'],
      small: ['quarter-width picture beside the text', 'The same picture at a quarter column width, at most 346 px, with the text flowing around it'],
      'small, natural': ['quarter-width picture in its own proportions', 'The quarter-width picture beside the text, uncropped in its own proportions'],
    },
  },
  magazine: {
    title: 'Magazine',
    multi: true,
    tags: 'Magazin, Erklärstücke, Karten, Artikel, related articles',
    labels: { item: [['Image'], ['Title', 'Text']] },
    variants: {
      '': ['row of related article cards', 'Cards of related articles with image, blue title, teaser text and an arrow; one card per row of the block'],
    },
  },
  'news-feed': {
    title: 'News feed',
    tags: 'Nachrichten, Meldungen, Pressemitteilungen, Rundschreiben, news',
    variants: {
      '': ['latest news of one source', 'The latest items of a news list with date, title, link and tags, refreshed every 10 minutes; rows source and limit, optional tag and search'],
      '#2': ['latest Eurex circulars', 'The same list for Eurex circulars: row source eurex-circulars'],
      results: ['news as grey result cards', 'The news list as grey result cards with date, tag chip, bold title and arrow, as on the list pages of releases and announcements'],
    },
  },
  'news-list': {
    title: 'News list',
    multi: true,
    tags: 'Mitteilungen, Liste, Datum, Pressemitteilungen, releases',
    labels: { item: [['Date'], ['Title']] },
    variants: {
      '': ['dated list of releases', 'A list of releases, each with its date and linked title; one row per release'],
    },
  },
  'news-slider': {
    title: 'News slider',
    multi: true,
    tags: 'Aktuelles, Slider, Nachrichten, Karussell, news',
    labels: { item: [['Title']] },
    variants: {
      '': ['grey band of news cards that scrolls sideways', 'A grey band with a row of dated news cards that scrolls sideways: an optional first row with the band title, then one row per card with linked title and date'],
    },
  },
  'page-archive': {
    title: 'Page archive',
    tags: 'Archiv, Versionen, Fassung, history, versions',
    variants: {
      '': ['every published version of a page', 'Pick a group page and a date to see the version valid then beside the current page, and all versions below; for the editors\' meta pages. Row path presets the page'],
    },
  },
  'press-teaser': {
    title: 'Press teaser',
    tags: 'Presse, Pressemitteilungen, Aktienkurs, press',
    variants: {
      '': ['picture with the share price beside the latest releases', 'A half and half band: a picture with the share price frame on the left, the latest press releases and a button to all releases on the right'],
    },
  },
  'price-chart': {
    title: 'Price chart',
    tags: 'Kurschart, Chart, Index, intraday, Linie',
    variants: {
      '': ['intraday line chart of an index', 'An intraday line chart of an index with the previous close as a dashed line; row isin, optional resolution 1, 5 or 15 minutes'],
    },
  },
  profile: {
    title: 'Profile',
    tags: 'Profil, Person, Lebenslauf, Vorstand, Aufsichtsrat, Porträt',
    labels: { 0: [['Name', 'Role', 'Text'], ['Portrait']] },
    variants: {
      '': ['grey box with a person and portrait', 'A grey box with name, role, facts and a CV button on the left and the portrait overlapping on the right'],
      neutral: ['person box with the name in text colour', 'The profile box as on the executive board page: the name in the text colour and larger'],
    },
  },
  'api-index': {
    title: 'API index',
    tags: 'API, Schnittstelle, Endpunkte, OpenAPI, Dokumentation',
    variants: {
      '': ['the public API endpoints by topic', 'The showcase\'s public API from its OpenAPI description: endpoints grouped by topic with parameters and example addresses; the block stays empty'],
    },
  },
  'graphql-example': {
    title: 'GraphQL example',
    multi: true,
    tags: 'GraphQL, API, Abfrage, query, Beispiel',
    labels: { item: [['Title'], ['Query']] },
    variants: {
      '': ['example queries with their live answers', 'Example queries against the read-only GraphQL endpoint, each with its live answer and timing: one row per example with title and query'],
    },
  },
  'image-map': {
    title: 'Image map',
    tags: 'Bildkarte, Grafik, verlinkte Bereiche, Übersicht, image map',
    labels: { 0: [['Image'], ['Size']] },
    variants: {
      '': ['picture with linked areas', 'A picture with links laid over parts of it: the first row holds the picture and its size in pixels, then one row per link with its area (circle x,y,r or rect x1,y1,x2,y2)'],
    },
  },
  'instrument-compare': {
    title: 'Instrument compare',
    tags: 'Vergleich, Wertpapiere, ISIN, Instrumente, compare, React',
    variants: {
      '': ['two instruments side by side, React version', 'Two instruments side by side, drawn with React; optional rows left and right preset them by ISIN or name'],
      plain: ['two instruments side by side, plain version', 'The same comparison drawn without React, with the DOM only'],
    },
  },
  'service-status': {
    title: 'Service status',
    tags: 'Systemstatus, Störungen, Status, Verfügbarkeit, service status',
    variants: {
      '': ['status of reports, systems and interfaces', 'The service status of reports, systems and interfaces in tabs with a legend and status squares, refreshed every 5 minutes; no rows to author'],
    },
  },
  'status-board': {
    title: 'Status board',
    tags: 'Status, Verfügbarkeit, Uptime, Monitoring, Checks',
    variants: {
      '': ['state and uptime of every check', 'A table of every check with its state, uptime over 24 hours, latency and last failure, and the commit the Worker runs; the block stays empty'],
    },
  },
  'suspension-list': {
    title: 'Suspension list',
    tags: 'Aussetzungen, Preisfeststellung, Kursaussetzung, suspensions',
    variants: {
      '': ['current suspensions of price determination', 'The current suspensions of price determination with the daily notice and the last notice pages; no rows to author'],
    },
  },
  'vendor-detail': {
    title: 'Vendor detail',
    tags: 'Datenanbieter, Vendor, Anbieter, Detailseite, market data',
    variants: {
      '': ['one market data vendor and its products', 'One vendor of the market data vendor list with address and products by family, chosen by the page address (?vendor=); no rows to author'],
    },
  },
  'vendor-list': {
    title: 'Vendor list',
    tags: 'Datenanbieter, Vendoren, Market Data, Anbieterliste, vendors',
    variants: {
      '': ['market data vendors A to Z with search', 'The market data vendor list from A to Z with search, product filter and pages, each vendor linking its detail page; no rows to author'],
    },
  },
  // the section of chart.html's pair of charts: the style that sets them side by side
  'section-metadata': {
    title: 'Section metadata',
    tags: 'Abschnitt, Stil, Section, style, chart-pair',
    variants: {
      '': ['style chart-pair, two charts side by side', 'The section style chart-pair: on Eurex pages the two charts of the section stand side by side from 1101 px, each under its heading'],
    },
  },
  'site-search': {
    title: 'Site search',
    tags: 'Suche, Volltextsuche, Seitensuche, search',
    variants: {
      '': ['full-text search over both brands', 'A full-text search over the published pages of Deutsche Börse Group and Eurex with brand and type filters; optional rows limit and brand'],
    },
  },
  stage: {
    title: 'Stage',
    multi: true,
    tags: 'Bühne, Hero, Slider, Karussell, Header, Titelbild',
    labels: { item: [['Image'], ['Heading', 'Text'], ['Options']] },
    variants: {
      '': ['full-width slider of pictures', 'A full-width slider at the top of the page: one row per slide with picture or video, heading, text and button, and options blue or right'],
      'headline, tall': ['page title on a tall picture, no slider', 'The page title on one picture at its own height, without slider controls'],
      'headline, tall#2': ['page title and a text line on a tall picture', 'The same stage with a heading and a text line on the picture'],
      'inline, 5': ['slider in the text column, five seconds per slide', 'A slider inside the content column with the text over the picture, changing slides every 5 seconds'],
      'inline, 5#2': ['slider in the text column with heading, text and button', 'The same slider with a heading, a text and a button on every slide'],
      'inline, 3': ['slider in the text column, three seconds per slide', 'A slider inside the content column with the text over the picture, changing slides every 3 seconds'],
      'inline, natural, 5': ['slider in the text column, pictures uncropped', 'A slider inside the content column whose pictures keep their own proportions from 769 px, changing slides every 5 seconds'],
      headline: ['page title on a picture', 'The one-slide title stage of a landing page: the page title and a short text on the picture'],
      inline: ['slider in the text column', 'A slider inside the content column with the text over the picture'],
      0: ['picture under the header, no autoplay', 'The Eurex picture stage under the header, 549 px high, with the page title; slides do not change by themselves'],
      '0, large': ['tall picture under the header, no autoplay', 'The full-size Eurex stage of the home and market pages, 770 px high; slides do not change by themselves'],
    },
  },
  'sub-navigation': {
    title: 'Sub navigation',
    tags: 'Unternavigation, Navigation, Menü, Bereich, subnav',
    labels: { 0: [['Links']] },
    variants: {
      '': ['grey strip of the section\'s pages', 'A grey strip under the breadcrumb with the section\'s overview link and its pages, scrolling sideways on narrow screens'],
    },
  },
  table: {
    title: 'Table',
    multi: true,
    columnLabels: true,
    byColumns: true,
    tags: 'Tabelle, Daten, Zeilen, Spalten, table',
    variants: {
      '': ['striped rows', 'A data table with grey and white rows; one block row per table row, one cell per column'],
      spaced: ['striped table with space below', 'The striped table with an empty line of space before the next block'],
      'styling-2': ['striped table, second source style', 'The striped table as the source\'s second table style; looks like the default'],
      'spaced, styling-2': ['striped table, second source style, space below', 'The second source style with an empty line of space after the table'],
      'col-blue-2': ['striped table with the second column in light blue', 'The striped table with its second column painted light blue, as in the monthly figures'],
      wide: ['wide table that scrolls sideways on phones', 'A table that keeps its desktop width on phones and scrolls sideways instead of wrapping its cells'],
      'spaced, wide': ['wide table that scrolls sideways, space below', 'The wide table with an empty line of space after it'],
      'wide, auto': ['wide table under its numbered label', 'A table of a voting rights notice: it keeps its width, scrolls sideways on phones and stands right under its numbered label'],
      'spaced, wide, auto': ['wide table under its numbered label, space below', 'The voting rights notice table with an empty line of space after it'],
      'head-navy': ['navy header row', 'A Eurex table whose first row is navy with white text'],
      'head-navy, cells-grey': ['navy header row, grey cells', 'A Eurex table with a navy first row and its other filled cells on grey'],
    },
  },
  tabs: {
    title: 'Tabs',
    multi: true,
    tags: 'Reiter, Registerkarten, Tabs, Navigation',
    labels: { item: [['Tab']] },
    variants: {
      panels: ['tabs that switch the sections below', 'In-page tabs: one row per tab label; the sections after the block, one per tab, become its panels'],
      '': ['tab strip linking to sibling pages', 'A tab strip of a page family: the current tab in bold, the others linking to their own pages'],
      'panels, vertical': ['tabs in a column left of the panels', 'In-page tabs with the labels in a column left of the panel from 769 px'],
      'panels, vertical, hub': ['resource hub tabs on a navy band', 'The Eurex Resource Hub: on a navy band, white tab labels in a column beside the panel, each entry a dark card'],
    },
  },
  'teaser-grid': {
    title: 'Teaser grid',
    multi: true,
    tags: 'Teaser, Kacheln, Raster, Kontakt, Ansprechpartner, Mediathek',
    variants: {
      'cols-4': ['four cards per row with image and text', 'Cards with an image and a text or links below it, four per row; one card per row of the block'],
      'cols-4, contact, person, column': ['contact person cards, four per row', 'Cards of contact persons with name, department, phone and mail lines with icons, four per row'],
      'cols-2, dated': ['dated entries in a table', 'A teaser with a table of dates and entries, every other row grey, and a further link below'],
      'cols-1, special, inline, blue': ['blue box across the text column', 'One box on the primary blue with white heading and text across the text column'],
      'cols-3, contact': ['grey contact boxes, three per row', 'Grey contact boxes with address, phone and mail lines, three per row'],
      'cols-2, special, inline': ['grey boxes, two per row, picture in the text', 'Grey boxes with heading and text, two per row, a picture or portrait in the text'],
      'cols-2, special, blue': ['blue box with white text', 'A box on the primary blue with white heading and text, two per row'],
      'cols-2, contact': ['grey contact boxes, two per row', 'Grey contact boxes with address, phone and mail lines, two per row'],
      'cols-2, contact, person': ['contact person cards with phone and mail icons', 'Grey cards of contact persons: name, department, phone, mail and LinkedIn lines with icons, two per row'],
      'cols-1, special, inline': ['grey box across the text column', 'One grey box across the text column with a heading, text and links; a picture or portrait may stand in its text'],
      'cols-2': ['two cards per row', 'Cards with an image and text, two per row'],
      'cols-3, special, inline': ['grey boxes, three per row', 'Grey boxes with heading and text, three per row'],
      'cols-3, media': ['media album cards, three per row', 'Media library albums: picture and title, three per row'],
      'cols-4, natural': ['pictures at their own size, four per row', 'Cards that show only a picture at its own size, such as key figure graphics, four per row'],
      'cols-2, contact, light-blue': ['contact boxes, the first on light blue', 'Contact boxes, two per row, the first on a light blue ground'],
      'cols-3, media, carousel': ['media albums as a strip with arrows', 'Media library albums as a strip of three with arrows and dots'],
      'cols-1, results': ['result cards, one per row', 'Grey result cards, one per row, as on the Eurex search and list pages'],
      'cols-1, special, blue': ['navy box across the column', 'A navy box with white heading and text across the content column'],
      'cols-1, special': ['grey box across the column', 'A grey box with heading and text across the content column'],
      'cols-1': ['one card per row', 'Cards one per row across the content column'],
      'cols-1, special, shape-1': ['grey box with corner shapes', 'A grey box across the column with the decorative shapes in its lower right corner'],
      'cols-2, special': ['grey boxes, two per row', 'Grey boxes with heading, text and links, two per row'],
      'cols-2, highlight-1': ['two cards, the first navy', 'Two cards per row, the first on navy, the second grey'],
      'cols-1, contact, results': ['contact card as a result', 'A grey contact card, one per row, as on the Eurex search and list pages'],
      'cols-2, bg-1, bg-2': ['two cards filled with pictures', 'Two cards per row, each with a picture filling the card behind its text'],
      'cols-2, highlight-2': ['two cards, the second navy', 'Two cards per row, the second on navy, the first grey'],
      'cols-3': ['three cards per row', 'Cards, three per row'],
      'cols-4, contact': ['contact cards, four per row', 'Plain contact cards with name, phone and mail, four per row'],
      'cols-3, highlight-1, highlight-3': ['three cards, first and third navy', 'Three cards per row, the first and third on navy, the second grey'],
      'cols-2, highlight-2, bg-1': ['a picture card beside a navy card', 'Two cards: the first filled with a picture, the second on navy'],
      'cols-1, special, blue, shape-1': ['navy box with corner shapes', 'A navy box across the column with the decorative shapes in its lower right corner'],
      'cols-2, special, shape-1, shape-2': ['two grey boxes with corner shapes', 'Two grey boxes per row, each with the decorative shapes in its corner'],
      'cols-3, highlight-2, shape-1, shape-2, shape-3': ['three cards with corner shapes, the second navy', 'Three cards per row with the decorative shapes in their corners, the second on navy'],
      'cols-2, bg-1': ['a picture card and a grey card', 'Two cards per row, the first filled with a picture'],
      'cols-3, special': ['grey boxes, three per row', 'Grey boxes with heading, text and links, three per row'],
      'cols-2, highlight-1, bg-2': ['a navy card beside a picture card', 'Two cards: the first on navy, the second filled with a picture'],
      'cols-3, highlight-1, highlight-3, shape-1, shape-2, shape-3': ['three cards with corner shapes, first and third navy', 'Three cards per row with the decorative shapes in their corners, the first and third on navy'],
      'cols-3, highlight-2': ['three cards, the second navy', 'Three cards per row, the second on navy'],
      'cols-2, highlight-1, shape-1, shape-2': ['two cards with corner shapes, the first navy', 'Two cards per row with the decorative shapes in their corners, the first on navy'],
      'cols-3, highlight-2, shape-2, shape-3': ['three cards, the second navy, shapes on two', 'Three cards per row, the second on navy, the second and third with the decorative shapes'],
      'cols-5, stats': ['five statistics tiles', 'Five tiles, each a large bold number over its label, such as event statistics'],
      'cols-3, special, shape-1, shape-2, shape-3': ['grey boxes with corner shapes, three per row', 'Three grey boxes per row, each with the decorative shapes in its corner'],
      'cols-3, bg-1, bg-3': ['three cards, first and third filled with pictures', 'Three cards per row, the first and third filled with a picture'],
      'cols-3, special, blue': ['navy boxes, three per row', 'Navy boxes with white heading and text, three per row'],
      'cols-2, bg-2': ['a grey card and a picture card', 'Two cards per row, the second filled with a picture'],
    },
  },
  teaser: {
    title: 'Teaser',
    tags: 'Teaser, Banner, Bild, Hinweis, call to action',
    variants: {
      background: ['picture behind the text', 'The picture fills the band behind the heading, text and button'],
      shapes: ['navy band with corner shapes', 'The Eurex teaser band on navy before the footer, with the decorative shapes'],
      '': ['picture left, text on a dark panel right', 'A picture on the left and a dark panel with heading, text and button on the right'],
    },
  },
  'text-highlight': {
    title: 'Text highlight',
    tags: 'Hervorhebung, Kernaussagen, Lead, Zusammenfassung, highlight',
    labels: { 0: [['Key points']] },
    variants: {
      '': ['highlighted key points of an article', 'The article\'s highlighted lead: a list of key points or a lead paragraph'],
    },
  },
  topline: {
    title: 'Topline',
    tags: 'Datum, Veröffentlichung, Quelle, Erschienen am, dateline',
    labels: { 0: [['Date', 'Source']] },
    variants: {
      '': ['publication date and source line', 'The article\'s line above the title: publication date, then the source, separated by a bar'],
    },
  },
  'values-brands': {
    title: 'Values and brands',
    tags: 'Werte, Marken, Logos, Icons, brands',
    variants: {
      '': ['values on light blue beside brand logos', 'A half and half band: our values with icons on light blue, our brands as logos on white'],
      plain: ['two white halves of icons and text', 'The same band with two white halves of icons and text'],
    },
  },
  video: {
    title: 'Video',
    tags: 'Video, Film, Player, mp4',
    labels: { 0: [['Poster'], ['Video link']] },
    variants: {
      '': ['video player with a caption', 'A video player with poster, Share and Download below and the caption heading under them'],
      wide: ['full-width video player', 'The same player across the full width'],
    },
  },
};

/** The options sheet: key/value rows whose code reads a closed list of values ("Label=value"). */
export const OPTIONS = [
  {
    blocks: 'news-feed',
    key: 'source',
    values: ['All sources=all', 'Press releases=dbg-press', 'Ad-hoc announcements=dbg-ad-hoc', 'Voting rights notifications=dbg-voting-rights',
      'Other regulatory announcements=dbg-regulatory', 'Eurex circulars=eurex-circulars', 'Eurex news=eurex-news', 'Feed import=feeds'].join('|'),
  },
  { blocks: 'news-feed', key: 'search', values: 'Search field and pages=on|Pages only=pages' },
  { blocks: 'index-table', key: 'sort', values: 'Turnover=turnover|Change in percent=changePercent|Name=name|Last price=last|Volume=volume' },
  { blocks: 'price-chart', key: 'resolution', values: '1 minute=1|5 minutes=5|15 minutes=15' },
  { blocks: 'instrument-search', key: 'scope', values: 'Eurex products only=eurex' },
  { blocks: 'site-search, content-api', key: 'brand', values: 'Deutsche Börse Group=dbg|Eurex=eurex' },
];

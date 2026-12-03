/**
 * Alts written for www pictures that carry words or figures and whose www alt says nothing (a
 * placeholder, empty or a file name): by www's picture number, read from the picture (orders 192
 * and 194). A picture shown on pages of both languages has an alt in each ({ de, en }).
 * Portraits and photos without words are not listed: they stay decorative.
 */

const IPO_STICKER_DE = 'Aufkleber: „Die Deutsche Börse geht an die Börse. Zeichnungsfrist vom 23.1. bis 2.2.“';
const IPO_STICKER_EN = 'Sticker: "Deutsche Börse goes public. Subscription period 23 January to 2 February."';
const poster = (de, en) => ({
  de: `Plakat der Börsengangskampagne 2001: ${de.poster}. ${de.sticker === false ? '' : `${IPO_STICKER_DE}. `}Daneben das Motiv von heute: ${de.today}.`,
  en: `Poster of the 2001 IPO campaign: ${en.poster}. ${en.sticker === false ? '' : `${IPO_STICKER_EN} `}Beside it, today's motif: ${en.today}.`,
});

export default {
  // the Financial Markets Solutions references pages: business areas (order 192)
  2611452: 'Business areas around Information technology: Trading & Clearing (financial derivatives, '
    + 'commodities, cash equities, FX/digital assets, market data, execution and analytics), Securities '
    + 'Services (settlement and custody, collateral and liquidity management), Investment Management '
    + 'Solutions (software solutions, ESG data and research, indices), Fund Services (fund processing and '
    + 'distribution, fund data)',
  2611454: 'Geschäftsfelder um Information Technology: Trading & Clearing (Finanzderivate, Commodities, '
    + 'Wertpapiere, FX/digitale Assets, Marktdaten, Handelsausführung und Analysen), Securities Services '
    + '(Abwicklung und Verwahrung, Sicherheiten- und Liquiditätsmanagement), Investment Management '
    + 'Solutions (Software Solutions, ESG-Daten und Research, Index), Fund Services (Fondsabwicklung und '
    + '-distribution, Fondsdaten)',
  // the Prague location pictures with words in them (order 192)
  1859412: 'Deutsche Börse Group’s office building in Prague, with the Deutsche Börse name on its roof',
  1866452: 'The words Deutsche Börse Group on a glass front, people walking behind it',

  // 25 years since the IPO (DE 25-jahre-ipo, EN 25db1): the 2001 campaign posters beside
  // today's motifs
  4901052: poster(
    { poster: 'eine fliegende Untertasse, „Wenn Sie mal von Außerirdischen entführt worden sind, ist Ihnen unsere Technologie sicher geläufig.“', today: 'eine Figur steigt auf einer Leiter einen Baum hinauf in die Wolken' },
    { poster: 'a flying saucer, "If you have ever been abducted by aliens, you will surely be familiar with our technology."', today: 'a figure climbing a ladder up a tree into the clouds' },
  ),
  4901056: poster(
    { poster: 'eine Steinschleuder, „Manche Firmen sind clever – wie David. Manche Firmen sind groß – wie Goliath. Dürfen wir vorstellen: Daviath.“', today: 'ein Gesicht, aus dessen Kopf Pflanzen wachsen', sticker: false },
    { poster: 'a slingshot, "Some companies are clever – like David. Some companies are big – like Goliath. May we introduce: Daviath."', today: 'a face with plants growing out of its head', sticker: false },
  ),
  4901058: poster(
    { poster: 'eine Spritze, „Dass wir auf legale Weise so schnell sind, will die Konkurrenz nicht wahrhaben. Demnächst müssen wir wohl zur Dopingkontrolle.“', today: 'eine Hand, die als Rakete durch die Sterne fliegt' },
    { poster: 'a syringe, "Our competitors refuse to believe that we are this fast by legal means. Soon we will probably have to take a doping test."', today: 'a hand flying through the stars as a rocket' },
  ),
  4901060: poster(
    { poster: 'zwei Zahnräder, „Mit unserer Zuverlässigkeit sollten wir ernsthaft einen Eintrag ins Guinness-Buch der Rekorde erwägen. Als größtes Schweizer Uhrwerk.“', today: 'ein Vorhängeschloss, dessen Bügel zwei Hände im Handschlag bilden' },
    { poster: 'two cogwheels, "With our reliability we should seriously consider an entry in the Guinness Book of Records. As the largest Swiss clockwork."', today: 'a padlock whose shackle is two hands in a handshake' },
  ),
  4901062: poster(
    { poster: 'ein Fernseher, „Was wir von Transparenz halten? Nun, wären wir ein Krimi, wüsste jeder nach der ersten Minute, wer der Täter ist.“', today: 'ein aufgeschlagenes Buch, das sich wie ein Fenster mit Vorhängen öffnet' },
    { poster: 'a television set, "What we think of transparency? Well, if we were a crime thriller, everyone would know who did it after the first minute."', today: 'an open book that opens like a window with curtains' },
  ),
  4901064: poster(
    { poster: 'ein Megafon, „Wenn Sie uns fragen ‚Sind Sie groß?‘, kriegen Sie als Antwort ein Echo.“', today: 'zwei Elefanten, gebildet aus zwei Händen' },
    { poster: 'a megaphone, "If you ask us \'Are you big?\', the answer you get is an echo."', today: 'two elephants formed by two hands' },
  ),
  4901068: poster(
    { poster: 'ein Globus mit dem Pazifik, „Die Liquidität auf unseren Märkten … tja, wie soll man das beschreiben? Nun, kennen Sie den Pazifischen Ozean?“', today: 'ein Glas Wasser mit einer Blume und einem Strohhalm', sticker: false },
    { poster: 'a globe showing the Pacific, "The liquidity on our markets … well, how to describe it? Do you know the Pacific Ocean?"', today: 'a glass of water with a flower and a straw', sticker: false },
  ),
  4901070: poster(
    { poster: 'eine Stoppuhr, „Präzision hat für uns immer eine bedeutende Rolle gespielt. Seit unserer Gründung vor 415 Jahren, 3 Monaten, 27 Tagen, 4 Stunden und 23 Minuten.“', today: 'eine Hand hält eine Lupe, in der ein Auge zu sehen ist', sticker: false },
    { poster: 'a stopwatch, "Precision has always played an important role for us. Ever since we were founded 415 years, 3 months, 27 days, 4 hours and 23 minutes ago."', today: 'a hand holding a magnifying glass with an eye in it', sticker: false },
  ),
  // 25 years of growth at a glance: counters that count up from 2001 to today
  4914876: 'Dividende je Aktie: von 0,36 € auf 4,00 €',
  4914880: 'Länder mit Mitarbeitenden: von 6 auf 35',
  4914884: 'Nationalitäten der Mitarbeitenden: von 35 auf 127',
  4914888: 'Anzahl Mitarbeitende: von 1.123 auf 16.475',
  4855010: 'Dividend per share: from €0.36 to €4.00',
  4854982: 'Countries with employees: from 6 to 35',
  4854984: 'Employee nationalities: from 35 to 127',
  4925164: 'Number of employees: from 1,123 to 16,475',

  // D7 explainers
  2798554: 'Emission elektronischer Wertpapiere über D7, Vorteile von D7: D7 Digitiser, D7 Digital, D7 DLT und '
    + 'D7 Streamer greifen wie Puzzleteile ineinander. 1 Reduzierte Kosten aufgrund von papierlosen automatisierten '
    + 'Prozessen, 2 taggleiche Emission dank vollautomatisierter Abwicklung über die gesamte Wertschöpfungskette, '
    + '3 volle Transparenz und smartes Lifecycle-Management, 4 reduzierter Abstimmungsaufwand, 5 Kompatibilität mit '
    + 'existierenden Systemen',
  2798460: 'Issuance of electronic securities via D7 Infrastructure components, D7 product family: D7 Digitiser, '
    + 'D7 Digital, D7 DLT and D7 Streamer fit together like puzzle pieces. Key benefits: 1 reduced costs due to '
    + 'paperless and automated processes, 2 same-day issuance thanks to straight-through processing for the entire '
    + 'value chain, 3 full transparency and smart lifecycle management, 4 reduced need for reconciliation, '
    + '5 interoperability with existing systems',

  // locations
  3002740: 'World map of Deutsche Börse Group’s 65 locations: main hubs in Europe (dark blue) and countries with '
    + 'Deutsche Börse Group employees (light blue) in Europe, North and South America, the Middle East, Asia and '
    + 'Australia. As of September 30, 2026',
  3002748: 'Weltkarte der 65 Standorte der Deutsche Börse Group: Hauptstandorte in Europa (dunkelblau) und Länder '
    + 'mit Mitarbeitenden der Deutsche Börse Group (hellblau) in Europa, Nord- und Südamerika, dem Nahen Osten, '
    + 'Asien und Australien. Stand: 30. September 2026',

  // sustainability strategy: five fields of action
  4030808: 'The five fields of action of the sustainability strategy: Climate – contributing to the achievement of '
    + 'the Paris Climate Agreement through our long-term climate strategy, net-zero target, and transition plan. '
    + 'Employees – attracting external talent, targeting internal skills development, and promoting inclusion and '
    + 'equal opportunities. Entrepreneurial action – demonstrating ethical behavior in all business activities '
    + 'through sound management principles. Stakeholder engagement – promoting dialogue and cooperation on '
    + 'sustainability issues in national and international networks. Sustainability-related business – '
    + 'integrating sustainability aspects into our products and services and providing tailor-made solutions to '
    + 'support our customers in meeting a wide range of regulatory requirements.',
  4030790: 'Die fünf Handlungsfelder der Nachhaltigkeitsstrategie: Klima – Beitrag zur Erreichung des Pariser '
    + 'Klimaabkommens durch unsere langfristige Klimastrategie, das Netto-Null-Ziel und den Übergangsplan. '
    + 'Mitarbeitende – Gewinnung externer Talente, gezielte interne Kompetenzentwicklung sowie Förderung von '
    + 'Inklusion und Chancengleichheit. Unternehmerisches Handeln – ethisch einwandfreies Verhalten in allen '
    + 'Geschäftstätigkeiten. Stakeholder Engagement – Förderung des Dialogs und der Zusammenarbeit zu '
    + 'Nachhaltigkeitsthemen in nationalen und internationalen Netzwerken. Geschäft mit Nachhaltigkeitsbezug – '
    + 'Integration von Nachhaltigkeitsaspekten in unsere Produkte und Dienstleistungen sowie Bereitstellung '
    + 'maßgeschneiderter Lösungen, um unsere Kunden bei der Erfüllung vielfältiger regulatorischer Anforderungen '
    + 'zu unterstützen.',

  // sustainability governance
  4033564: 'Sustainability governance: the Executive Board (CEO, CFO) informs the Supervisory Board if needed. The '
    + 'Group Sustainability Committee (GSC) gives the Executive Board an annual progress and performance report; '
    + 'the CSO (Chief Sustainability Officer) informs it regularly. The GSC sets minimum requirements for the Group '
    + 'ESG Strategy and monitors their implementation via governance controls; the CSO collects and controls ESG '
    + 'related data for Sustainability Reporting, similar to financial reporting; strategy and reporting are in '
    + 'frequent exchange. Divisional Sustainability Officers and Group functions report to them.',
  4034762: 'Nachhaltigkeits-Governance: Der Vorstand (CEO, CFO) gibt dem Aufsichtsrat Informationen weiter, falls '
    + 'erforderlich. Das Group Sustainability Committee (GSC) gibt dem Vorstand einen jährlichen Zwischen- und '
    + 'Leistungsbericht, der CSO (Chief Sustainability Officer) informiert ihn regelmäßig. Das GSC legt '
    + 'Mindestanforderungen für die Group ESG Strategy fest und überwacht die Umsetzung durch Governance-Kontrollen; '
    + 'der CSO erfasst und kontrolliert ESG-bezogene Daten für das Sustainability Reporting, ähnlich wie bei der '
    + 'Finanzberichterstattung; beide stehen im stetigen Austausch. Divisional Sustainability Officers und '
    + 'Gruppenfunktionen erstatten ihnen Bericht.',

  // remuneration system of the Executive Board
  4339414: 'Overview of the remuneration system 2025. Non-performance-based remuneration components: Base salary – '
    + 'fixed, contractually agreed remuneration paid out in twelve equal installments; amount based on knowledge '
    + 'and experience relevant to the position. Fringe benefits – company car also for private use, insurance '
    + 'cover, reimbursement of expenses for maintaining a second home, relocation costs, assumption of security '
    + 'costs, possible one-off replacement payments to newly appointed Executive Board members for forfeiting '
    + 'variable remuneration from previous employers. Pension substitute – in general, a lump-sum, earmarked amount '
    + 'for personal pension provision, which is paid out in cash. Performance-based remuneration components: '
    + 'Performance Bonus (incl. restricted stock) – target bonus system; performance criteria 1/3 net revenue '
    + '(market expectation & absolute growth), 1/3 EBITDA (market expectation & absolute growth), 1/3 individual '
    + 'targets (incl. sustainability targets); target achievement 0–200%; cap 200% of target amount; payout 50% in '
    + 'cash, 50% grant of restricted stock with four-year blocking period. Performance Shares – Performance Share '
    + 'Plan (PSP); performance criteria 40% relative total shareholder return (relative TSR) vs. DAX, STOXX Europe '
    + '600 Financial Services, S&P 500 Capital Markets (each weighted with 1/3), 35% cash earnings per share (EPS), '
    + '25% sustainability targets; performance period five years; target achievement 0–250%; cap 400% of target '
    + 'amount; payout following the five-year performance period with requirement to fully invest in shares. '
    + 'Further remuneration components: Malus/clawback – partial or full reduction/clawback of variable '
    + 'remuneration possible; both compliance malus and clawback clause as well as restatement clawback clause '
    + 'implemented. Share ownership guidelines (SOG) – requirement to buy shares corresponding to 200% (CEO) and '
    + '100% (ordinary Board members) of gross base salary; four-year build-up period; requirement to hold the '
    + 'shares for the entire term of office. Maximum remuneration: CEO EUR 12,000,000; ordinary Board members EUR '
    + '6,000,000.',
  4339458: 'Überblick über das Vergütungssystem 2025. Erfolgsunabhängige Vergütungskomponenten: Grundvergütung – '
    + 'feste vertraglich vereinbarte Vergütung, die in zwölf gleichen Teilbeträgen ausbezahlt wird; Höhe orientiert '
    + 'sich an den für die Tätigkeit relevanten Kenntnissen und Erfahrungen. Nebenleistungen – Dienstwagen auch zur '
    + 'privaten Nutzung, Versicherungsleistungen, Erstattung von Aufwendungen für doppelte Haushaltsführung, '
    + 'Umzugskosten, Kostenübernahme für Sicherheitsmaßnahmen, etwaige einmalige Ausgleichszahlungen an neu '
    + 'eintretende Vorstände für bei ehemaligen Arbeitgebern entfallene variable Vergütung. Versorgungsentgelt – '
    + 'grundsätzlich pauschaler, zweckgebundener Betrag zur Eigenvorsorge, der in bar ausbezahlt wird. '
    + 'Erfolgsabhängige Vergütungskomponenten: Performance Bonus (inkl. Restricted Stock) – Zielbonus-System; '
    + 'Leistungskriterien 1/3 Nettoerlöse (Markterwartung & absolutes Wachstum), 1/3 EBITDA (Markterwartung & '
    + 'absolutes Wachstum), 1/3 individuelle Ziele (inkl. Nachhaltigkeitszielen); Zielerreichung 0–200 %; '
    + 'Begrenzung 200 % des Zielbetrags; Auszahlung 50 % in bar, 50 % Restricted Stock mit vierjähriger Sperrfrist. '
    + 'Performance Shares – Performance Share Plan (PSP); Leistungskriterien 40 % relativer Total Shareholder Return '
    + '(relativer TSR) vs. DAX, STOXX Europe 600 Financial Services, S&P 500 Capital Markets (jeweils mit 1/3 '
    + 'gewichtet), 35 % Cash Earnings per Share (EPS), 25 % Nachhaltigkeitsziele; Performance-Periode fünf Jahre; '
    + 'Zielerreichung 0–250 %; Begrenzung 400 % des Zielbetrags; Auszahlung nach der fünfjährigen '
    + 'Performance-Periode mit Verpflichtung zum vollständigen Aktieninvestment. Weitere Vergütungskomponenten: '
    + 'Malus/Clawback – teilweise oder vollständige Reduzierung bzw. Rückforderung der variablen Vergütung möglich; '
    + 'sowohl Compliance Malus und Clawback als auch Restatement Clawback implementiert. Share Ownership Guidelines '
    + '(SOG) – Verpflichtung zum Kauf von Aktien in Höhe von 200 % bzw. 100 % (Vorstandsvorsitzender bzw. '
    + 'ordentliche Vorstandsmitglieder) der Brutto-Grundvergütung; Aufbauphase von vier Jahren; Verpflichtung zum '
    + 'Halten dieser Aktien während der gesamten Vorstandstätigkeit. Maximalvergütung: Vorstandsvorsitzender '
    + '12.000.000 €; ordentliche Vorstandsmitglieder 6.000.000 €.',

  // values
  4544000: 'Our priorities: Performance, Reliability, Integrity, Openness, Responsibility. We Get Great Things Done – '
    + 'in everything we do, we put our customers first. Our objectives are to pursue clear goals and to drive '
    + 'technology and innovation. We Are Dependable – we execute our decisions and deliver on our promises. We '
    + 'leverage teamwork to provide secure and best-in-class products and services. We Are Ethical – we are sincere '
    + 'and value-driven, complying with the law and setting higher standards wherever possible. We Are Open-minded '
    + '– we value and promote diversity and oppose discrimination, treating each other with respect and '
    + 'appreciation across entities, time zones, and languages. We Make an Impact – organizing transparent and '
    + 'stable markets is our commitment. We act sustainably, contribute to the prosperity of society, and are good '
    + 'corporate citizens.',
  4543998: 'Unsere Prioritäten: Leistung, Verlässlichkeit, Integrität, Offenheit, Verantwortung. Uns gelingt '
    + 'Außergewöhnliches – die Kunden stehen für uns an erster Stelle. Wir verfolgen klare und anspruchsvolle Ziele '
    + 'und treiben Technologie und Innovation voran. Wir sind zuverlässig – wir setzen unsere Entscheidungen um und '
    + 'halten unsere Versprechen. Wir bieten sichere und erstklassige Produkte und Dienstleistungen an und sind '
    + 'stark durch Teamarbeit. Wir handeln nach ethischen Grundsätzen – wir sind aufrichtig und werteorientiert. Wir '
    + 'halten uns an die Gesetze und setzen höhere Standards, wann immer dies möglich ist. Wir sind offen für Neues – '
    + 'wir schätzen und fördern Vielfalt, und wir bekämpfen Diskriminierung. Wir behandeln einander mit Respekt und '
    + 'Wertschätzung – über alle Unternehmensbereiche, Zeitzonen und Sprachgrenzen hinweg. Wir erzielen Wirkung – '
    + 'wir setzen uns ein für transparente und stabile Märkte. Wir handeln nachhaltig und tragen zum Wohlergehen '
    + 'der Gesellschaft bei. Unser Unternehmen handelt wie ein engagierter Bürger.',

  // supplier portal
  4849926: 'Trust – working with our valued partners, we create a trusted environment where long-term relationships '
    + 'can thrive. Transparency – through our supplier portal, we ensure that all processes, requirements, and '
    + 'performance metrics are clearly communicated and easily accessible. Innovation – we strive to establish '
    + 'long-term mutually beneficial relationships with suppliers that are committed to quality, service, innovation, '
    + 'and continuous improvement. Sustainability – the aim of our supplier management within Corporate Purchasing '
    + 'at DBG is to ensure compliance with basic ethical, environmental and social standards.',
  4883784: 'Vertrauen – gemeinsam mit unseren geschätzten Partnern schaffen wir ein vertrauensvolles Umfeld, in dem '
    + 'langfristige Geschäftsbeziehungen gedeihen können. Transparenz – über unser Lieferantenportal stellen wir '
    + 'sicher, dass alle Prozesse, Anforderungen und Leistungskennzahlen klar kommuniziert und leicht zugänglich '
    + 'sind. Innovation – unser Ziel ist es, langfristige und für beide Seiten vorteilhafte Beziehungen aufzubauen, '
    + 'die von Qualität, Service, Innovation und kontinuierlicher Verbesserung geprägt sind. Nachhaltigkeit – das '
    + 'Ziel unseres Lieferantenmanagements im Bereich Corporate Purchasing der DBG ist die Sicherstellung der '
    + 'Einhaltung grundlegender ethischer, ökologischer und sozialer Standards.',

  // alts written by hand in the documents in earlier orders (176b, 178, 189) that a re-import
  // emptied: www gives these pictures a placeholder or no alt (order 194)
  1442156: 'Learn more: Letter from the CEO. Theodor Weimer, Chief Executive Officer, '
    + 'Deutsche Börse AG: “We have exceeded our high expectations and have grown '
    + 'considerably.”',
  1745138: 'Letter from the CEO: “In 2019, Deutsche Börse achieved its targets. During an '
    + 'eventful year, we continued following the direction of our ‘Roadmap 2020’.”',
  2239702: 'Listen on Apple Podcasts',
  2239866: 'Listen on Spotify',
  2377120: 'Letter from the CEO: “We at Deutsche Börse have proved to be a pillar of '
    + 'stability in the Covid-dominated year 2020, a time of great uncertainty, and '
    + 'fulfilled all our growth and profitability targets.”',
  2566612: 'We at Deutsche Börse create trust in the markets of today and tomorrow',
  2869762: 'Nettoerlöse: 9 % CAGR (2019–2021)',
  2869798: 'EBITDA: 10 % CAGR (2019–2021)',
  2869802: 'ESG-Nettoerlöswachstum: 210 % (inkl. ISS-Akquisition)',
  2877262: 'Net revenue: 9% CAGR (2019–2021)',
  2877264: 'EBITDA: 10% CAGR (2019–2021)',
  2877266: 'ESG net revenue growth: 210% (incl. ISS acquisition)',
  2992784: '99,9 % Verfügbarkeit der Systeme',
  2992786: '75 % Zufriedenheit der Mitarbeitenden',
  2992788: '95. Perzentil ESG-Ratings',
  2992804: '99.9% system availability',
  2992808: '75% employee satisfaction',
  2992814: '95th percentile ESG ratings',
  3289924: 'dapr. zertifiziert: Volontariats-/Traineeprogramm',
  5458414: 'Engineers of The Capital Markets',
  5604980: 'Podcast Börsenplatz Folge 59',
  5611568: 'Social Days 2026',
  5678318: 'Podcast Börsenplatz Folge 60',
  // the annual reports' CEO-letter quotes and business-area circles, www's alt "intro" (order 194)
  1502742: 'Four linked circles: Pre-trading, Trading & clearing, Post-trading and, in the '
    + 'middle, Information technology. Beside them: As an international exchange '
    + 'organisation and innovative market infrastructure provider, Deutsche Börse Group '
    + 'offers its customers a wide range of products, services and technologies '
    + 'covering the entire value chain of financial markets. Its business areas include '
    + 'pre-trading, i.e. the provision of indices and dissemination of market data, '
    + 'services for trading and clearing (settlement) of investment instruments, and '
    + 'post-trading, i.e. custody of securities and other financial instruments, as '
    + 'well as services for collateral management and liquidity management. In '
    + 'addition, the Group develops state-of-the-art IT solutions and offers IT systems '
    + 'all over the world.',
  1745162: 'Four linked circles: Pre-trading, Trading & clearing, Post-trading and, in the '
    + 'middle, Information technology. Beside them: As an international exchange '
    + 'organisation and innovative market infrastructure provider, Deutsche Börse Group '
    + 'offers its customers a wide range of products, services and technologies '
    + 'covering the entire value chain of financial markets. Its business areas include '
    + 'pre-trading, i.e. the provision of indices and dissemination of market data, '
    + 'services for trading and clearing (settlement) of investment instruments, and '
    + 'post-trading, i.e. custody of securities and other financial instruments, as '
    + 'well as services for collateral management and liquidity management. In '
    + 'addition, the Group develops state-of-the-art IT solutions and offers IT systems '
    + 'all over the world.',
  2377108: 'Four linked circles: Pre-trading, Trading & clearing, Post-trading and, in the '
    + 'middle, Information technology. Beside them: As an international exchange '
    + 'organisation and innovative market infrastructure provider, Deutsche Börse Group '
    + 'offers its customers a wide range of products, services and technologies '
    + 'covering the entire value chain of financial markets. Its business areas include '
    + 'the provision of index and analytics solutions, trading and clearing services of '
    + 'investment instruments, securities settlement and custody, collateral and '
    + 'liquidity management, and investment fund services. In addition, the Group '
    + 'develops state-of-the-art IT solutions and offers IT systems all over the world.',
  2725778: 'Quote from the letter from the CEO: “Although the environment was difficult, we '
    + 'reported very good results in 2021 and achieved our growth and profitability '
    + 'targets. That is further proof of how strong our diversified business model is.”',
  2985350: 'Zitat aus dem Brief des Vorstandsvorsitzenden: „Wir haben trotz schwieriger '
    + 'äußerer Umstände im Jahr 2021 ein sehr gutes Ergebnis erzielt und unsere '
    + 'Wachstums- und Profitabilitätsziele erreicht. Das ist – einmal mehr – Beweis für '
    + 'die Stärke unseres diversifizierten Geschäftsmodells.“',
  // order 196: pictures behind weak www alts (credits, repeated or file-name alts) that carry words
  // or name what they show; the logos and portraits keep their names
  5400784: {
    de: 'Ein Segler von Team Malizia am Mast der Malizia 4, auf dem Segel die Logos von 360T, Clearstream und Deutsche Börse Group',
    en: 'A Team Malizia sailor at the mast of Malizia 4, the sail showing the 360T, Clearstream and Deutsche Börse Group logos',
  },
  4990650: {
    de: 'Podiumsdiskussion beim Derivatives Forum Frankfurt, dahinter: „Build the future of financial markets. Build yours. Careers in Finance, Trading & IT“',
    en: 'Panel discussion at the Derivatives Forum Frankfurt, behind it: "Build the future of financial markets. Build yours. Careers in Finance, Trading & IT"',
  },
  5337928: {
    de: 'J.P. Morgan Asset Management läutet die Glocke auf dem Parkett, dahinter: „Home of active ETFs“',
    en: 'J.P. Morgan Asset Management rings the bell on the trading floor, behind it: "Home of active ETFs"',
  },
  5337924: {
    de: 'Eine Veranstaltung von Citi auf dem Parkett der Frankfurter Wertpapierbörse',
    en: 'A Citi event on the trading floor of the Frankfurt Stock Exchange',
  },
  3522742: {
    de: 'Kopfhörer-Symbol: „Enjoy with headphones“',
    en: 'Headphones icon: "Enjoy with headphones"',
  },
  1596586: 'We at Deutsche Börse Group create trust in the markets of today and tomorrow.',
  4314698: '360T',
  4320192: 'Clearstream',
  4314696: 'Crypto Finance',
  4320190: 'Deutsche Börse Group',
  4314694: 'EEX Group',
  4320188: 'Eurex',
  4320186: 'ISS STOXX',
  4314690: 'Quantitative Brokers',
  4314688: 'SimCorp',
  1866454: 'Deutsche Börse Group',
  1858936: 'The Cube',
  4068926: 'The Cube',
  5460604: 'Frankfurt/Main',
  1873204: 'Frankfurt/Main',
  4668442: 'Stephan Leithner, CEO of Deutsche Börse Group',
  5019530: 'Stephan Leithner, CEO of Deutsche Börse Group',
  5460672: 'Stephan Leithner, CEO of Deutsche Börse Group',
  4668440: 'Dr. Stephan Leithner, CEO der Deutsche Börse Group',
  5019528: 'Dr. Stephan Leithner, CEO der Deutsche Börse Group',
  5361672: 'Dr. Stephan Leithner, CEO der Deutsche Börse Group',
  2948338: 'Christoph Böhm',
  1451954: 'Christoph Böhm',
};

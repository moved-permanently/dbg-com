/* eslint-disable */
/* global WebImporter */
/**
 * Eurex page cleanup.
 * beforeTransform: drop the chrome (header, footer, toolbar, cookie banner, market status box,
 *   print/share buttons, cookie layers, TradingView widget, LinkedIn widget, homepage product
 *   search field) and mark the source's own tables.
 * afterTransform: rich text tables -> table blocks (contact tables -> teaser-grid contact cards),
 *   p--heading-N -> headings, links to pages that are not imported -> www.eurex.com.
 */
import {
  block, importLang, importWords, richHeadings, tableBlock, txt,
} from '../parsers/eurex-utils.js';

const SOURCE = 'https://www.eurex.com';

/** source paths imported into dbg-eurex -> their Edge Delivery path (lower case, no trailing slash) */
export const IMPORTED = [
  '/ex-en',
  '/ex-en/markets',
  '/ex-en/markets/idx/dax',
  '/ex-en/markets/idx/dax/DAX-Futures-139902',
  '/ex-en/markets/idx/stx/euro-stoxx-50-derivatives',
  '/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Futures-160088',
  '/ex-en/markets/productSearch',
  '/ex-en/find/circulars',
  '/ex-en/find/circulars/circular-5789576',
  '/ex-en/rules-regs',
  '/ex-en/find/about-us',
  // order 2: level-1 landing pages (Clear has none under /ex-en/), News Center, FGBL, ODAX
  '/ex-en/trade',
  '/ex-en/data',
  '/ex-en/support',
  '/ex-en/find/news-center',
  '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-Bund-Futures-137298',
  '/ex-en/markets/idx/dax/DAX-Options-139884',
  // order 28: markets overviews, trading pages, the Find landing and Contact us
  '/ex-en/markets/idx',
  '/ex-en/markets/idx/stx',
  '/ex-en/markets/int',
  '/ex-en/markets/equ',
  '/ex-en/markets/vol',
  '/ex-en/markets/fx',
  '/ex-en/trade/trading-hours',
  '/ex-en/trade/transaction-fees',
  '/ex-en/trade/trading-calendar/holiday-regulations',
  '/ex-en/trade/exchange-membership',
  '/ex-en/find',
  '/ex-en/find/contact-us',
  // order 48: the www.eurex.com pages the showcase links to most (nav and home first)
  '/ex-en/markets/idx/trf',
  '/ex-en/markets/idx/equity-index-esg',
  '/ex-en/markets/idx/msci',
  '/ex-en/find/contact-us/hotlines',
  '/ex-en/markets/eurex-repo',
  '/ex-en/markets/idx/country',
  '/ex-en/markets/idx/daily-opt',
  '/ex-en/markets/idx/ftse',
  '/ex-en/markets/idx/micro-product-suite',
  '/ex-en/markets/idx/mini-dax',
  '/ex-en/markets/idx/qis-index-futures',
  '/ex-en/rules-regs/eurex-rules-regulations',
  '/ex-en/find/asia-markets-hub',
  // order 55: batch 5, the nav's level-2 pages and the Find pages the showcase links to most
  '/ex-en/find/forum',
  '/ex-en/find/us-markets-hub',
  '/ex-en/markets/did',
  '/ex-en/trade/market-making-and-liquidity-provisioning',
  '/ex-en/rules-regs/eurex-repo-rules-regulations',
  '/ex-en/markets/etf-etc',
  '/ex-en/markets/crypto',
  '/ex-en/markets/com',
  '/ex-en/trade/participant-lists',
  '/ex-en/trade/sponsored-access',
  '/ex-en/trade/order-book-trading',
  '/ex-en/trade/eurex-t7-entry-services',
  '/ex-en/trade/market-models',
  '/ex-en/trade/trading-tools',
  '/ex-en/trade/margin-calculators',
  '/ex-en/support/information-channels',
  '/ex-en/support/f7',
  '/ex-en/rules-regs/corporate-actions',
  '/ex-en/rules-regs/eurex-derivatives-us',
  '/ex-en/rules-regs/regulations',
  '/ex-en/rules-regs/sanctions',
  '/ex-en/find/about-us/eurex-repo',
  '/ex-en/find/contact-us/addresses',
  '/ex-en/find/contact-us/complaints',
  '/ex-en/find/contact-us/whistleblowers',
  '/ex-en/find/news-center/eurex-podcast',
  '/ex-en/find/news-center/events',
  '/ex-en/find/news-center/news',
  '/ex-en/find/about-us/management-boards',
  '/ex-en/data/statistics',
  // order 61: batch 6, the nav's last level-2 pages, Find pages, the most linked level-3 pages
  '/ex-en/data/deutsche-boerse-mds',
  '/ex-en/data/free-reference-data-api',
  '/ex-en/support/compliance',
  '/ex-en/support/emergencies-and-safeguards',
  '/ex-en/support/initiatives',
  '/ex-en/support/onboarding',
  '/ex-en/support/technology',
  '/ex-en/support/trading-activity',
  '/ex-en/find/news-center/forms',
  '/ex-en/find/news-center/media',
  '/ex-en/find/news-center/webcast-replays',
  '/ex-en/find/about-us/eurex-clearing',
  '/ex-en/find/about-us/sustainability',
  '/ex-en/find/about-us/the-market-place',
  '/ex-en/find/about-us/important-warning',
  '/ex-en/markets/etf-etc/etc',
  '/ex-en/markets/vol/vstoxx',
  '/ex-en/rules-regs/eurex-derivatives-us/direct-market-access-from-the-us',
  '/ex-en/trade/market-models/eurex-enlight',
  '/ex-en/find/forum/derivatives-insights-asia',
  '/ex-en/markets/did/eqt-idx-div-fut',
  '/ex-en/markets/eurex-repo/gc-pooling',
  '/ex-en/markets/int/long-term-interest-rates',
  '/ex-en/markets/int/mon',
  '/ex-en/rules-regs/eurex-derivatives-us/Eligible-foreign-security-futures-products-under-2009-SEC-Order-and-Commodity-Exchange-Act',
  '/ex-en/rules-regs/eurex-derivatives-us/eurex-options-in-the-us-for-eligible-customers',
  '/ex-en/rules-regs/regulations/priips-kids',
  '/ex-en/trade/eurex-t7-entry-services/block-trades',
  '/ex-en/trade/eurex-t7-entry-services/exchange-for-physicals',
  '/ex-en/trade/market-models/eurex-plp',
  // order 66: batch 7, the level-3 nav pages the showcase links to most
  '/ex-en/rules-regs/eurex-derivatives-us/us-introducing-broker-direct-eurex-access',
  '/ex-en/trade/eurex-t7-entry-services/multilateral-brokerage-functionality',
  '/ex-en/trade/eurex-t7-entry-services/delta-tam',
  '/ex-en/trade/eurex-t7-entry-services/vola-trades',
  '/ex-en/trade/eurex-t7-entry-services/flex-trades',
  '/ex-en/trade/eurex-t7-entry-services/trade-at-index-close',
  '/ex-en/trade/eurex-t7-entry-services/exchange-for-swaps',
  '/ex-en/trade/eurex-t7-entry-services/non-disclosure-facility',
  '/ex-en/trade/market-models/eurex-improve',
  '/ex-en/rules-regs/regulations/mifid-mifir',
  '/ex-en/markets/did/eqt-idx-div-opt',
  '/ex-en/markets/etf-etc/eqt-idx-etfs',
  '/ex-en/markets/etf-etc/fixed-income-etfs',
  '/ex-en/markets/crypto/ftse-bitcoin-ethereum',
  '/ex-en/markets/eurex-repo/special-and-gc-repo',
  '/ex-en/markets/eurex-repo/hqlax',
  '/ex-en/markets/eurex-repo/etriparty',
  '/ex-en/markets/eurex-repo/indices',
  '/ex-en/markets/eurex-repo/buyside-services',
  '/ex-en/trade/participant-lists/market-maker-futures',
  '/ex-en/trade/participant-lists/market-maker-options',
  '/ex-en/trade/exchange-membership/admission-requirements',
  '/ex-en/trade/exchange-membership/trader-admission',
  '/ex-en/support/initiatives/archive',
  '/ex-en/rules-regs/corporate-actions/corporate-actions-procedures',
  '/ex-en/rules-regs/regulations/ibor-reform',
  '/ex-en/rules-regs/regulations/order-to-trade-ratio',
  '/ex-en/rules-regs/regulations/excessive-system-usage-fee',
  '/ex-en/find/forum/derivatives-insights-us-2026',
  '/ex-en/find/forum/paris-26',
  // order 71: batch 8 (Euro-EU Bond Futures, featured in the nav, instead of F7 Connectivity)
  '/ex-en/trade/participant-lists/independent-software-vendors',
  '/ex-en/trade/participant-lists/3rd-party-information-provider',
  '/ex-en/trade/participant-lists/brokers',
  '/ex-en/trade/exchange-membership/clearing-licenses',
  '/ex-en/markets/int/mon/3m-euro-str-futures',
  '/ex-en/support/initiatives/project-readiness',
  '/ex-en/support/initiatives/product-readiness',
  '/ex-en/support/initiatives/t7release15-1',
  '/ex-en/support/initiatives/member-section-releases',
  '/ex-en/markets/int/credit-index-futures',
  '/ex-en/markets/equ/equ-opt',
  '/ex-en/markets/equ/equity-trf',
  '/ex-en/markets/vol/variance-futures',
  '/ex-en/markets/com/cdx',
  '/ex-en/markets/fx/currency-pairs',
  '/ex-en/trade/trading-hours/trading-phases',
  '/ex-en/trade/order-book-trading/matching-principles',
  '/ex-en/trade/order-book-trading/trading-in-complex-instruments',
  '/ex-en/trade/order-book-trading/order-types',
  '/ex-en/trade/order-book-trading/order-handling',
  '/ex-en/trade/order-book-trading/account-structure',
  '/ex-en/trade/margin-calculators/risk-based-margincalculator',
  '/ex-en/support/technology/t7',
  '/ex-en/support/technology/t7-cloud-simulation',
  '/ex-en/support/technology/common-report-engine',
  '/ex-en/support/technology/connectivity',
  '/ex-en/support/technology/isv-service-provider',
  '/ex-en/support/emergencies-and-safeguards/volatility-interruption-functionality',
  '/ex-en/support/information-channels/circulars-newsflashes',
  '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-EU-Bond-Futures-4663136',
  // order 71: batch 9, the last four F7 pages
  '/ex-en/support/f7/vendors',
  '/ex-en/support/f7/faq',
  '/ex-en/support/f7/mifid-faq',
  '/ex-en/support/f7/connectivity',
  // order 137: German Eurex, the 86 German twins and the 70 German-only pages of www's German
  // navigation (tools/eurex-de/pairs.json); their links lead to the showcase's /ex-de pages
  '/ex-de',
  '/ex-de/marktdaten',
  '/ex-de/marktdaten/statistik',
  '/ex-de/ressourcen',
  '/ex-de/ressourcen/ueber-uns',
  '/ex-de/ressourcen/ueber-uns/das-unternehmen/eurex-gesellschaften',
  '/ex-de/ressourcen/ueber-uns/der-handelsplatz',
  '/ex-de/handel/handelszeiten/verlaengerte-handelszeiten',
  '/ex-de/ressourcen/rundschreiben',
  '/ex-de/ressourcen/kontakte-de',
  '/ex-de/ressourcen/kontakte-de/adressen',
  '/ex-de/ressourcen/veranstaltungen',
  '/ex-de/ressourcen/formulare',
  '/ex-de/ressourcen/news',
  '/ex-de/suche',
  '/ex-de/maerkte',
  '/ex-de/maerkte/com',
  '/ex-de/maerkte/com/cdx',
  '/ex-de/maerkte/did',
  '/ex-de/maerkte/did/exd',
  '/ex-de/maerkte/equ',
  '/ex-de/maerkte/etf-etc',
  '/ex-de/maerkte/etf-etc/eqt-idx-etfs',
  '/ex-de/maerkte/etf-etc/etc',
  '/ex-de/maerkte/etf-etc/fixed-income-etfs',
  '/ex-de/maerkte/fx',
  '/ex-de/maerkte/fx/fx',
  '/ex-de/maerkte/idx',
  '/ex-de/maerkte/idx/dax',
  '/ex-de/maerkte/idx/dax/DAX-Futures-141170',
  '/ex-de/maerkte/idx/dax/DAX-Optionen-141164',
  '/ex-de/maerkte/idx/esg',
  '/ex-de/maerkte/idx/mini-dax',
  '/ex-de/maerkte/idx/msc',
  '/ex-de/maerkte/idx/stx',
  '/ex-de/maerkte/idx/stx/blc/EURO-STOXX-50-Index-Futures-950202',
  '/ex-de/maerkte/int',
  '/ex-de/maerkte/int/fix/staatsanleihen/Euro-Bund-Futures-138488',
  '/ex-de/maerkte/int/mon',
  '/ex-de/maerkte/produktueberblick',
  '/ex-de/maerkte/vol',
  '/ex-de/maerkte/vol/varianz-futures',
  '/ex-de/maerkte/vol/vstoxx',
  '/ex-de/rules-regs-de',
  '/ex-de/rules-regs-de/kapitalmassnahmen',
  '/ex-de/rules-regs-de/kapitalmassnahmen/verfahren-bei-kapitalmassnahmen',
  '/ex-de/rules-regs-de/eurex-derivate-in-den-usa',
  '/ex-de/rules-regs-de/eurex-repo-rules-regulations',
  '/ex-de/rules-regs-de/eurex-regelwerke',
  '/ex-de/rules-regs-de/excessive-system-usage-fee',
  '/ex-de/rules-regs-de/mifid-mifir',
  '/ex-de/rules-regs-de/order-to-trade-ratio',
  '/ex-de/rules-regs-de/priips-kids',
  '/ex-de/handel',
  '/ex-de/handel/eurex-t7-entry-services',
  '/ex-de/handel/eurex-t7-entry-services/block-trades',
  '/ex-de/handel/eurex-t7-entry-services/exchange-for-physicals',
  '/ex-de/handel/eurex-t7-entry-services/exchange-for-swaps',
  '/ex-de/handel/eurex-t7-entry-services/zusaetzliche-kontraktvarianten',
  '/ex-de/handel/eurex-t7-entry-services/multilaterale-brokerage-funktionalitaet',
  '/ex-de/handel/eurex-t7-entry-services/nichtanzeige-funktionalitaet',
  '/ex-de/handel/eurex-t7-entry-services/trade-at-index-close',
  '/ex-de/handel/eurex-t7-entry-services/vola-trades',
  '/ex-de/handel/boersenmitgliedschaft',
  '/ex-de/handel/boersenmitgliedschaft/non-clearing-mitgliedschaft',
  '/ex-de/handel/boersenmitgliedschaft/clearing-lizenzen',
  '/ex-de/handel/haendlerzulassung',
  '/ex-de/handel/margin-calculators',
  '/ex-de/handel/margin-calculators/risk-based-margincalculator',
  '/ex-de/handel/orderbuch-handel',
  '/ex-de/handel/orderbuch-handel/kontenstruktur',
  '/ex-de/handel/orderbuch-handel/matching-prinzipien',
  '/ex-de/handel/orderbuch-handel/orderverarbeitung',
  '/ex-de/handel/orderbuch-handel/orderarten',
  '/ex-de/handel/orderbuch-handel/strategy-trading',
  '/ex-de/handel/teilnehmerlisten',
  '/ex-de/handel/teilnehmerlisten/3rd-party-information-provider',
  '/ex-de/handel/teilnehmerlisten/brokers',
  '/ex-de/handel/teilnehmerlisten/isv-and-service-provider',
  '/ex-de/handel/teilnehmerlisten/market-making-futures',
  '/ex-de/handel/teilnehmerlisten/market-making-optionen',
  '/ex-de/handel/handelszeiten',
  '/ex-de/handel/handelszeiten/handelsphasen',
  '/ex-de/handel/handelsprogramme',
  '/ex-de/handel/transaktionsentgelte',
  '/ex-de/support',
  '/ex-de/maerkte/int/fix',
  '/ex-de/maerkte/int/fix-opt',
  '/ex-de/maerkte/int/Financing-of-Futures-CTDs',
  '/ex-de/maerkte/int/bond',
  '/ex-de/maerkte/int/SARON-Futures',
  '/ex-de/maerkte/int/packs-bundles',
  '/ex-de/maerkte/equ/opt',
  '/ex-de/maerkte/equ/fut',
  '/ex-de/maerkte/equ/aktien-trf',
  '/ex-de/maerkte/idx/trf',
  '/ex-de/maerkte/idx/six',
  '/ex-de/maerkte/idx/hex',
  '/ex-de/maerkte/idx/moc',
  '/ex-de/maerkte/idx/vse',
  '/ex-de/maerkte/did/edf',
  '/ex-de/maerkte/crypto',
  '/ex-de/maerkte/Eurex-Repo',
  '/ex-de/handel/handelskalender',
  '/ex-de/handel/handelskalender/handelskalender-archiv',
  '/ex-de/handel/production-newsboard',
  '/ex-de/handel/teilnehmerlisten/boersenmitglieder',
  '/ex-de/handel/teilnehmerlisten/datenanbieter',
  '/ex-de/handel/handelsprogramme/strategy-master',
  '/ex-de/handel/handelsprogramme/variancecalculator',
  '/ex-de/handel/margin-calculators/eurexotc-clear-prisma-margin-calculator',
  '/ex-de/marktdaten/statistik/online-marktstatistiken',
  '/ex-de/marktdaten/statistik/tagesstatistiken',
  '/ex-de/marktdaten/statistik/monatsstatistiken',
  '/ex-de/marktdaten/statistik/handelsstatistik',
  '/ex-de/marktdaten/statistik/snapshot-summary-reports',
  '/ex-de/marktdaten/handels-files',
  '/ex-de/marktdaten/handels-files/produktparameter-files',
  '/ex-de/marktdaten/handels-files/t7-entry-service-parameter',
  '/ex-de/marktdaten/handels-files/efs',
  '/ex-de/marktdaten/handels-files/efpf',
  '/ex-de/marktdaten/handels-files/efpi',
  '/ex-de/marktdaten/handels-files/com-instrumente',
  '/ex-de/marktdaten/handels-files/total-return-futures-conversion-parameter',
  '/ex-de/marktdaten/handels-files/produkt-und-preis-report',
  '/ex-de/marktdaten/handels-files/variance-futures-conversion-parameter',
  '/ex-de/marktdaten/handels-files/suspension-reports',
  '/ex-de/marktdaten/handels-files/positionslimite',
  '/ex-de/marktdaten/handels-files/cfi-codes',
  '/ex-de/marktdaten/handels-files/file-service-agreement',
  '/ex-de/marktdaten/clearing-files',
  '/ex-de/marktdaten/clearing-files/notifizierte-lieferbare-anleihen-konvertierungsfaktoren',
  '/ex-de/marktdaten/clearing-files/risikoparameter',
  '/ex-de/marktdaten/clearing-files/wertpapiere-margin-gruppen-und-klassen',
  '/ex-de/marktdaten/clearing-files/haircut-und-bereinigter-wechselkurs',
  '/ex-de/marktdaten/automatic-download',
  '/ex-de/marktdaten/real-time-daten',
  '/ex-de/marktdaten/historical-data',
  '/ex-de/marktdaten/analytische-daten',
  '/ex-de/rules-regs-de/kapitalmassnahmen/kapitalmassnahme-informationen',
  '/ex-de/rules-regs-de/kapitalmarktunion',
  '/ex-de/rules-regs-de/mifid-mifir/dea-dma',
  '/ex-de/rules-regs-de/mifid-mifir/nachhandelstransparenz',
  '/ex-de/rules-regs-de/bekanntmachung-von-sanktionsverfahren',
  '/ex-de/ressourcen/subskriptionen',
  '/ex-de/ressourcen/rundschreiben-newsflashes-abonnieren',
  '/ex-de/ressourcen/publikationen',
  '/ex-de/ressourcen/webcast-replays',
  '/ex-de/ressourcen/forums',
  '/ex-de/ressourcen/kontakte-de/regionale-sales-kontakte',
  '/ex-de/ressourcen/training',
  '/ex-de/ressourcen/training/e-vorlesungen',
  '/ex-de/ressourcen/training/ifm-screencasts',
  '/ex-de/ressourcen/ueber-uns/kernkompetenzen',
  '/ex-de/ressourcen/ueber-uns/das-unternehmen',
  // order 160: www pages our live pages linked to most
  '/ex-en/support/initiatives/t7release14-1',
  '/ex-en/support/initiatives/t7release15-0',
  '/ex-en/trade/participant-lists/sponsored-access-provider',
  '/ex-en/trade/trading-calendar/simulation-calendar',
  '/ex-en/markets/eurex-repo/gc-repo',
  '/ex-en/markets/eurex-repo/gcpooling',
  '/ex-en/markets/eurex-repo/special-repo',
  '/ex-en/support/initiatives/cross-project-calendar',
  '/ex-en/trade/participant-lists/market-data-vendors',
  '/ex-en/data/trading-files',
  '/ex-en/markets/equ/fut',
  '/ex-en/markets/int/long-term-interest-rates/fix',
  '/ex-en/data/automatic-file-downloads',
  '/ex-en/data/clearing-files',
  '/ex-en/markets/did/ssdf',
  '/ex-en/data/clearing-files/notified-deliverable-bonds-conversion-factors',
  '/ex-en/data/statistics/repo-statistics',
  '/ex-en/markets/fx/indicative-us-closing-prices',
  '/ex-en/markets/idx/msci/esg',
  '/ex-en/markets/idx/stx/esg',
  '/ex-en/markets/idx/stx/market-on-close',
  '/ex-en/markets/idx/trf/focus-day-on-funding-and-futurization-sessions',
  '/ex-en/markets/idx/trf/trf-products',
  '/ex-en/markets/int/mon/saron-futures',
  '/ex-en/markets/vol/vstoxx/vstoxx-focus',
  '/ex-en/rules-regs/corporate-actions/did-adjustments',
  '/ex-en/support/information-channels/t7-weekend-maintenance-activity-overview',
  '/ex-en/trade/margin-calculators/eurexotc-clear-prisma-margin-calculator',
  '/ex-en/trade/trading-tools/trf-calculator',
  // order 163: the next www pages our live pages link to most, English and German
  '/ex-en/support/initiatives/initiatives-lifecycle',
  '/ex-en/data/statistics/market-statistics-online',
  '/ex-en/markets/idx/stx/sectors',
  '/ex-en/markets/idx/stx/stoxx-europe-600',
  '/ex-en/markets/idx/stx/stoxx-us',
  '/ex-en/trade/trading-tools/variancecalculator',
  '/ex-en/data/clearing-files/risk-parameters',
  '/ex-en/data/trading-files/position-limits',
  '/ex-en/data/trading-files/product-information',
  '/ex-en/markets/idx/msci/country',
  '/ex-en/markets/idx/msci/factor',
  '/ex-en/markets/idx/msci/regional',
  '/ex-en/markets/idx/msci/sector',
  '/ex-en/markets/int/mon/euribor-derivatives',
  '/ex-en/markets/vol/vstoxx/vstoxx-futures-and-options',
  '/ex-en/trade/trading-calendar/indicative-trading-calendars',
  '/ex-en/trade/trading-tools/strategy-master',
  '/ex-de/datenschutz',
  '/ex-de/handel/margin-calculators/eurexotc-clear-prisma-margin-calculator/cloud-prisma-margin-estimator',
  '/ex-de/ressourcen/ueber-uns/das-unternehmen/die-boerse',
  '/ex-de/ressourcen/ueber-uns/das-unternehmen/organisationsstruktur',
  '/ex-en/markets/equ/equ-opt/options',
  '/ex-en/markets/eurex-repo/buyside-services/select-finance',
  '/ex-en/markets/eurex-repo/buyside-services/select-invest',
  '/ex-en/markets/fx/portfolio-margining',
  '/ex-en/markets/idx/country/six',
  '/ex-en/markets/idx/ftse/ftse-100',
  '/ex-en/markets/idx/mini-dax/broker-list',
  '/ex-en/markets/int/credit-index-futures/products',
  // order 165: the next 30, most inbound links first, DE/EN pairs where www pairs them
  '/ex-en/markets/vol/macro-events',
  '/ex-en/rules-regs/sanctions/publication-of-sanctions',
  '/ex-en/markets/idx/country/vse',
  '/ex-en/markets/idx/ftse/ftse-partnership',
  '/ex-en/markets/int/long-term-interest-rates/fix-opt',
  '/ex-en/markets/idx/ftse/ftse-all-world',
  '/ex-en/markets/idx/ftse/ftse-epra',
  '/ex-en/support/initiatives/archive/t7-release-9-1',
  '/ex-en/technology/connecting-to-the-exchange',
  '/ex-de/handel/margin-calculators/eurexotc-clear-prisma-margin-calculator/prisma-online-margin-calculator',
  '/ex-en/markets/idx/stx/sectors/esf',
  '/ex-de/maerkte/idx/stx/esf',
  '/ex-en/markets/idx/stx/sectors/eso',
  '/ex-de/maerkte/idx/stx/eso',
  '/ex-en/markets/idx/stx/sectors/sif',
  '/ex-de/maerkte/idx/stx/sif',
  '/ex-en/markets/idx/stx/sectors/sio',
  '/ex-de/maerkte/idx/stx/sio',
  '/ex-en/markets/equ/equity-trf/etrf',
  '/ex-de/maerkte/vol/vstoxx/vstoxx-futures-und-optionen',
  '/ex-de/maerkte/idx/stx/esg',
  '/ex-en/privacy-notice',
  '/ex-en/rules-regs/regulations/mifid-mifir/dea-dma',
  '/ex-en/rules-regs/regulations/mifid-mifir/post-trade-transparency',
  '/ex-en/markets/idx/stx/select',
  '/ex-de/maerkte/idx/stx/select',
  '/ex-en/markets/idx/stx/stoxx-europe-600/products',
  '/ex-de/maerkte/idx/stx/bmc',
  '/ex-en/disclaimer',
  '/ex-de/disclaimer',
  // order 169: the next 30, next in line first, most inbound links, DE/EN pairs where www pairs them
  '/ex-en/imprint',
  '/ex-de/impressum',
  '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds',
  '/ex-de/maerkte/int/fix/staatsanleihen',
  '/ex-en/markets/fx/The-best-of-both-worlds-in-FX',
  '/ex-en/markets/int/mon/Focus-Day',
  '/ex-en/technology/simulation-calendar',
  '/ex-de/ressourcen/ueber-uns/wichtiger-warnhinweis',
  '/ex-en/markets/idx/equity-index-esg/product-overview',
  '/ex-de/maerkte/idx/stx/blc',
  '/ex-de/maerkte/int/fix-opt/staatsanleihen',
  '/ex-de/maerkte/int/mon/estr',
  '/ex-de/maerkte/int/mon/euribor',
  '/ex-en/find/about-us/eurex-repo/eurex-repo-regulatory-disclosures',
  '/ex-en/find/about-us/eurex-repo/eurex-repo-remuneration',
  '/ex-en/find/tc/products',
  '/ex-en/markets/idx/trf/focus-day-on-futurization-sessions',
  '/ex-en/markets/int/financing-of-futures-ctds',
  '/ex-en/markets/int/mon/3m-euro-str-futures/estr',
  '/ex-en/rules-regs/regulations/ibor-reform/faq',
  '/ex-en/support/initiatives/archive/Annual-Eurex-Deutschland-Trading-Participant-due-diligence',
  '/ex-en/support/initiatives/archive/equity-basket-total-return-futures',
  '/ex-en/support/initiatives/archive/eurex-buy-side-trading-disclosure',
  '/ex-en/support/initiatives/archive/euro-stoxx-50-total-return-futures-transition-to-str-flat',
  '/ex-en/support/initiatives/archive/new-market-data-and-order-entry-switches',
  '/ex-en/support/initiatives/archive/passive-liquidity-protection',
  '/ex-en/support/initiatives/archive/release7',
  // order 172: the last linked pages nobody had looked at (T7 Release 13.1, TSL: PATH_ALIASES)
  '/ex-en/support/initiatives/archive/release71',
  '/ex-en/support/initiatives/archive/release8',
  '/ex-en/support/initiatives/archive/self-match-prevention',
  '/ex-en/support/initiatives/archive/Short-Code-Algo-ID-Upload-GUI',
  '/ex-en/support/initiatives/archive/t7-gui-launcher',
  '/ex-en/support/initiatives/archive/t7-market-on-close',
  '/ex-en/support/initiatives/archive/t7-release-10-0',
  '/ex-en/support/initiatives/archive/t7-release-10-1',
  '/ex-en/support/initiatives/archive/t7-release-11-1',
  '/ex-en/support/initiatives/archive/t7-release-8-1',
  '/ex-en/support/initiatives/archive/t7-release11-0',
  '/ex-en/support/initiatives/archive/t7-release13',
  '/ex-en/support/initiatives/archive/t7release120',
  '/ex-en/support/initiatives/archive/t7release121',
  '/ex-en/support/initiatives/archive/t7release70',
  '/ex-en/support/initiatives/archive/t7release71',
  '/ex-en/support/initiatives/archive/t7release80',
  '/ex-en/support/initiatives/archive/t7release90',
  '/ex-en/support/initiatives/archive/trading-hour-extension',
  // order 174: the next list, the www pages our pages from 165 to 172 link to (not /ex-en/clear:
  // www answers it with a 301 to /ec-en/, the Eurex Clearing site)
  '/ex-en/support/initiatives/archive/member-section-release-march2024',
  '/ex-en/support/initiatives/archive/member-section-release-february2024',
  '/ex-en/support/initiatives/archive/member-section-release-december2023',
  '/ex-en/support/initiatives/archive/member-section-release-october2023',
  '/ex-en/support/initiatives/archive/member-section-release-september2023',
  '/ex-en/support/initiatives/archive/member-section-release-june2023',
  '/ex-en/support/initiatives/archive/member-section-release-may2023',
  '/ex-en/support/initiatives/archive/member-section-release-april2023',
  '/ex-en/support/initiatives/archive/member-section-release-march2023',
  '/ex-en/support/initiatives/archive/member-section-release-december2022',
  '/ex-en/support/initiatives/archive/member-section-release-2-9',
  '/ex-en/support/initiatives/archive/member-section-release-2-8',
  '/ex-en/support/initiatives/archive/member-section-release-2-7',
  '/ex-en/support/initiatives/archive/member-section-release-2-3',
  '/ex-en/support/initiatives/archive/member-section-release-2-0',
  '/ex-en/find/tc/products/dax',
  '/ex-en/find/tc/products/stoxx',
  '/ex-en/find/tc/products/msci',
  '/ex-en/find/tc/products/dailyoptions',
  '/ex-en/find/tc/products/ltir',
  '/ex-en/find/tc/products/credit',
  '/ex-en/trade/trading-hours/thx',
  '/ex-en/markets/int/mon/euribor-derivatives/euribor',
  // order 183: the German twins www names for our English pages that we did not have
  '/ex-de/maerkte/idx/msc/esg',
  '/ex-de/maerkte/idx/msc/country',
  '/ex-de/maerkte/idx/msc/factor',
  '/ex-de/maerkte/idx/msc/regional',
  '/ex-de/maerkte/idx/msc/sektor',
  // order 188: the editorial pages of the order 187 coverage (www's own spelling; not the EU Bond
  // whitepaper, a gated download form)
  '/ex-en/technology/isv-service-provider',
  '/ex-en/technology/t7',
  '/ex-en/technology/t7-cloud-simulation',
  '/ex-en/technology/co-location-services',
  '/ex-en/markets/idx/msci/focus-day-msci-2024-sessions',
  '/ex-en/markets/idx/daily-opt/Webcast-replay-Navigating-the-volatility-landscape-strategies-across-asset-classes-Daily-Options-and-VSTOXX-recorded-sessions',
  '/ex-en/markets/vol/vstoxx/Focus-Day',
  '/ex-en/markets/eurex-repo/whitepaper',
  '/ex-en/find/news-center/webcast-replays/focus-day-on-buy-side/focus-day-on-buy-side-access-sessions',
  '/ex-en/find/tc',
  '/ex-en/find/tc/about-us',
  '/ex-en/find/tc/trading-hours-statistics',
  '/ex-en/find/tc/exchange-membership',
  '/ex-en/find/tc/exchange-membership/clearing-license',
  '/ex-en/find/tc/exchange-membership/clearing-license/becoming-a-client',
  '/ex-en/find/tc/exchange-membership/trader-admission',
  '/ex-en/find/tc/exchange-membership/admission-requirements',
  '/ex-en/find/tc/transaction-fees',
  '/ex-de/maerkte/Eurex-Repo/Select-Invest',
  '/ex-de/hilfe',
  // order 191: the Korean section, initiative archive and Derivatives Forum pages of the coverage
  '/ex-en/find/kr/trading-hours-statistics',
  '/ex-en/find/kr/about-us',
  '/ex-en/find/kr/products/stoxx',
  '/ex-en/find/kr/products/dax',
  '/ex-en/find/kr/products/msci',
  '/ex-en/find/kr/products/dailyoptions',
  '/ex-en/find/kr/products/ltir',
  '/ex-en/find/kr/products/trf',
  '/ex-en/find/kr/products',
  '/ex-en/find/kr/exchange-membership/clearing-license',
  '/ex-en/find/kr/exchange-membership/clearing-license/eurex-derivatives-clearing-license',
  '/ex-en/find/kr/exchange-membership/trader-admission',
  '/ex-en/find/kr/exchange-membership/admission-requirements',
  '/ex-en/find/kr/exchange-membership/clearing-license/becoming-a-client',
  '/ex-en/find/kr/exchange-membership',
  '/ex-en/find/kr/transaction-fees',
  '/ex-en/find/kr',
  '/ex-en/support/initiatives/archive/t7fx-platform',
  '/ex-en/support/initiatives/archive/sftp-upload-change-of-ip-addresses',
  '/ex-en/support/initiatives/archive/t7release60',
  '/ex-en/support/initiatives/archive/t7release61',
  '/ex-en/support/initiatives/archive/t7release81',
  '/ex-en/support/initiatives/archive/release81',
  '/ex-en/find/forum/report-dff-2020',
  '/ex-en/find/forum/frankfurt2020',
  '/ex-en/find/forum/frankfurt2021/recording',
  '/ex-en/find/forum/frankfurt2021',
  '/ex-en/find/forum/report-dff-2021-public',
  '/ex-en/find/forum/frankfurt-2022/sessions',
  '/ex-en/find/forum/amsterdam-2022/sessions',
  // order 193: the rest of the Derivatives Forum (event, report and recording pages, 2022 to 2026)
  '/ex-en/find/forum/amsterdam-2022',
  '/ex-en/find/forum/frankfurt-2023/report-dff-2023',
  '/ex-en/find/forum/frankfurt-2023',
  '/ex-en/find/forum/frankfurt-2023/sessions-dff2023',
  '/ex-en/find/forum/frankfurt-2024',
  '/ex-en/find/forum/frankfurt-2024/sessions-dff2024',
  '/ex-en/find/forum/amsterdam-2024',
  '/ex-en/find/forum/amsterdam-2024/sessions',
  '/ex-en/find/forum/frankfurt-2025',
  '/ex-en/find/forum/amsterdam-2025',
  '/ex-en/find/forum/madrid-25',
  '/ex-en/find/forum/frankfurt-2026',
  '/ex-en/find/forum/frankfurt-2026/sessions-dff2026',
  // order 195: the last editorial candidates of the coverage that are pages
  '/ex-en/help',
  '/ex-en/support/f7/f7-roadshow',
  '/ex-en/find/about-us/sustainability/fd-session-sustainability',
  '/ex-en/find/forum/amsterdam-2023',
  '/ex-en/find/forum/amsterdam-2023/sessions',
];

/** source pages imported under another path: the source's site search is /ex-en/find/search */
export const PATH_ALIASES = {
  '/ex-en/search/2432!search': '/ex-en/find/search',
  // the German search form's action (order 137): our German search page
  '/ex-de/suche/2404!search': '/ex-de/suche',
  // order 160: "14.0" would end in an extension on Edge Delivery
  '/ex-en/support/initiatives/T7-Release-14.0': '/ex-en/support/initiatives/t7-release-14-0',
  // order 169: the same for "1.1", and the capitals of "MiFIR"
  '/ex-en/support/initiatives/archive/Regulatory-Reporting-Solution-RRS-1.1-for-non-MiFIR-firms': '/ex-en/support/initiatives/archive/regulatory-reporting-solution-rrs-1-1-for-non-mifir-firms',
  // order 172: "13.1" as for 14.0; the TSL page without www's trailing hyphen; Connection fees is
  // www's second address of Connecting to the exchange (the same page, word for word)
  '/ex-en/support/initiatives/archive/T7-Release-13.1': '/ex-en/support/initiatives/archive/t7-release-13-1',
  '/ex-en/support/initiatives/archive/transaction-size-limits-tsl-enhancements-': '/ex-en/support/initiatives/archive/transaction-size-limits-tsl-enhancements',
  '/ex-en/technology/connection-fees': '/ex-en/technology/connecting-to-the-exchange',
  // order 174: www's second address of the simulation calendar (order 169), word for word the same
  '/ex-en/support/initiatives/simulation-calendar': '/ex-en/technology/simulation-calendar',
};

/** www.eurex.com pages that moved: the old address answers 404 */
const MOVED = {
  '/ex-en/rules-regs/eurex-rules-regulations/03.-Contract-Specifications-53644':
    '/ex-en/rules-regs/eurex-rules-regulations/03.-Contract-Specifications-4347288',
};

/**
 * Heading levels as an outline: a heading is at most one level below its parent (the nearest
 * earlier heading with a lower original level); headings of the same original level under the
 * same parent stay siblings. The first level is kept as it is. A heading marked in `skip` keeps
 * its level and is nobody's parent (the link list beside tabs, rendered after the tab panels).
 */
export function outlineLevels(levels, skip = []) {
  const stack = [];
  let h1 = false;
  return levels.map((level0, i) => {
    if (skip[i]) return level0;
    // one h1 per page: a later h1 (a video teaser title on Eurex PLP) counts as an h2
    const orig = level0 === 1 && h1 ? 2 : level0;
    if (level0 === 1) h1 = true;
    while (stack.length && stack[stack.length - 1].orig >= orig) stack.pop();
    const parent = stack[stack.length - 1];
    const level = parent ? Math.min(orig, parent.level + 1) : orig;
    stack.push({ orig, level });
    return level;
  });
}

/**
 * a www link without an address ("http:", "https://", "") whose text is a mail address mails
 * it (order 172: client.services@eurex.com on the EURO STOXX 50 TRF transition page); any other
 * link stays as it is
 */
export function repairHref(href, text) {
  const mail = String(text || '').trim();
  if (/^(https?:)?\/{0,2}$/i.test(String(href || '').trim()) && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail)) return `mailto:${mail}`;
  return href;
}

/**
 * the Content Language metadata value of a page whose text is not in its folder's language
 * (/ex-en, /ex-de): the Taiwanese pages (/tc/) are Traditional Chinese for Taiwan, zh-TW, the Korean
 * ones (/kr/, order 191) ko-KR, whatever
 * www declares (zh-CN, zh or en; order 174); else www's html lang when it is not the folder's.
 * Empty when www says the folder language.
 */
export function contentLanguage(wwwLang, path) {
  const folder = (/^\/ex-(en|de)(\/|$)/i.exec(path || '') || [])[1];
  if (!folder) return '';
  if (/\/tc(\/|$)/.test(path)) return 'zh-TW';
  // the Korean section (/kr/, order 191) is Korean for Korea, as the Taiwanese one is Chinese
  if (/\/kr(\/|$)/.test(path)) return 'ko-KR';
  const tag = String(wwwLang || '').trim();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag)) return '';
  return tag.split('-')[0].toLowerCase() === folder.toLowerCase() ? '' : tag;
}

/**
 * the German twins of English pages that a German page of ours links where www's German page links
 * the English one (order 187: www's German MSCI hub links the English MSCI lists; their German
 * twins are ours since order 183). Not the whole language map: the German nav's language switch and
 * other German pages link English pages on purpose
 */
const GERMAN_TWINS = {
  '/ex-en/markets/idx/msci/esg': '/ex-de/maerkte/idx/msc/esg',
  '/ex-en/markets/idx/msci/country': '/ex-de/maerkte/idx/msc/country',
  '/ex-en/markets/idx/msci/factor': '/ex-de/maerkte/idx/msc/factor',
  '/ex-en/markets/idx/msci/regional': '/ex-de/maerkte/idx/msc/regional',
  '/ex-en/markets/idx/msci/sector': '/ex-de/maerkte/idx/msc/sektor',
};

/**
 * a link of ours (after rewriteHref) on a page of the given language: on a German page a link to an
 * English page with a German twin in GERMAN_TWINS leads to the twin, anchor and query kept; every
 * other link as it is. Tests: test/eurex-twin-href.test.mjs
 */
export function twinHref(href, lang = 'en') {
  if (typeof href !== 'string' || !/^de\b/i.test(String(lang || ''))) return href;
  const m = /^([^#?]*)(.*)$/.exec(href);
  const twin = GERMAN_TWINS[m[1].replace(/\/$/, '')];
  return twin ? `${twin}${m[2]}` : href;
}

/**
 * the language of a page's picture words (order 188): its content language where it is not the
 * folder's (the Taiwanese pages, zh-TW), else the folder's (importLang); both picture passes, the
 * cleanup's and the import script's, take it. Tests: test/eurex-alt-lang.test.mjs
 */
export function altLanguage(htmlLang, url) {
  let path = '';
  try { path = new URL(String(url || '')).pathname.toLowerCase(); } catch (e) { return 'en'; }
  return contentLanguage(htmlLang, path) || importLang(url);
}

/**
 * the Eurex pages www.eurex.com removed (order 201: it answers 404 for them), in our form, each with
 * its parent: dbg-eurex's /redirects sends them there, and they are no longer imported. A link to
 * one goes to the parent (rewriteHref), the German pair and nav tools skip them, so no later run
 * brings them back. Tests: test/eurex-removed-on-www.test.mjs
 */
export const REMOVED_ON_WWW = {
  '/ex-en/support/initiatives/archive/next-generation-etd-contracts': '/ex-en/support/initiatives/archive',
  '/ex-en/support/initiatives/archive/transaction-size-limits-tsl-enhancements': '/ex-en/support/initiatives/archive',
  '/ex-en/support/initiatives/archive/mandatory-interface-encryption': '/ex-en/support/initiatives/archive',
  '/ex-en/support/initiatives/archive/regulatory-reporting-solution-rrs-1-1-for-non-mifir-firms': '/ex-en/support/initiatives/archive',
  '/ex-en/support/initiatives/t7-release-14-0': '/ex-en/support/initiatives',
  '/ex-en/markets/idx/micro-product-suite/educational-video-series-by-tariq-dennison': '/ex-en/markets/idx/micro-product-suite',
  '/ex-de/ressourcen/media': '/ex-de/ressourcen',
};

/** the parent of a removed page (a path or a www address, our spelling or www's), else '' */
export function removedOnWww(value) {
  let path;
  try { path = new URL(String(value || ''), SOURCE).pathname; } catch (e) { return ''; }
  if (!value) return '';
  path = path.replace(/\/$/, '') || '/';
  const ours = (PATH_ALIASES[path] || path).toLowerCase();
  return REMOVED_ON_WWW[ours] || '';
}

export function rewriteHref(href) {
  if (!href || /^(mailto:|tel:|#|javascript:)/i.test(href)) return href;
  let u;
  try { u = new URL(href, SOURCE); } catch (e) { return href; }
  if (u.host !== 'www.eurex.com' && u.host !== 'eurex.com') return href;
  if (MOVED[u.pathname]) u.pathname = MOVED[u.pathname];
  const path = u.pathname.replace(/\/$/, '') || '/';
  // a page www removed (order 201): its parent, as our /redirects row
  const gone = removedOnWww(path);
  if (gone) return `${gone}${u.hash}`;
  if (PATH_ALIASES[path] && !u.search) return `${PATH_ALIASES[path]}${u.hash}`;
  const hit = IMPORTED.find((p) => p.toLowerCase() === path.toLowerCase());
  if (hit && !u.search) return `${hit.toLowerCase()}${u.hash}`;
  return `${SOURCE}${u.pathname}${u.search}${u.hash}`;
}

/**
 * A www.eurex.com image URL with a filename the Edge Delivery media pipeline accepts: the blob
 * path (/resource/blob/<id>/<hash>/data/) identifies the image, the filename after it is free,
 * so spaces, colons and brackets become hyphens. Other hosts are returned unchanged.
 */
export function safeImageUrl(src) {
  let u;
  try { u = new URL(src, SOURCE); } catch (e) { return src; }
  if (u.host !== 'www.eurex.com' || !/^\/resource\/blob\//.test(u.pathname)) return src;
  const parts = u.pathname.split('/');
  const file = decodeURIComponent(parts.pop());
  const dot = file.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [file.slice(0, dot), file.slice(dot)] : [file, ''];
  const clean = stem.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'image';
  return `${u.origin}${[...parts, `${clean}${ext.toLowerCase()}`].join('/')}`;
}

/**
 * Source images the Edge Delivery preview could not ingest (interlaced PNGs; a 5 MB PNG and a 2.3 MB
 * EXIF JPEG): re-encoded copies were uploaded once to DA (dbg-eurex /ex-en/media/), keyed by the
 * source blob id.
 */
const DA_MEDIA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const IMAGE_OVERRIDES = {
  2264514: `${DA_MEDIA}/eurex-asset-classes.png`,
  2264234: `${DA_MEDIA}/eurex-corporate-overview.png`,
  2264338: `${DA_MEDIA}/eurex-newsletter-bridge.jpg`,
  5097742: `${DA_MEDIA}/eurex-eu-bonds-cliffs.jpg`,
  // fetched only now and then by the preview (three retries needed in orders 1, 13 and 25)
  5042242: `${DA_MEDIA}/eurex-region-in-focus-americas.png`,
  // 5.9 MB interlaced PNG (Exchange membership stage): above the preview's image limit
  2263016: `${DA_MEDIA}/eurex-exchange-membership.jpg`,
  // order 48: a 3.5 MB EXIF JPEG (Asia Markets Hub) and two 4 MB interlaced PNG video thumbnails
  // (TRF), re-encoded as JPEG
  5615244: `${DA_MEDIA}/eurex-japanese-ssf-ssdf.jpg`,
  2849812: `${DA_MEDIA}/eurex-trf-why-thumbnail.jpg`,
  2849814: `${DA_MEDIA}/eurex-trf-usage-thumbnail.jpg`,
  // order 51: every other image of the batch-4 documents. The preview fetches www.eurex.com images
  // again on every preview and www.eurex.com refuses some of those fetches (Beyond the Trade on
  // /ex-en: about:error after three previews, the same bytes were accepted before), so they come
  // from DA media copies: baseline JPEG q85 (PNG for the logo and diagrams), at most 1920 px
  1950916: `${DA_MEDIA}/eurex-20200422-trf-part1-thumbnail.jpg`,
  2244558: `${DA_MEDIA}/eurex-repo-connecting-bridge.jpg`,
  2244570: `${DA_MEDIA}/eurex-trf-flower.jpg`,
  2244572: `${DA_MEDIA}/eurex-fx-glow-worms.jpg`,
  2247108: `${DA_MEDIA}/eurex-dbg-logo.png`,
  2260722: `${DA_MEDIA}/eurex-w203-dax-price-movement.png`,
  2262818: `${DA_MEDIA}/eurex-w49-thx-trading-phases.png`,
  2263022: `${DA_MEDIA}/eurex-interest-rates-polar-light.jpg`,
  2264372: `${DA_MEDIA}/eurex-dax-circle.jpg`,
  2284176: `${DA_MEDIA}/eurex-thumbnail-trf-part-2-video.jpg`,
  2284202: `${DA_MEDIA}/eurex-thumbnail-trf-part-3-video.jpg`,
  2337220: `${DA_MEDIA}/eurex-msci-purple-rain.jpg`,
  2370850: `${DA_MEDIA}/eurex-w24-2-fx-options-2.jpg`,
  2551592: `${DA_MEDIA}/eurex-general-useage-street-in-forest.jpg`,
  2554878: `${DA_MEDIA}/eurex-ftse-cactus.jpg`,
  2754382: `${DA_MEDIA}/eurex-honeycomb-focus-day.jpg`,
  2831896: `${DA_MEDIA}/eurex-stir-green-corals.jpg`,
  2877278: `${DA_MEDIA}/eurex-20211213-trf-evolution-thumbnail.jpg`,
  3843252: `${DA_MEDIA}/eurex-partnership-blow-ball-cropped.jpg`,
  3941886: `${DA_MEDIA}/eurex-esg-index-derivatives-bubbles.jpg`,
  4674014: `${DA_MEDIA}/eurex-qis-index-futures-sunset.jpg`,
  4745788: `${DA_MEDIA}/eurex-beyond-the-trade-estx50-options.jpg`,
  5617646: `${DA_MEDIA}/eurex-water-visual-darker.jpg`,
  5660228: `${DA_MEDIA}/eurex-global-markets-asian-perspective.jpg`,
  5745374: `${DA_MEDIA}/eurex-waterfall-otc-clear-teaser.jpg`,
  5746252: `${DA_MEDIA}/eurex-daily-options-beach-basic.jpg`,
  // order 55: the images of batch 5, DA media copies from the start (same encoding)
  2244586: `${DA_MEDIA}/eurex-volatility-suite-skydivers.jpg`,
  2263356: `${DA_MEDIA}/eurex-w277-otc-vol-en.png`,
  2264378: `${DA_MEDIA}/eurex-etf-options-swimmers.jpg`,
  2264734: `${DA_MEDIA}/eurex-jonas-ullmann.jpg`,
  2264752: `${DA_MEDIA}/eurex-matthias-graulich.jpg`,
  2264758: `${DA_MEDIA}/eurex-thomas-book.jpg`,
  2606696: `${DA_MEDIA}/eurex-dividends-eyeem.jpg`,
  2651792: `${DA_MEDIA}/eurex-frozen-lake-cropped.jpg`,
  2798666: `${DA_MEDIA}/eurex-jeff-tessler-quer-250x350px.jpg`,
  3148656: `${DA_MEDIA}/eurex-tumbnail2.jpg`,
  3317648: `${DA_MEDIA}/eurex-melanie-dannheimer.jpg`,
  3723364: `${DA_MEDIA}/eurex-equity-puzzle.jpg`,
  3814398: `${DA_MEDIA}/eurex-klaus-loeber.jpg`,
  3919656: `${DA_MEDIA}/eurex-03a-animated-video-part-one-thumbnail.jpg`,
  3919660: `${DA_MEDIA}/eurex-03b-animated-video-part-two-thumbnail.jpg`,
  3960846: `${DA_MEDIA}/eurex-w50-market-models.png`,
  4018766: `${DA_MEDIA}/eurex-white-blocks-2832x1593.jpg`,
  4062468: `${DA_MEDIA}/eurex-cryptocurrency-spiderweb-with-drops.jpg`,
  4330784: `${DA_MEDIA}/eurex-quinten-koekenbier.jpg`,
  4361562: `${DA_MEDIA}/eurex-robbert-booij-new-pic.jpg`,
  4462632: `${DA_MEDIA}/eurex-volatility-suite-skydivers-product-visual-cropped.jpg`,
  4717854: `${DA_MEDIA}/eurex-jens-schulte-76x106.jpg`,
  4762980: `${DA_MEDIA}/eurex-technology-night-lights.jpg`,
  4763496: `${DA_MEDIA}/eurex-etf-options-swimmers-product-visual-cropped.jpg`,
  4788574: `${DA_MEDIA}/eurex-sponsored-access-workflow.png`,
  4983930: `${DA_MEDIA}/eurex-michael-krautzberger.jpg`,
  4983942: `${DA_MEDIA}/eurex-vincent-mortier.jpg`,
  4983946: `${DA_MEDIA}/eurex-fritzi-k-hler-geib.jpg`,
  5050040: `${DA_MEDIA}/eurex-skyscraper-derivatives-insights-us-us-markets-hub.jpg`,
  5311672: `${DA_MEDIA}/eurex-eurex-podcast.jpg`,
  5398952: `${DA_MEDIA}/eurex-derivatives-forum-2027.jpg`,
  // order 61: the About us stage (the preview's fetch from www failed on 1 Dec)
  2264358: `${DA_MEDIA}/eurex-about-us-agave.jpg`,
  // order 61: the images of batch 6
  1517610: `${DA_MEDIA}/eurex-screen-20190327-exchange-for-swaps.jpg`,
  1540950: `${DA_MEDIA}/eurex-screen-20190507-otc-clearing-cat3.jpg`,
  1592480: `${DA_MEDIA}/eurex-socgen.jpg`,
  1592494: `${DA_MEDIA}/eurex-socgen-2.jpg`,
  1597896: `${DA_MEDIA}/eurex-requester.jpg`,
  1597900: `${DA_MEDIA}/eurex-responder.jpg`,
  1600848: `${DA_MEDIA}/eurex-20190808-pic-mini-dax-video-2.jpg`,
  1600974: `${DA_MEDIA}/eurex-20190808-pic-mini-dax-video-1.jpg`,
  1600984: `${DA_MEDIA}/eurex-20190808-pic-mini-dax-video-3.jpg`,
  1600986: `${DA_MEDIA}/eurex-20190808-pic-mini-dax-video-4.jpg`,
  1600988: `${DA_MEDIA}/eurex-20190808-pic-mini-dax-video-5.jpg`,
  1655102: `${DA_MEDIA}/eurex-20191025-phil-benefits-picture.jpg`,
  1655180: `${DA_MEDIA}/eurex-20191025-phil-keyfeatures-picture.jpg`,
  1662924: `${DA_MEDIA}/eurex-20191104-advatages-of-isa-picture.jpg`,
  1663010: `${DA_MEDIA}/eurex-20191104-benefits-for-swiss-life-asset-picture.jpg`,
  1663042: `${DA_MEDIA}/eurex-20191101-most-important-steps-setting-up-isa-picture.jpg`,
  1668510: `${DA_MEDIA}/eurex-20191108-higher-capital-efficiencies-with-innovative-clearing-solution.jpg`,
  1668536: `${DA_MEDIA}/eurex-20191108-advantages-of-isa-direct-for-clearing-agents-picture.jpg`,
  1668568: `${DA_MEDIA}/eurex-20191108-benefits-isa-direct-buy-side-clients-picture.jpg`,
  1730800: `${DA_MEDIA}/eurex-20200110-picture-eurex-improve-full-execution-at-best-available-price.jpg`,
  1739404: `${DA_MEDIA}/eurex-picture-picture-eurex-improve-how-it-works.jpg`,
  1849386: `${DA_MEDIA}/eurex-2020-df-ffm-picture.jpg`,
  1959172: `${DA_MEDIA}/eurex-20200429-trf-version2-thumbnail.jpg`,
  1959186: `${DA_MEDIA}/eurex-20200506-trf-version3-thumbnail.jpg`,
  2024996: `${DA_MEDIA}/eurex-20200526-plp-thumbnail.jpg`,
  2244568: `${DA_MEDIA}/eurex-enlight-diver.jpg`,
  2244612: `${DA_MEDIA}/eurex-repo-gc-pooling-market-concept.jpg`,
  2263028: `${DA_MEDIA}/eurex-tech-1-stars-visual.jpg`,
  2264232: `${DA_MEDIA}/eurex-w167-roadmap-eurex-exchange69.png`,
  2264504: `${DA_MEDIA}/eurex-esg-focus-contracts-windmill-product-visual.jpg`,
  2264680: `${DA_MEDIA}/eurex-w199-zero-hassle-300x250.png`,
  2293658: `${DA_MEDIA}/eurex-direct-access-surfer-product-visual.jpg`,
  2365312: `${DA_MEDIA}/eurex-20201208-etrf-part1-video-thumbnail.jpg`,
  2426218: `${DA_MEDIA}/eurex-20210129-etrf-btrf-part2-thumbnail.jpg`,
  2629594: `${DA_MEDIA}/eurex-20210429-t7-fx-video-thumbnail.jpg`,
  2651696: `${DA_MEDIA}/eurex-micro-video-teaser-picture.jpg`,
  2699236: `${DA_MEDIA}/eurex-esg-fi-water-drop-product-visual.jpg`,
  2706048: `${DA_MEDIA}/eurex-shooting-stars.jpg`,
  2713628: `${DA_MEDIA}/eurex-20210712-plp-graphic.png`,
  2757342: `${DA_MEDIA}/eurex-20210826-plp-with-jonas-ullmann-thumbnail.jpg`,
  2771520: `${DA_MEDIA}/eurex-20210908-fx-futures-scandinavia-thumbnail.jpg`,
  2775520: `${DA_MEDIA}/eurex-20210913-bitcoin-launch-rr-thumbnail.jpg`,
  2794638: `${DA_MEDIA}/eurex-20210929-bitcoin-keybenefits-ss-thumbnail.jpg`,
  2824844: `${DA_MEDIA}/eurex-w14-1-terms-gcp-market.png`,
  2844538: `${DA_MEDIA}/eurex-20211122-enlight-thumbnail.jpg`,
  2950914: `${DA_MEDIA}/eurex-how-to-hedge-with-eurex-micro-futures.jpg`,
  2951514: `${DA_MEDIA}/eurex-w37-risk-overview-1.png`,
  2951516: `${DA_MEDIA}/eurex-w37-risk-overview-2.png`,
  2951518: `${DA_MEDIA}/eurex-w37-risk-overview-3.png`,
  2951520: `${DA_MEDIA}/eurex-w37-risk-overview-4.png`,
  2951522: `${DA_MEDIA}/eurex-w37-risk-overview-5.png`,
  2951524: `${DA_MEDIA}/eurex-w37-risk-overview-6.png`,
  2951526: `${DA_MEDIA}/eurex-w37-risk-overview-7.png`,
  3177174: `${DA_MEDIA}/eurex-esg-solar-lines-visual.jpg`,
  3177248: `${DA_MEDIA}/eurex-esg-bamboo-forest.jpg`,
  3177250: `${DA_MEDIA}/eurex-green-field-lines.jpg`,
  3177252: `${DA_MEDIA}/eurex-general-usage-two-colored-forest-visual.jpg`,
  3177254: `${DA_MEDIA}/eurex-rocky-atoll.jpg`,
  3188808: `${DA_MEDIA}/eurex-thumbnail-membersection2-0-myprofile-requestpermissions.jpg`,
  3201896: `${DA_MEDIA}/eurex-20220817-fx-emerging-markets-thumbnail.jpg`,
  3299710: `${DA_MEDIA}/eurex-20221025-thumbnail-jonas-ullmann.jpg`,
  3322758: `${DA_MEDIA}/eurex-repo-connecting-bridge-cropped.jpg`,
  3358838: `${DA_MEDIA}/eurex-pool-large-scale-gc-pooling.jpg`,
  3406650: `${DA_MEDIA}/eurex-20230404-pensionfundmatthiasgrau-pic.jpg`,
  3432700: `${DA_MEDIA}/eurex-20230220-microdaxwebcast-sig-thumbnail.jpg`,
  3452304: `${DA_MEDIA}/eurex-glacier-geeze.jpg`,
  3516464: `${DA_MEDIA}/eurex-20230427-dff2023wrapup-pic.jpg`,
  3573718: `${DA_MEDIA}/eurex-20230606-fxefp-tutorial-tbn.jpg`,
  3574958: `${DA_MEDIA}/eurex-20230607-fxefp-bestoftwoworlds-tn.jpg`,
  3637274: `${DA_MEDIA}/eurex-dailyoptions-thumbnail.jpg`,
  4018864: `${DA_MEDIA}/eurex-20240702-vstoxx-asset-tv-thumbnail.jpg`,
  4268640: `${DA_MEDIA}/eurex-20250220-estr-anniversary-thumbnail.jpg`,
  4328268: `${DA_MEDIA}/eurex-02a-stoxx-europe-600-video-thumbnail.jpg`,
  4333866: `${DA_MEDIA}/eurex-20250318-emir-client-video-3-reasons-to-activate-thumbnail.jpg`,
  4587846: `${DA_MEDIA}/eurex-20250724-stoxx-europe-600-anniversary-thumbnail.jpg`,
  4613856: `${DA_MEDIA}/eurex-beyond-the-trade-credit-picture.jpg`,
  4663294: `${DA_MEDIA}/eurex-beyond-the-trade-euro-eu-bond-futures-picture.jpg`,
  4764872: `${DA_MEDIA}/eurex-beyond-the-trade-stoxx-europe-600-thumbnail.jpg`,
  4764884: `${DA_MEDIA}/eurex-mini-dax-anniversary-thumbnail.jpg`,
  4833442: `${DA_MEDIA}/eurex-region-in-focus-asia-thumbnail.jpg`,
  5016822: `${DA_MEDIA}/eurex-derivatives-insights-asia.jpg`,
  5105182: `${DA_MEDIA}/eurex-bettina.jpg`,
  5105186: `${DA_MEDIA}/eurex-amine.jpg`,
  5105192: `${DA_MEDIA}/eurex-siddharth.jpg`,
  5105196: `${DA_MEDIA}/eurex-rehmat.jpg`,
  5105202: `${DA_MEDIA}/eurex-dennis.jpg`,
  5105206: `${DA_MEDIA}/eurex-marcus.jpg`,
  5105274: `${DA_MEDIA}/eurex-insights.png`,
  5105426: `${DA_MEDIA}/eurex-see-all-speakers-link.jpg`,
  5441250: `${DA_MEDIA}/eurex-enlight-video.jpg`,
  // order 66: the last two images of older documents still loaded from www (Equity, Trading hours)
  3777722: `${DA_MEDIA}/eurex-equity-options-raindrop.jpg`,
  4244984: `${DA_MEDIA}/eurex-w49-trading-phases-and-hours.png`,
  // order 66: the images of batch 7
  2259928: `${DA_MEDIA}/eurex-w194-hqlax-market.png`,
  2262988: `${DA_MEDIA}/eurex-general-usage-water-visual.jpg`,
  2263128: `${DA_MEDIA}/eurex-repo-market-concept.jpg`,
  2448502: `${DA_MEDIA}/eurex-eurex-improvegui-thumbnail.png`,
  2824928: `${DA_MEDIA}/eurex-w14-2-terms-repo-market.png`,
  5016572: `${DA_MEDIA}/eurex-derivatives-forum-paris.jpg`,
  5285452: `${DA_MEDIA}/eurex-event-insights.jpg`,
  5285458: `${DA_MEDIA}/eurex-robert.jpg`,
  5285460: `${DA_MEDIA}/eurex-dan.jpg`,
  5285462: `${DA_MEDIA}/eurex-umesh.jpg`,
  5285464: `${DA_MEDIA}/eurex-richard.jpg`,
  5285466: `${DA_MEDIA}/eurex-khan.jpg`,
  5285468: `${DA_MEDIA}/eurex-event-image-1-5285468.jpg`,
  5285470: `${DA_MEDIA}/eurex-event-image-2-5285470.jpg`,
  5285472: `${DA_MEDIA}/eurex-event-image-3-5285472.jpg`,
  5334130: `${DA_MEDIA}/eurex-02c-flex-tab-trading-process-visual.png`,
  5582466: `${DA_MEDIA}/eurex-01-2-forum-paris-2026-logo-sponsors-v6.png`,
  5582822: `${DA_MEDIA}/eurex-02-statistics.png`,
  5585166: `${DA_MEDIA}/eurex-lacourarie-patrice.jpg`,
  5585180: `${DA_MEDIA}/eurex-remi-genlot.jpg`,
  5585206: `${DA_MEDIA}/eurex-photo1-5585206.jpg`,
  5585210: `${DA_MEDIA}/eurex-photo-3-5585210.jpg`,
  5594854: `${DA_MEDIA}/eurex-antoine-canard-500x500.jpg`,
  5594862: `${DA_MEDIA}/eurex-badran-charlie-500x500.jpg`,
  5594864: `${DA_MEDIA}/eurex-laurent-clavel-500x500.jpg`,
  5594870: `${DA_MEDIA}/eurex-mahmoud-elarbi-500x500.jpg`,
  5594888: `${DA_MEDIA}/eurex-photo-4-5594888.jpg`,
  5741060: `${DA_MEDIA}/eurex-improve-suspension-bridge.jpg`,
  // order 71: the images of batch 8
  2290046: `${DA_MEDIA}/eurex-thumbnail-variance-futures.jpg`,
  2291264: `${DA_MEDIA}/eurex-03c-basket-trades-etrfs.jpg`,
  2432838: `${DA_MEDIA}/eurex-cre-table.jpg`,
  2445228: `${DA_MEDIA}/eurex-connectivity-faq7.png`,
  3076478: `${DA_MEDIA}/eurex-t7-trading-system-interfaces.png`,
  3714106: `${DA_MEDIA}/eurex-01a-1-volatility-interruption-functional-description-visual.png`,
  4023560: `${DA_MEDIA}/eurex-01a-3-static-volatility-interruption.png`,
  4023562: `${DA_MEDIA}/eurex-01a-2-transaction-size-limits.jpg`,
  4299294: `${DA_MEDIA}/eurex-equity-options-raindrop-1920x800.jpg`,
  4352524: `${DA_MEDIA}/eurex-w197-etrf-btrf.png`,
  4701314: `${DA_MEDIA}/eurex-t7-web-gui-timeline.png`,
  5012142: `${DA_MEDIA}/eurex-credit-index-futures-crystal.jpg`,
  5058226: `${DA_MEDIA}/eurex-credit-index-futures-crystal-cropped.jpg`,
  5761268: `${DA_MEDIA}/eurex-timeline-eurex.png`,
  // order 71: the vendor logos of batch 9 (F7 vendors; 2014_ISV_EliData.jpg is a BMP at the source)
  5514: `${DA_MEDIA}/eurex-2015-isv-ats.jpg`,
  118734: `${DA_MEDIA}/eurex-2014-isv-elidata.jpg`,
  119270: `${DA_MEDIA}/eurex-2015-isv-list.jpg`,
  125690: `${DA_MEDIA}/eurex-2014-isv-oraise.png`,
  128260: `${DA_MEDIA}/eurex-valantic-logo.jpg`,
  128382: `${DA_MEDIA}/eurex-2014-isv-comyno.png`,
  133130: `${DA_MEDIA}/eurex-2014-isv-ion.png`,
  133348: `${DA_MEDIA}/eurex-2014-isv-murex.png`,
  1468924: `${DA_MEDIA}/eurex-2018-isv-simcorp.jpg`,
  3638366: `${DA_MEDIA}/eurex-2023-isv-onixs.jpg`,
  3675128: `${DA_MEDIA}/eurex-2023-br.jpg`,
  // order 137: every image of the German Eurex pages (/ex-de) without a copy yet; baseline JPEG
  // q85 or non-interlaced PNG, at most 1920 px wide (the sign-up graphic is 4000 px at the source)
  19022: `${DA_MEDIA}/eurex-asset-classes-main-picture-de.png`,
  44472: `${DA_MEDIA}/eurex-screen-20151002-c7-user-entitlement-maintenance.png`,
  56468: `${DA_MEDIA}/eurex-screen-20150731-c7-clearing-fixml-interface.jpg`,
  73344: `${DA_MEDIA}/eurex-screen-20151028-derivatives-clearing-gui-position-exercise.jpg`,
  73384: `${DA_MEDIA}/eurex-screen-20151028-derivatives-clearing-gui-transaction-management.jpg`,
  121300: `${DA_MEDIA}/eurex-346px-desk2-bl-dbg-0813-mside.jpg`,
  131584: `${DA_MEDIA}/eurex-jeffrey-tessler-76x106.jpg`,
  134682: `${DA_MEDIA}/eurex-exchange22-1-deliverable-bonds-conversion-factors-de-712px.png`,
  134684: `${DA_MEDIA}/eurex-exchange22-2-deliverable-bonds-conversion-factors-de-712px.png`,
  134690: `${DA_MEDIA}/eurex-exchange22-3-deliverable-bonds-conversion-factors-de-712px.png`,
  2244562: `${DA_MEDIA}/eurex-esg-hand.jpg`,
  2244584: `${DA_MEDIA}/eurex-derivatives-forum-rock-in-clouds.jpg`,
  2244600: `${DA_MEDIA}/eurex-global-communication-usasge-white-bridge-visual.jpg`,
  2259926: `${DA_MEDIA}/eurex-w177-trading-phases-de.png`,
  2260714: `${DA_MEDIA}/eurex-w202-mini-dax-vol-development.png`,
  2262814: `${DA_MEDIA}/eurex-w277-otc-vol-de.png`,
  2262850: `${DA_MEDIA}/eurex-packs-bundles-strategy-euribor.jpg`,
  2262998: `${DA_MEDIA}/eurex-rainbow-eye.jpg`,
  2264564: `${DA_MEDIA}/eurex-w154-margin-simulation-service.png`,
  2269106: `${DA_MEDIA}/eurex-semroch-variance.png`,
  2747268: `${DA_MEDIA}/eurex-msci-brazil.jpg`,
  3227466: `${DA_MEDIA}/eurex-03e-msci-contracts-sgx.jpg`,
  3857988: `${DA_MEDIA}/eurex-subscription-graphic-de-sign-up.png`,
  4859942: `${DA_MEDIA}/eurex-w66-esu-limit-parameters-de.png`,
  // order 156: the video pictures of the light picture cards on Verlängerte Handelszeiten
  1403920: `${DA_MEDIA}/eurex-20181116-eth-video.png`,
  1417102: `${DA_MEDIA}/eurex-20181211-thx-video-london.jpg`,
  // order 160: the images of the 30 new pages (photos as JPEG q85, diagrams as PNG, at most 1920 px)
  2263006: `${DA_MEDIA}/eurex-lake-otc-clear-teaser.jpg`,
  2282832: `${DA_MEDIA}/eurex-saron-futures-thumbnail.jpg`,
  2298616: `${DA_MEDIA}/eurex-w337-moc.png`,
  3021820: `${DA_MEDIA}/eurex-repo-volumes-oct25-oct26.png`,
  3040002: `${DA_MEDIA}/eurex-repo-volume-indices-oct26.png`,
  4742334: `${DA_MEDIA}/eurex-t7-release-14-0-timeline.png`,
  4749562: `${DA_MEDIA}/eurex-trf-focus-day-thumbnail-part-1.jpg`,
  4749570: `${DA_MEDIA}/eurex-trf-focus-day-thumbnail-part-2.jpg`,
  4749576: `${DA_MEDIA}/eurex-trf-focus-day-thumbnail-part-3.jpg`,
  4749582: `${DA_MEDIA}/eurex-trf-focus-day-thumbnail-part-4.jpg`,
  4749588: `${DA_MEDIA}/eurex-trf-focus-day-thumbnail-part-5.jpg`,
  4749594: `${DA_MEDIA}/eurex-trf-focus-day-thumbnail-part-6.jpg`,
  4798298: `${DA_MEDIA}/eurex-t7-release-14-1-timeline.png`,
  5105030: `${DA_MEDIA}/eurex-t7-release-15-0-timeline.png`,
  // order 163: the images of the 30 new pages (photos and video pictures as JPEG q85, diagrams as PNG)
  2262896: `${DA_MEDIA}/eurex-w94-corporate-overview-de.png`,
  2264094: `${DA_MEDIA}/eurex-w199-zero-hassle.png`,
  2719078: `${DA_MEDIA}/eurex-stoxx-bank-futures-white-steel.jpg`,
  3712118: `${DA_MEDIA}/eurex-ftse-wales-banner.jpg`,
  3804386: `${DA_MEDIA}/eurex-micro-video-euro-stoxx-50-part-1.jpg`,
  3818120: `${DA_MEDIA}/eurex-micro-video-euro-stoxx-50-part-2.jpg`,
  3818122: `${DA_MEDIA}/eurex-micro-video-euro-stoxx-50-part-3.jpg`,
  3836602: `${DA_MEDIA}/eurex-micro-video-euro-stoxx-50-part-4.jpg`,
  3857794: `${DA_MEDIA}/eurex-micro-video-euro-stoxx-50-part-5.jpg`,
  3994664: `${DA_MEDIA}/eurex-stoxx-europe-600-financial-district.jpg`,
  4077654: `${DA_MEDIA}/eurex-stoxx-us-ice.jpg`,
  5611070: `${DA_MEDIA}/eurex-fx-portfolio-margining-product-scope.png`,
  5611240: `${DA_MEDIA}/eurex-fx-portfolio-margining-offset-matrix.png`,
  5611250: `${DA_MEDIA}/eurex-fx-portfolio-margining-calculation-example.png`,
  // order 169: the images of the 30 new pages (photos JPEG q85, diagrams PNG, at most 1920 px)
  1580026: `${DA_MEDIA}/eurex-ibor-faq-eonia-recalibration.jpg`,
  2254506: `${DA_MEDIA}/eurex-trading-phases-tc.png`,
  2284114: `${DA_MEDIA}/eurex-ctd-account-set-up.png`,
  2284116: `${DA_MEDIA}/eurex-ctd-basket.png`,
  2553638: `${DA_MEDIA}/eurex-fx-maledives.jpg`,
  2556716: `${DA_MEDIA}/eurex-market-data-order-entry-switches-timeline.jpg`,
  2581544: `${DA_MEDIA}/eurex-next-generation-etd-contracts-timeline.jpg`,
  2779802: `${DA_MEDIA}/eurex-euro-stoxx-50-trf-transition-timeline.png`,
  2781128: `${DA_MEDIA}/eurex-rrs-1-1-timeline.png`,
  3527458: `${DA_MEDIA}/eurex-buy-side-trading-disclosure-timeline.png`,
  3529170: `${DA_MEDIA}/eurex-fee-identification-code-video-cover.jpg`,
  3711998: `${DA_MEDIA}/eurex-repo-connection-bridge-banner.jpg`,
  3813264: `${DA_MEDIA}/eurex-ddq-timeline.png`,
  3961048: `${DA_MEDIA}/eurex-sky-sun-clouds-visual.jpg`,
  3964788: `${DA_MEDIA}/eurex-otc-clear-lake-spotlight.jpg`,
  4010870: `${DA_MEDIA}/eurex-focus-day-thumbnail-part-one.jpg`,
  4010872: `${DA_MEDIA}/eurex-focus-day-thumbnail-part-two.jpg`,
  4079134: `${DA_MEDIA}/eurex-fx-maledives-listed-fx.jpg`,
  4197630: `${DA_MEDIA}/eurex-futurization-focus-day-thumbnail-part-1.jpg`,
  4197636: `${DA_MEDIA}/eurex-futurization-focus-day-thumbnail-part-2.jpg`,
  // order 172: the timelines and video pictures of the 21 initiative archive pages
  2300900: `${DA_MEDIA}/eurex-t7-release-9-0-video-thumbnail.jpg`,
  2556722: `${DA_MEDIA}/eurex-self-match-prevention-timeline.jpg`,
  2624426: `${DA_MEDIA}/eurex-t7-release-10-0-timeline.jpg`,
  2815708: `${DA_MEDIA}/eurex-t7-release-10-1-timeline.png`,
  2929272: `${DA_MEDIA}/eurex-tsl-enhancements-timeline.png`,
  3038374: `${DA_MEDIA}/eurex-t7-release-11-0-timeline.png`,
  3242036: `${DA_MEDIA}/eurex-t7-release-11-0-focus-call-video-cover.jpg`,
  3273556: `${DA_MEDIA}/eurex-t7-release-11-1-timeline.png`,
  3539032: `${DA_MEDIA}/eurex-t7-release-12-0-timeline.png`,
  3664432: `${DA_MEDIA}/eurex-short-code-algo-id-gui-timeline.png`,
  3720278: `${DA_MEDIA}/eurex-t7-release-12-1-timeline.png`,
  3972456: `${DA_MEDIA}/eurex-t7-release-13-0-timeline.png`,
  4157000: `${DA_MEDIA}/eurex-t7-release-13-1-timeline.png`,
  // order 174: Eurex Clearing's stage, the Member Section timelines and video thumbnails (the
  // 4,000 px PNG thumbnails as JPEG q85)
  2418464: `${DA_MEDIA}/eurex-member-section-2-0-timeline.jpg`,
  2590380: `${DA_MEDIA}/eurex-member-section-2-3-timeline.jpg`,
  2711532: `${DA_MEDIA}/eurex-member-section-2-3-new-navigation-thumbnail.jpg`,
  2711540: `${DA_MEDIA}/eurex-member-section-2-3-self-service-certificates-thumbnail.jpg`,
  2711546: `${DA_MEDIA}/eurex-member-section-2-3-provider-thumbnail.jpg`,
  2711550: `${DA_MEDIA}/eurex-member-section-2-3-clearing-gui-certificates-thumbnail.jpg`,
  2711554: `${DA_MEDIA}/eurex-member-section-2-3-request-eti-sessions-thumbnail.jpg`,
  2711558: `${DA_MEDIA}/eurex-member-section-2-3-reset-session-password-thumbnail.jpg`,
  2711564: `${DA_MEDIA}/eurex-member-section-2-3-api-hub-thumbnail.jpg`,
  2865496: `${DA_MEDIA}/eurex-member-section-2-7-timeline.jpg`,
  3019090: `${DA_MEDIA}/eurex-member-section-2-9-timeline.png`,
  3479184: `${DA_MEDIA}/eurex-member-section-two-factor-authentication-timeline.png`,
  // order 188: the pictures of the new editorial pages (photos and slides JPEG q85, text graphics PNG)
  2254936: `${DA_MEDIA}/eurex-tc-msci-derivatives-thumbnail.png`,
  2680882: `${DA_MEDIA}/eurex-tc-micro-futures-video-thumbnail.jpg`,
  3214280: `${DA_MEDIA}/eurex-tc-training-course-1-thumbnail.png`,
  3712000: `${DA_MEDIA}/eurex-vstoxx-skydiver-banner.jpg`,
  3712002: `${DA_MEDIA}/eurex-daily-options-dolphin-banner.jpg`,
  3742208: `${DA_MEDIA}/eurex-focus-day-2023-daily-options-thumbnail.jpg`,
  3742210: `${DA_MEDIA}/eurex-focus-day-2023-vstoxx-thumbnail.jpg`,
  3861766: `${DA_MEDIA}/eurex-tc-thx-video-euro-stoxx-50-index.jpg`,
  3861772: `${DA_MEDIA}/eurex-tc-thx-video-euro-stoxx-50-futures.jpg`,
  3861780: `${DA_MEDIA}/eurex-tc-thx-video-euro-stoxx-50-trading-hours.jpg`,
  3866362: `${DA_MEDIA}/eurex-tc-thx-video-micro-euro-stoxx-50-futures.jpg`,
  3944432: `${DA_MEDIA}/eurex-daily-options-dolphins.jpg`,
  4166870: `${DA_MEDIA}/eurex-focus-day-2024-msci-derivatives-thumbnail.jpg`,
  4166876: `${DA_MEDIA}/eurex-focus-day-2024-msci-trf-thumbnail.jpg`,
  4765234: `${DA_MEDIA}/eurex-focus-day-volatility-2025-thumbnail.jpg`,
  // order 165: the images of the 30 new pages (photos JPEG q85, diagrams PNG, at most 1920 px)
  127250: `${DA_MEDIA}/eurex-factset-logo.jpg`,
  2557474: `${DA_MEDIA}/eurex-t7-release-9-1-timeline.jpg`,
  2610958: `${DA_MEDIA}/eurex-t7-release-9-1-video-thumbnail.jpg`,
  2801734: `${DA_MEDIA}/eurex-prisma-online-margin-calculator.jpg`,
  3833136: `${DA_MEDIA}/eurex-ftse-partnership-blow-ball.jpg`,
  3833142: `${DA_MEDIA}/eurex-ftse-partnership-key-elements.png`,
  3833144: `${DA_MEDIA}/eurex-ftse-partnership-request-information.png`,
  3909794: `${DA_MEDIA}/eurex-ftse-epra-dynamic-cactus.jpg`,
  3978416: `${DA_MEDIA}/eurex-ftse-all-world-leaf.jpg`,
  // order 191: the 83 pictures of the Korean, archive and Derivatives Forum pages, and the Release
  // 6.0 page's roadmap teaser from www.deutsche-boerse.com (122976); photos and session thumbnails
  // JPEG q85, timelines, stream lists, logos, buttons and diagrams PNG, at most 1920 px
  122976: `${DA_MEDIA}/eurex-archive-roadmap-workshop-eurex.jpg`,
  123592: `${DA_MEDIA}/eurex-archive-timeline-t7release6-1.png`,
  132308: `${DA_MEDIA}/eurex-archive-timeline-t7release6.png`,
  1741838: `${DA_MEDIA}/eurex-forum-2020-pic-df-ffm-sponsor.png`,
  1742276: `${DA_MEDIA}/eurex-forum-2020-pic-stream.png`,
  2255772: `${DA_MEDIA}/eurex-kr-w49-trading-phases-ko.png`,
  2352496: `${DA_MEDIA}/eurex-forum-2021-streams-derivatives-forum.png`,
  2410686: `${DA_MEDIA}/eurex-forum-2021-dff-logos-website-1024x550.png`,
  2426638: `${DA_MEDIA}/eurex-forum-2021-button-download-the-whitepaper.png`,
  2596140: `${DA_MEDIA}/eurex-forum-2021-button-watch-the-recording.png`,
  2605180: `${DA_MEDIA}/eurex-forum-2021-1-on-1-a-changing-world-market-access-to-china.jpg`,
  2605188: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-next-generation-eu-bonds-and-beyond.jpg`,
  2605194: `${DA_MEDIA}/eurex-forum-2021-keynote-eu-finance-policy-what-is-driving-the-day.jpg`,
  2605202: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-financial-markets-in-2021-and-beyond.jpg`,
  2605230: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-the-evolution-of-the-role-of-market-making.jpg`,
  2605236: `${DA_MEDIA}/eurex-forum-2021-market-insights-1-on-1-will-micro-contracts-trigger-more-ret.jpg`,
  2605240: `${DA_MEDIA}/eurex-forum-2021-market-insights-1-on-1-lessons-from-the-markets-of-2020.jpg`,
  2605248: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-creating-alpha-in-a-beta-world.jpg`,
  2605252: `${DA_MEDIA}/eurex-forum-2021-market-insights-1-on-1-the-changing-shape-of-derivatives-mar.jpg`,
  2605256: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-creating-value-through-algorithms.jpg`,
  2605260: `${DA_MEDIA}/eurex-forum-2021-keynote-the-economics-of-central-clearing.jpg`,
  2605264: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-bringing-cleared-repo-to-the-buy-side.jpg`,
  2605268: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-the-evolving-role-of-collateral-management.jpg`,
  2605274: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-what-comes-after-the-ccp-discounting-switch.jpg`,
  2605278: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-how-has-the-trading-clearing-infrastructure.jpg`,
  2605282: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-the-future-of-fx-understanding-the-impact-o.jpg`,
  2605286: `${DA_MEDIA}/eurex-forum-2021-keynote-implications-of-eu-green-deal-for-the-financial-mark.jpg`,
  2605294: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-the-role-of-co2-price-for-a-sustainable-eco.jpg`,
  2605300: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-the-future-of-esg-derivatives-overcoming-ke.jpg`,
  2605304: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-esg-priorities-in-securities-financing-tran.jpg`,
  2605316: `${DA_MEDIA}/eurex-forum-2021-market-insights-1-on-1-focus-eu-taxonomy.jpg`,
  2605334: `${DA_MEDIA}/eurex-forum-2021-keynote-current-financial-market-policy-priorities.jpg`,
  2605338: `${DA_MEDIA}/eurex-forum-2021-interview-with-thomas-book.jpg`,
  2605342: `${DA_MEDIA}/eurex-forum-2021-keynote-ccps-evolving-risks-and-supervisory-responses.jpg`,
  2605358: `${DA_MEDIA}/eurex-forum-2021-keynote-digitalisation-and-the-future-of-derivatives.jpg`,
  2605414: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-volatility-investing-in-2021.jpg`,
  2605450: `${DA_MEDIA}/eurex-forum-2021-panel-discussion-digital-securities-and-tokenization-the-fut.jpg`,
  2610046: `${DA_MEDIA}/eurex-forum-2021-rock-in-clouds-cropped.jpg`,
  2678370: `${DA_MEDIA}/eurex-kr-micro-futures-video-teaser.jpg`,
  3150814: `${DA_MEDIA}/eurex-forum-2022-keynote-deutschebank.jpg`,
  3150816: `${DA_MEDIA}/eurex-forum-2022-keynote-jpmorgan.jpg`,
  3150818: `${DA_MEDIA}/eurex-forum-2022-keynote-zerotocrypto.jpg`,
  3150820: `${DA_MEDIA}/eurex-forum-2022-panel-navigatingpolitics.jpg`,
  3150822: `${DA_MEDIA}/eurex-forum-2022-panel-cryptocurrencyfadforever.jpg`,
  3150828: `${DA_MEDIA}/eurex-forum-2022-panel-exchangeleaders.jpg`,
  3150830: `${DA_MEDIA}/eurex-forum-2022-panel-indexleaders.jpg`,
  3150832: `${DA_MEDIA}/eurex-forum-2022-firesidechat-google.jpg`,
  3150834: `${DA_MEDIA}/eurex-forum-2022-panel-navigatingnewera.jpg`,
  3150836: `${DA_MEDIA}/eurex-forum-2022-panel-newdata-verses.jpg`,
  3150838: `${DA_MEDIA}/eurex-forum-2022-panel-providingliquidity.jpg`,
  3150850: `${DA_MEDIA}/eurex-forum-2022-panel-ccpswitchregulations.jpg`,
  3150852: `${DA_MEDIA}/eurex-forum-2022-panel-clearinginnovation.jpg`,
  3150854: `${DA_MEDIA}/eurex-forum-2022-keynote-esmacommittee.jpg`,
  3150856: `${DA_MEDIA}/eurex-forum-2022-marketinsights-crossmargining.jpg`,
  3150858: `${DA_MEDIA}/eurex-forum-2022-panel-embracingrepo.jpg`,
  3150860: `${DA_MEDIA}/eurex-forum-2022-keynote-trendseurostoxx.jpg`,
  3150862: `${DA_MEDIA}/eurex-forum-2022-panel-collateralmanagement.jpg`,
  3150866: `${DA_MEDIA}/eurex-forum-2022-panel-valuealgorithms.jpg`,
  3150868: `${DA_MEDIA}/eurex-forum-2022-panel-futurefx.jpg`,
  3150874: `${DA_MEDIA}/eurex-forum-2022-keynote-esgmultiassets.jpg`,
  3150876: `${DA_MEDIA}/eurex-forum-2022-keynote-thematicinvesting.jpg`,
  3150878: `${DA_MEDIA}/eurex-forum-2022-marketinsights-derivativessustainabilitytransition.jpg`,
  3150882: `${DA_MEDIA}/eurex-forum-2022-panel-energymarkets.jpg`,
  3150884: `${DA_MEDIA}/eurex-forum-2022-panel-esgriskmanagement.jpg`,
  3150886: `${DA_MEDIA}/eurex-forum-2022-panel-greenbonds.jpg`,
  3150888: `${DA_MEDIA}/eurex-forum-2022-panel-liquidityesgderivatives.jpg`,
  3150894: `${DA_MEDIA}/eurex-forum-2022-marketinsights-jpmorgan.jpg`,
  3150896: `${DA_MEDIA}/eurex-forum-2022-firesidechat-cryptoderivatives.jpg`,
  3150898: `${DA_MEDIA}/eurex-forum-2022-marketinsights-coinbase.jpg`,
  3150900: `${DA_MEDIA}/eurex-forum-2022-panel-worldscollide.jpg`,
  3150902: `${DA_MEDIA}/eurex-forum-2022-marketinsights-cryptoassetseuregulatory.jpg`,
  3150904: `${DA_MEDIA}/eurex-forum-2022-panel-cryptoinstitutions.jpg`,
  3150906: `${DA_MEDIA}/eurex-forum-2022-panel-digitalassets.jpg`,
  3150908: `${DA_MEDIA}/eurex-forum-2022-panel-institutionaladoption.jpg`,
  3161508: `${DA_MEDIA}/eurex-forum-amsterdam-2022-partnership-program-water-ski-visual.jpg`,
  3299792: `${DA_MEDIA}/eurex-forum-amsterdam-2022-keynote-frederik-teen-veen.jpg`,
  3299794: `${DA_MEDIA}/eurex-forum-amsterdam-2022-keynote-harald-de-boer.jpg`,
  3299796: `${DA_MEDIA}/eurex-forum-amsterdam-2022-keynote-jonas-ullmann.jpg`,
  3300194: `${DA_MEDIA}/eurex-forum-amsterdam-2022-panel-new-role-of-liquidity.jpg`,
  3300198: `${DA_MEDIA}/eurex-forum-amsterdam-2022-panel-manage-funding-finance.jpg`,
  3300202: `${DA_MEDIA}/eurex-forum-amsterdam-2022-panel-energy-markets.jpg`,
  3300206: `${DA_MEDIA}/eurex-forum-amsterdam-2022-panel-cross-asset.jpg`,
  3358400: `${DA_MEDIA}/eurex-kr-footer-teaser-eyes.jpg`,
  4230100: `${DA_MEDIA}/eurex-kr-stoxx-webcast-magnificent-european-equities.jpg`,
  // order 193: the 79 pictures of the forum pages (photos and session thumbnails JPEG q85, the key
  // figures and the speakers button PNG, the Frankfurt 2024 stage GIF of 210 MB as its first frame)
  2262994: `${DA_MEDIA}/eurex-forum-2023-paddlers.jpg`,
  2290232: `${DA_MEDIA}/eurex-forum-madrid-2025-button-register-now.jpg`,
  3511392: `${DA_MEDIA}/eurex-forum-2023-ccpsupervision.jpg`,
  3511412: `${DA_MEDIA}/eurex-forum-2023-deutschebank.jpg`,
  3511430: `${DA_MEDIA}/eurex-forum-2023-navigatingmacrouncertainty.jpg`,
  3511432: `${DA_MEDIA}/eurex-forum-2023-returnofinflation.jpg`,
  3511436: `${DA_MEDIA}/eurex-forum-2023-marketsoutlookvolatility.jpg`,
  3511522: `${DA_MEDIA}/eurex-forum-2023-assetmanagementeurope.jpg`,
  3511548: `${DA_MEDIA}/eurex-forum-2023-insightintobuyside.jpg`,
  3511576: `${DA_MEDIA}/eurex-forum-2023-levelplayingfield.jpg`,
  3511580: `${DA_MEDIA}/eurex-forum-2023-reconcilingbusiness.jpg`,
  3511588: `${DA_MEDIA}/eurex-forum-2023-demystifyingeuroclearing.jpg`,
  3511596: `${DA_MEDIA}/eurex-forum-2023-returnofinflation-2.jpg`,
  3511608: `${DA_MEDIA}/eurex-forum-2023-futureriskmanagement.jpg`,
  3511612: `${DA_MEDIA}/eurex-forum-2023-energytransition.jpg`,
  3511616: `${DA_MEDIA}/eurex-forum-2023-energymarketscrisis.jpg`,
  3511622: `${DA_MEDIA}/eurex-forum-2023-focuspensionfunds.jpg`,
  3511628: `${DA_MEDIA}/eurex-forum-2023-transformation-digitalization.jpg`,
  3511642: `${DA_MEDIA}/eurex-forum-2023-tradingcarbonmarkets.jpg`,
  3511650: `${DA_MEDIA}/eurex-forum-2023-crossassetvolatility.jpg`,
  3511654: `${DA_MEDIA}/eurex-forum-2023-indexleaders.jpg`,
  3685530: `${DA_MEDIA}/eurex-forum-2024-visual.jpg`,
  3814388: `${DA_MEDIA}/eurex-forum-2024-mairead-mcguiness.jpg`,
  3814390: `${DA_MEDIA}/eurex-forum-2024-florian-toncar.jpg`,
  3814392: `${DA_MEDIA}/eurex-forum-2024-fiona-van-echelpoel.jpg`,
  3814582: `${DA_MEDIA}/eurex-forum-2024-button-see-all-speakers.png`,
  3816108: `${DA_MEDIA}/eurex-forum-2024-stage-wave.jpg`,
  3898786: `${DA_MEDIA}/eurex-forum-2024-kn-welcome-housekeepingnotes.jpg`,
  3898806: `${DA_MEDIA}/eurex-forum-2024-welcomeadresseuropeancommission.jpg`,
  3898824: `${DA_MEDIA}/eurex-forum-2024-pn-creatingefficienciesaroundtheeuroyieldcurve.jpg`,
  3898834: `${DA_MEDIA}/eurex-forum-2024-kn-roletecheuropeprosperity.jpg`,
  3898844: `${DA_MEDIA}/eurex-forum-2024-pn-energymarketsevolution.jpg`,
  3898846: `${DA_MEDIA}/eurex-forum-2024-pn-globalmarketswhatsnexteu.jpg`,
  3898848: `${DA_MEDIA}/eurex-forum-2024-kn-macroeconomicoutlookpolicies.jpg`,
  3898890: `${DA_MEDIA}/eurex-forum-2024-pn-whatsinstoreforretailinvestors.jpg`,
  3898896: `${DA_MEDIA}/eurex-forum-2024-pn-climatechangecentralclearing.jpg`,
  3898898: `${DA_MEDIA}/eurex-forum-2024-pn-mythorrealityeuroclearing.jpg`,
  3898908: `${DA_MEDIA}/eurex-forum-2024-pn-exploringbuysideautomationtrendsinderivativestradingpanel.jpg`,
  3898916: `${DA_MEDIA}/eurex-forum-2024-pn-exchangecircle.jpg`,
  3898918: `${DA_MEDIA}/eurex-forum-2024-kn-transformingcapitalmarketsai.jpg`,
  3898922: `${DA_MEDIA}/eurex-forum-2024-pn-indexleader.jpg`,
  3898930: `${DA_MEDIA}/eurex-forum-2024-pn-trendsinmultiassetstrading.jpg`,
  3898932: `${DA_MEDIA}/eurex-forum-2024-pn-focusbuysidefirms-risingstars.jpg`,
  3899018: `${DA_MEDIA}/eurex-forum-2024-kn-currentchallengesinfinancialmarkets.jpg`,
  3923372: `${DA_MEDIA}/eurex-forum-2024-key-figures.png`,
  4036022: `${DA_MEDIA}/eurex-forum-amsterdam-2024-firechat.jpg`,
  4036028: `${DA_MEDIA}/eurex-forum-amsterdam-2024-welcome.jpg`,
  4036032: `${DA_MEDIA}/eurex-forum-amsterdam-2024-trends-in-derivatives-trading.jpg`,
  4036038: `${DA_MEDIA}/eurex-forum-amsterdam-2024-fireside-chat-build-trust.jpg`,
  4036042: `${DA_MEDIA}/eurex-forum-amsterdam-2024-how-to-make-markets-attractive.jpg`,
  4036046: `${DA_MEDIA}/eurex-forum-amsterdam-2024-fireside-chat-deep-dive-stoxx-europe-600.jpg`,
  4036056: `${DA_MEDIA}/eurex-forum-amsterdam-2024-zooming-energy-derivatives.jpg`,
  4036060: `${DA_MEDIA}/eurex-forum-amsterdam-2024-fireside-chat-european-derivatives-markets.jpg`,
  4036066: `${DA_MEDIA}/eurex-forum-amsterdam-2024-engagement-of-the-dutch.jpg`,
  4036072: `${DA_MEDIA}/eurex-forum-amsterdam-2024-save-the-date-dff2025.jpg`,
  4299242: `${DA_MEDIA}/eurex-forum-2025-key-figures.png`,
  4313934: `${DA_MEDIA}/eurex-forum-2025-fabio-bassi.jpg`,
  4313936: `${DA_MEDIA}/eurex-forum-2025-nicola-beer.jpg`,
  4313938: `${DA_MEDIA}/eurex-forum-2025-fabrizio-campelli.jpg`,
  4313940: `${DA_MEDIA}/eurex-forum-2025-vincent-mortier.jpg`,
  4313942: `${DA_MEDIA}/eurex-forum-2025-caroline-d-pham.jpg`,
  4313944: `${DA_MEDIA}/eurex-forum-2025-michael-schmitz.jpg`,
  4313946: `${DA_MEDIA}/eurex-forum-2025-oliver-zeidler.jpg`,
  4631928: `${DA_MEDIA}/eurex-forum-madrid-2025-lion.jpg`,
  4980670: `${DA_MEDIA}/eurex-forum-2026-welcome-housekeepingnotes.jpg`,
  4980674: `${DA_MEDIA}/eurex-forum-2026-welcome-remarks.jpg`,
  4980696: `${DA_MEDIA}/eurex-forum-2026-beyond-the-curve.jpg`,
  4980698: `${DA_MEDIA}/eurex-forum-2026-connecting-regulated-markets.jpg`,
  4980702: `${DA_MEDIA}/eurex-forum-2026-kn-deutsche-bank.jpg`,
  4980704: `${DA_MEDIA}/eurex-forum-2026-global-shifts.jpg`,
  4980708: `${DA_MEDIA}/eurex-forum-2026-investment-outlook.jpg`,
  4980712: `${DA_MEDIA}/eurex-forum-2026-pn-beyond-2026.jpg`,
  4980724: `${DA_MEDIA}/eurex-forum-2026-technology-automation-and-the-future-of-buy-side-derivatives.jpg`,
  4980808: `${DA_MEDIA}/eurex-forum-2026-key-figures.png`,
  5000694: `${DA_MEDIA}/eurex-forum-2026-market-structure.jpg`,
  5000696: `${DA_MEDIA}/eurex-forum-2026-strengthening-the-foundation.jpg`,
  5000702: `${DA_MEDIA}/eurex-forum-2026-tokenization.jpg`,
  5000704: `${DA_MEDIA}/eurex-forum-2026-volatility-in-motion.jpg`,
  5000710: `${DA_MEDIA}/eurex-forum-2026-innovation-risk-ccp.jpg`,
  // order 195: the 16 pictures of the F7 roadshow, the sustainability Focus Day sessions and the
  // Derivatives Forum Amsterdam 2023 sessions (photos and session thumbnails JPEG q85)
  121548: `${DA_MEDIA}/eurex-f7-roadshow-video-screen.jpg`,
  3355218: `${DA_MEDIA}/eurex-fd-sustainability-reconciling-business.jpg`,
  3355228: `${DA_MEDIA}/eurex-fd-sustainability-opportunities-esg-trading.jpg`,
  3355236: `${DA_MEDIA}/eurex-fd-sustainability-climate-impact-portfolio.jpg`,
  3355238: `${DA_MEDIA}/eurex-fd-sustainability-esg-rules-derivatives.jpg`,
  3355246: `${DA_MEDIA}/eurex-fd-sustainability-exchanges-change-enabler.jpg`,
  3355248: `${DA_MEDIA}/eurex-fd-sustainability-energy-markets-outlook.jpg`,
  3356092: `${DA_MEDIA}/eurex-fd-sustainability-opening-welcome.jpg`,
  3697840: `${DA_MEDIA}/eurex-forum-amsterdam-2023-save-the-date.jpg`,
  3701872: `${DA_MEDIA}/eurex-forum-amsterdam-2023-welcome.jpg`,
  3701876: `${DA_MEDIA}/eurex-forum-amsterdam-2023-keynote-david-feldmann.jpg`,
  3701878: `${DA_MEDIA}/eurex-forum-amsterdam-2023-fireside-chat.jpg`,
  3701880: `${DA_MEDIA}/eurex-forum-amsterdam-2023-ifr-whats-next.jpg`,
  3701884: `${DA_MEDIA}/eurex-forum-amsterdam-2023-can-otc-survive.jpg`,
  3701890: `${DA_MEDIA}/eurex-forum-amsterdam-2023-client-money-solutions.jpg`,
  3701892: `${DA_MEDIA}/eurex-forum-amsterdam-2023-growth-opportunities.jpg`,
  // order 197: the 17 posters of the T7 Releases 10.0 to 15.0 Readiness Videos tabs (as www, PNG or JPEG)
  2617080: `${DA_MEDIA}/eurex-t7-release-10-0-etd-trading-video.jpg`,
  2780034: `${DA_MEDIA}/eurex-t7-release-10-0-video.png`,
  3682666: `${DA_MEDIA}/eurex-t7-release-12-0-focus-call-1.png`,
  3682668: `${DA_MEDIA}/eurex-t7-release-12-0-focus-call-2.png`,
  3682670: `${DA_MEDIA}/eurex-t7-release-12-0-focus-call-q-a.png`,
  3705672: `${DA_MEDIA}/eurex-t7-release-12-0-focus-call-regulatory.png`,
  3900422: `${DA_MEDIA}/eurex-t7-release-12-1-focus-call.png`,
  3907670: `${DA_MEDIA}/eurex-t7-release-12-1-focus-call-q-a.png`,
  3924406: `${DA_MEDIA}/eurex-t7-release-12-1-market-wide-smpt.png`,
  3935270: `${DA_MEDIA}/eurex-t7-release-12-1-market-wide-smp-preview.png`,
  3935272: `${DA_MEDIA}/eurex-t7-release-12-1-non-standard-options-volatility-strategies.png`,
  4111786: `${DA_MEDIA}/eurex-t7-release-13-0-focus-call.jpg`,
  4111790: `${DA_MEDIA}/eurex-t7-release-13-0-focus-call-q-a.jpg`,
  4790606: `${DA_MEDIA}/eurex-t7-release-14-1-focus-call.png`,
  4790608: `${DA_MEDIA}/eurex-t7-release-14-1-focus-call-q-a.png`,
  5105002: `${DA_MEDIA}/eurex-t7-release-15-0-focus-call.jpg`,
  5558818: `${DA_MEDIA}/eurex-t7-release-15-0-focus-call-q-a.jpg`,
  // order 199: Project readiness's Readiness Videos posters (from cashmarket.deutsche-boerse.com)
  5045812: `${DA_MEDIA}/eurex-project-readiness-web-gui-focus-call.png`,
  5045820: `${DA_MEDIA}/eurex-project-readiness-web-gui-focus-call-q-a.png`,
};

/** the source id of a www.eurex.com image: /resource/blob/<id>/… and cropped /resource/image/<id>/… */
export function imageId(src) {
  return (String(src || '').match(/\/resource\/(?:blob|image)\/(\d+)\//) || [])[1] || '';
}

/** an image's address in the documents: its DA media copy if it has one, else the cleaned www one */
export function imageSrc(src) {
  return IMAGE_OVERRIDES[imageId(src)] || safeImageUrl(src);
}

/**
 * the words of www pictures that carry text but have no alt, by source id (order 163: the
 * reference data API banner is www's only content of its link, which then had no name). An entry
 * is English text, or one text per language ({ de, en }, zh for the Taiwanese pages) where a
 * picture is used on pages of other languages too (order 183, altText)
 */
const IMAGE_ALTS = {
  2264094: 'One interface. Gigs of info. Zero hassle. Meet the new and free Eurex public reference data API.',
  // order 165: the FTSE partnership page's mail button and key-elements diagram, the disclaimer's
  // market data logo, the Prisma online margin calculator's results screen
  3833144: 'Request more information now',
  3833142: 'Eurex FTSE Partnership Program, open to all Eurex members. Products and objectives: complement Eurex\'s equity and index liquidity pool with FTSE derivatives (FTSE futures and options, declared dividend index futures, total return futures) and a significant order book share. Scope: a new long-term partnership model for FTSE flow and liquidity providers, collaboration with global sell-side institutions, rewards for early commitments and order book volumes, a long-term competitive incentive scheme for order book liquidity providers, deep liquidity and lowest execution costs. Incentives: performance-based programs for flow providers and for liquidity providers, turning into a long-term reward phase after three years.',
  127250: { de: 'FactSet', en: 'FactSet' },
  // order 183: used on a German page only, where the English words were live
  2801734: {
    de: 'Prisma-Online-Margin-Rechner: das Ergebnisfenster einer Margin-Berechnung',
    en: 'Prisma online margin calculator: the results screen of a margin calculation',
  },
  // order 169: published pages that kept www's placeholder alt (forum key figures and speakers
  // link, the volatility interruption, sponsored access and German ESU parameter diagrams)
  5105274: 'Derivatives Insights Asia 2026 in figures: 197 total unique attendees, 6 sessions, 26 speakers, 10 sponsors and partners',
  5285452: 'Derivatives Insights US 2026 in figures: 91 total unique attendees, 5 sessions, 19 speakers, 7 sponsors and partners',
  5105426: 'See all speakers',
  3714106: 'Volatility interruption: each potential new trade price is checked against the previous trades in a short and a long lookback time window; a price inside the allowed deviation of both windows (T1) is executed, a price outside either window (T2, T3) triggers a volatility interruption',
  4788574: 'Sponsored access workflow: buyside firm A, its IT infrastructure in the Equinix data center, the T7 limit and risk controls at Eurex, Eurex Clearing and the sponsored access provider (FCM), connected by the six steps described below',
  4859942: { de: 'Parameter zur Berechnung des ESU-Entgelts je Produktgruppe, von Aktienoptionen (OSTK) bis zu neuen Assetklassen: Toleranzfaktor 0,25, aggressiver und passiver Volumenfaktor, Nicht-MM-Grundfreibetrag und MQ-Basisbetrag nach Qualität der quotierten Geld-Brief-Spanne, je für alle Transaktionen, Standard-Orders und Transaktionen ohne Marktdatenaktualisierung' },
};

Object.assign(IMAGE_ALTS, {
  // order 169: the diagrams of the new pages that www leaves without alt
  2284116: 'New CTD basket (DE + FR): average haircut 2.50%, term 2Y to 33Y, 24 securities (16 Schatz, Bobl, Bund and Buxl, 8 OATs); trade types CTD Tom Next, Spot Next, Corp Next, Flex Term and the March, September and December futures delivery dates',
  2284114: 'Account set-up: securities go from the GC Pooling CTD basket to the source account or dedicated futures delivery account, and from there to futures delivery',
  2254506: { zh: '交易時段：盤前交易、公開競價、持續交易及盤後交易，歐洲中部時間 01:00 至 22:30（新加坡時間 08:00 至翌日 05:30）；選定流動性期貨產品交易時間延長' },
  3529170: 'Readiness video: Managing Fee Complexity (Fee Identification Code) – Buy-side Trading Disclosure, Focus Call',
  // order 172: the T7 Release 12.1 timeline and the 11.0 video cover, both without alt on www
  3720278: 'T7 Release 12.1 timeline: December preliminary release notes, 26 February cloud simulation, March final release notes, 21 March focus call, 25 March available in simulation, 13 May available in production',
  3242036: 'Readiness video: T7 Release 11.0 Focus Call',
  // order 181: the pictures www calls "Dies ist ein eingebettetes Bild" on English pages
  3960846: 'Eurex execution mechanisms by transparency level: on-exchange on-book (the central limit order book with matching, PLP and Eurex Improve), off-book (Eurex EnLight) and off-venue (TES, with TPIP), each with what it offers',
  4244984: 'Eurex trading phases and hours: pre-trading from 01:00 CET (08:00 Singapore time), pre-opening and opening auction from 01:10, continuous trading from 01:15 to 22:00, post-trading until 22:30; regular trading hours from 08:00 CET, clearing and risk throughout',
  5334130: 'FLEX trading process in four steps: bilateral agreement on the trade parameters, the trade entered in TES, the counterparty confirms, the trade is cleared by Eurex',
  2262818: {
    en: 'Eurex trading hours for select liquid futures as of December 2018: pre-trading from 01:00 CET (08:00 Singapore time), opening auction, continuous trading from 01:15 to 22:00 CET, post-trading until 22:30; the then current Eurex trading hours 08:00 to 22:00 CET',
    de: 'Eurex-Handelszeiten für ausgewählte liquide Futures ab Dezember 2018: Pre-Trading ab 01:00 MEZ (08:00 Uhr Singapur-Zeit), Eröffnungsauktion, fortlaufender Handel von 01:15 bis 22:00 MEZ, Post-Trading bis 22:30; die damaligen Eurex-Handelszeiten 08:00 bis 22:00 MEZ',
  },
  3021820: 'Eurex Repo average outstanding volume and average term adjusted volume per month, October 2025 to October 2026, in billion EUR, for GC Pooling and for Special and GC Repo',
  3040002: 'Eurex Repo in October 2026: daily average outstanding volume of 1,161.7 billion EUR and term adjusted volume of 534.4 billion EUR across all markets, the largest and longest trades, and the highs and lows of the STOXX GC Pooling indices',
  2264234: 'Eurex corporate structure: Deutsche Börse AG holds 75% of European Energy Exchange AG and all of Eurex Global Derivatives AG and Eurex Frankfurt AG, which operates Eurex Deutschland and holds all of Eurex Clearing AG and Eurex Repo GmbH',
  4023562: 'Static volatility thresholds per TSL product group, from 2.5 for money market index futures to 30 for index dividend and volatility index futures, with the products exempted',
  4023560: 'Static and dynamic volatility interruption ranges around the reference prices over time, with how the static ranges are set and handled',
  // order 188: the pictures with words on the new pages, which www leaves without alt (the
  // Taiwanese ones in Chinese, the Focus Day slides in English; the plain photos stay decorative)
  2254936: { zh: '切換到MSCI衍生品的全球發源地' },
  2680882: { zh: '什么是Eurex微型期货合约' },
  3214280: { zh: 'Eurex培訓系列：課程1 全球金融市場概要' },
  3861766: { zh: '視頻：什麼是歐洲STOXX 50指數？' },
  3861772: { zh: '視頻：歐洲STOXX 50期貨如何運作？' },
  3861780: { zh: '視頻：何時可以交易歐洲STOXX 50期貨？' },
  3866362: { zh: '視頻：什麼是微型歐洲STOXX 50期貨（FSXE）？' },
  3742208: 'Focus Day 2023, Part 1: Daily Options',
  3742210: 'Focus Day 2023, Part 2: VSTOXX',
  4166870: 'Focus Day 2024, Part 1: MSCI Derivatives',
  4166876: 'Focus Day 2024, Part 2: MSCI Total Return Futures',
  4765234: 'Focus Day Volatility 2025',
  // order 191: the Korean trading phases (on the Korean trading hours and products pages), the
  // archive's release timelines, the forum's stream lists and sponsor logos, and two picture
  // buttons that are their links' only content; the session thumbnails and photos stay decorative
  2255772: { ko: '유렉스 거래 단계(CET): 개장 전 트레이딩 01:00, 개장 옥션 01:10, 트레이딩 01:15부터 22:00까지, 폐장 후 트레이딩 22:00부터 22:30까지, 클리어링 및 리스크는 하루 종일. 정규 거래 시간은 08:00부터 22:00까지이며, 일부 고유동성 선물 상품의 연장 거래 시간은 싱가포르 시간 08:00(CET 01:00)에 시작됩니다' },
  132308: 'T7 Release 6.0 timeline, April 2017 to March 2018: development and preparation for simulation, cloud simulation from 28 August, simulation from 25 September, production from 4 December; release announcement April, release notes June, documents for simulation August, functional and interface overview September, documents for production launch October 2017',
  123592: 'T7 Release 6.1 timeline, December 2017 to August 2018: development and simulation preparation, simulation, production; release announcement December 2017, preliminary release notes January, documents for cloud simulation March, documents for simulation April, final release notes and documents for production May 2018',
  1742276: 'Stream 1: Regulation & CCP clearing. Stream 2: Generating alpha. Stream 3: Capital & collateral efficiencies. Stream 4: FX & digital assets – what\'s next? Stream 5: Ecology & finance – a contradiction?',
  1741838: 'Sponsors of the Derivatives Forum Frankfurt 2020: prime sponsors Deutsche Bank and J.P. Morgan; co-sponsors ABN AMRO Clearing, BNP Paribas, Commerzbank, HSBC, LBBW and UniCredit; partner associations BVI and Bankenverband; official media partner CNBC',
  2410686: 'Sponsors of the Derivatives Forum Frankfurt 2021: prime sponsors Deutsche Bank, Goldman Sachs, J.P. Morgan and Susquehanna (SIG); co-sponsors ABN AMRO Clearing, Commerzbank, HSBC, IMC, LBBW, Optiver, Qontigo, Quantitative Brokers and Société Générale; supporting sponsor Flow Traders; media sponsors CNBC, DerivSource, IPE, Opalesque, Responsible Investor and Risk.net; partner association BVI',
  2426638: 'Download the whitepaper',
  2596140: 'Watch the recording',
  // order 193: the forum's two picture links and the key figures of Frankfurt 2024 and 2025; the
  // session thumbnails, the speakers' photos (their names are in the row below) stay decorative
  3814582: 'See all speakers',
  2290232: 'Register now',
  3923372: 'Derivatives Forum Frankfurt 2024 in figures: 1,594 total unique attendees, 1,169 on site and 425 online, over 240 buy-side participants, 33 sessions with 225 attendants on average (+10%), 121 speakers, 40 sponsors and partners',
  4299242: 'Derivatives Forum Frankfurt 2025 in figures: 1,529 total unique attendees, 1,155 on site and 374 online, 244 buy-side participants, over 40 sessions, 149 speakers, 50 sponsors and partners',
});

/**
 * corrections that win over www's own alt where it is wrong (order 169: the due diligence
 * timeline was called "Mandatory Interface Encryption timeline -01", two timelines
 * "dr-test_timeline", the buy-side timeline just "Buy-side")
 */
const IMAGE_ALT_FIXES = {
  3813264: 'Annual DDQ timeline: 15 January the support page is available and the submission period starts, 9 February it ends',
  2781128: 'RRS 1.1 timeline: 25 July available in simulation, 3 September available in production, Q3 2023 historical transaction clean-up wave 1',
  2779802: 'Transition timeline by calendar week, June to December: circulars and newsflashes in week 37, calculation date in week 41, production from week 42',
  3527458: 'Buy-side trading disclosure timeline: 14 August cloud simulation, 11 September available in simulation; to be announced: buy-side broker and client registration, start of fee differentiation, available in production',
  // order 172: the T7 Release 10.1 timeline was called "T7 R10.0 Timeline", the TSL one "dr-test_timeline"
  2815708: 'T7 Release 10.1 timeline: 1 April cloud simulation, 2 May available in simulation, 25 June connection test, 27 June available in production',
  // order 174: the Member Section 2.7 timeline was called "MS 2.3 timeline", the 2.0 one
  // "UNTITLED", the two-factor authentication one carried its file name
  2865496: 'Member Section Release 2.7 timeline by calendar week, December to June: communication in week 50, production from week 51',
  2418464: 'Member Section 2.0 timeline, November to May: circulars (initial announcement and information updates), go-live of version 2.0 in February and an update in May, migration to the Member Section 2.0 URLs and of user accounts (central coordinator deputy, company contacts), support videos, a webinar on request, user guide and FAQs',
  3479184: 'Two-factor authentication timeline: 14 April decommissioning of the ForgeRock Authenticator app, 17 April available in production, 28 April deadline to log in to avoid a password reset, 29 April password reset required',
  2929272: 'TSL enhancements timeline: 31 January preliminary release notes for T7 Release 10.1, April documentation for simulation, 2 May start of the TSL migration in simulation, June documentation for production, 27 June start of the TSL migration phase, 25 July go-live of the new TSL configuration',
  // order 188: the connectivity FAQ's session table, which www calls "Connectiovity FAQ7"
  2445228: 'Order functionality by session type: standard, lean, persistent and non-persistent orders, short order message layouts, quotes and maintaining orders of another session of the same business unit on low-frequency regular-trading and high-frequency sessions, not on low-frequency back-office sessions; order book restatement on all three',
  // order 191: www's English words for the DAX price chart, on the Korean and Taiwanese DAX pages
  2260722: { ko: 'DAX 지수의 과거 가격 추이 차트', zh: 'DAX指數歷史價格走勢圖' },
  // order 191: the 2021 forum's stream list, which www calls "Streams_Derivatives Forum"
  2352496: 'Stream 1: Markets & Regulation. Stream 2: Derivatives & Portfolio Management. Stream 3: Liquidity & Collateral Management. Stream 4: Technology & Innovation. Stream 5: Responsible Investing',
  // order 193: www's "Key figures of the Derivatives forum 2026" names none of them
  4980808: 'Derivatives Forum Frankfurt 2026 in figures: 1,486 total unique attendees, 1,256 on site and 230 online, 362 buy-side participants, over 35 sessions, 120 speakers, 53 sponsors and partners',
};

/**
 * alt texts that name nothing: the CMS's "This is an embedded image" (in German too, "Dies ist ein
 * eingebettetes Bild", on English pages; order 181), Office's "Picture1", "Grafik 3"
 */
const PLACEHOLDER_ALT = /^(this is an embedded image|dies ist ein eingebettetes bild|untitled|(picture|image|grafik|bild|abbildung)\s*\d*)$/i;

/**
 * an alt-table entry's text for a page language (order 183): a plain entry is English, an entry
 * per language ({ de, en, zh }) gives the page's own language; '' when there is none, so a page
 * never gets words in another language. Tests: test/eurex-image-alt-lang.test.mjs
 */
export function altText(entry, lang = 'en') {
  const primary = String(lang || 'en').toLowerCase().split('-')[0];
  if (typeof entry === 'string') return primary === 'en' ? entry : '';
  return (entry && typeof entry === 'object' && entry[primary]) || '';
}

/**
 * an image's alt on a page of the given language: www's own if it says something, else the words
 * we know it shows in that language, else '' (decorative); a placeholder alt counts as none (order
 * 165); a correction of www's own alt (IMAGE_ALT_FIXES) applies in its language only
 */
export function imageAlt(src, alt, lang = 'en') {
  const fix = altText(IMAGE_ALT_FIXES[imageId(src)], lang);
  if (fix) return fix;
  const own = String(alt || '').trim();
  return (own && !PLACEHOLDER_ALT.test(own) ? own : '') || altText(IMAGE_ALTS[imageId(src)], lang);
}

/** the page title without the site suffix (" | Eurex Product Search", " I Eurex"), for an h1 */
/** the address of a www link button (<button onclick="window.location.href='…'">), else '' */
export function onclickHref(onclick) {
  const m = /location\.href\s*=\s*(['"])(.*?)\1/.exec(String(onclick || ''));
  const href = m ? m[2].trim() : '';
  return /^(https?:\/\/|\/)/.test(href) ? href : '';
}

/** the shared promos (newsletter, survey) and the lines that lead to www: never a description */
const NOT_A_DESCRIPTION = /subscribe for monthly insights|newsletter|umfrage|survey|(on|auf) www\.eurex\.com/i;

const LIST_TYPES = {
  en: { both: 'all futures and options', futures: 'all futures', options: 'all options', other: 'all products' },
  de: { both: 'alle Futures und Optionen', futures: 'alle Futures', options: 'alle Optionen', other: 'alle Produkte' },
};

/** what a result list holds by its cards' category line: [pattern, English, German] */
const LIST_KINDS = [
  [/^(veranstaltung(en)?|events?)$/i, 'all events', 'alle Veranstaltungen'],
  [/^market makers?$/i, 'all market makers', 'alle Market Maker'],
  [/^(börsenmitglied(er)?|exchange members?)$/i, 'all exchange members', 'alle Börsenmitglieder'],
  [/^exchange participants?$/i, 'all exchange participants', 'alle Börsenteilnehmer'],
  [/^(contacts?|kontakte?)$/i, 'all contacts', 'alle Kontakte'],
  [/^brokers?$/i, 'all brokers', 'alle Broker'],
  [/^(rules and regulations|regelwerke?)$/i, 'all rules and regulations', 'alle Regelwerke'],
  [/^(publikation(en)?|publications?)$/i, 'all publications', 'alle Publikationen'],
];
const DATE_LINE = /^\d{1,2}\.? [A-Za-zäÄöÖüÜ]{3,}\.? \d{4}\b|^[A-Z][a-z]{2} \d{1,2}, \d{4}\b/;

/** a text cut to 160 characters: whole sentences if they make 40 or more, else at a word, with … */
function fitDescription(text) {
  if (text.length <= 160) return text;
  let out = '';
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if (`${out} ${s}`.trim().length > 160) break;
    out = `${out} ${s}`.trim();
  }
  if (out.length >= 40) return out;
  return `${text.slice(0, 159).replace(/\s+\S*$/, '').replace(/[\s,;:–-]+$/, '')}…`;
}

/**
 * a description for a page www gives none (order 169), in the page language: its first real text
 * (texts in page order, 8 words or more, no promo or line to www), or for a pure result list its
 * title and list type from the result titles (cards): "STOXX Europe 600 Banks: alle Futures und
 * Optionen"; '' when there is neither
 */
export function pageDescription({
  lang, title = '', texts = [], cards = [], labels = [], lines = [],
}) {
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // real text: 8 words, or 20 CJK characters (Chinese has no spaces between words, order 174)
  const cjk = (t) => (t.match(/[㐀-鿿豈-﫿]/g) || []).length;
  const text = texts.map(clean)
    .find((t) => (t.split(' ').length >= 8 || cjk(t) >= 20) && !NOT_A_DESCRIPTION.test(t));
  if (text) return fitDescription(text);
  const name = clean(title).replace(/[®™]/g, '');
  if ((!cards.length && !labels.length) || !name) return '';
  const de = lang === 'de';
  const say = (en, deWords) => `${name}: ${de ? deWords : en}`;
  // a list of something else than products: named after its cards' most frequent category line
  const kinds = labels.map(clean).filter(Boolean);
  if (!kinds.some((k) => /^(products?|produkte?)$/i.test(k))) {
    const counted = LIST_KINDS.map((k) => [k, kinds.filter((l) => k[0].test(l)).length]).filter(([, n]) => n);
    if (counted.length) {
      const [kind] = counted.sort((a, b) => b[1] - a[1])[0];
      return say(kind[1], kind[2]);
    }
    const other = lines.map(clean);
    if (other.some((l) => /^download\b/i.test(l))) return say('all files', 'alle Dateien');
    if (other.some((l) => DATE_LINE.test(l))) return say('all notices', 'alle Meldungen');
    if (kinds.length) return say('all entries', 'alle Einträge');
  }
  const words = LIST_TYPES[de ? 'de' : 'en'];
  const all = [...cards, ...lines];
  const futures = all.some((c) => /futures/i.test(c));
  const options = all.some((c) => /option/i.test(c));
  let type = words.other;
  if (futures && options) type = words.both;
  else if (futures) type = words.futures;
  else if (options) type = words.options;
  return `${name}: ${type}`;
}

export function pageHeading(title) {
  return String(title || '').split(/\s*\|\s*|\s+I\s+(?=Eurex\b)/)[0].replace(/\s+/g, ' ').trim();
}

/**
 * heading levels without gaps (an h3 card title right after the page h1 becomes an h2, one h1)
 * and the images' addresses (DA media copies); run again by the import script after its last
 * rules, which turn CSS background images into images (the PLP video teaser); the alts in the
 * page language (lang, order 183)
 */
export function finishPage(document, root, lang = 'en') {
  // an empty heading (www's result lists: Notifizierte Anleihen, Sanktionsverfahren) would not
  // reach the document but would be the parent of the result titles below it (h1, then h3)
  root.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
    if (!h.textContent.trim() && !h.querySelector('img, picture')) h.remove();
  });
  const heads = [...root.querySelectorAll('h1, h2, h3, h4, h5, h6')];
  // the link list beside tabs (eurex-tabs-aside) renders after the tab panels it precedes here
  const skip = heads.map((h) => !!h.closest('[data-outline-skip]'));
  root.querySelectorAll('[data-outline-skip]').forEach((el) => el.removeAttribute('data-outline-skip'));
  outlineLevels(heads.map((h) => +h.tagName[1]), skip).forEach((level, i) => {
    const h = heads[i];
    if (+h.tagName[1] === level) return;
    const n = document.createElement(`h${level}`);
    [...h.attributes].forEach((a) => n.setAttribute(a.name, a.value));
    n.append(...h.childNodes);
    h.replaceWith(n);
  });
  root.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src');
    img.setAttribute('alt', imageAlt(src, img.getAttribute('alt'), lang));
    img.setAttribute('src', imageSrc(src));
  });
}

const PHONE_LINE = /(^|\s)T\s*\+\d/;

/**
 * whether a table's filled cells ({ text, mail: holds a mailto link }) are contact boxes: a mail
 * link and a phone line in it, and at least half of the cells a contact. A table of records with
 * one contact column (order 163: the Mini-DAX broker list, region | broker | contact) stays a table
 */
export function isContactGrid(cells) {
  if (!cells.some((c) => c.mail) || !cells.some((c) => PHONE_LINE.test(c.text))) return false;
  const contacts = cells.filter((c) => c.mail || PHONE_LINE.test(c.text)).length;
  return contacts * 2 >= cells.length;
}

function isContactTable(table) {
  return isContactGrid([...table.querySelectorAll('td')].filter((td) => txt(td)).map((td) => ({
    text: txt(td),
    mail: !!td.querySelector('a[href^="mailto:"]'),
  })));
}

function contactCards(document, table) {
  const rows = [...table.querySelectorAll('td')]
    .filter((td) => txt(td))
    .map((td) => {
      const cell = document.createElement('div');
      [...td.querySelectorAll('p')].filter((p) => txt(p)).forEach((p) => cell.append(p));
      return [cell];
    });
  return rows.length ? block(document, 'Teaser-grid (cols-4, contact)', rows) : null;
}

/**
 * whether a www table is only layout for accordions (order 191: the Derivatives Forum Frankfurt
 * 2021 agenda, one column, each row a time and a session or one accordion per parallel stream):
 * every row one cell, at least one accordion in it. A block can't sit in a table cell, so its
 * rows' content takes its place. Tests: test/eurex-accordion-layout-table.test.mjs
 */
export function isAccordionLayoutTable(cellsPerRow, accordions) {
  return cellsPerRow.length > 0 && accordions > 0 && cellsPerRow.every((n) => n === 1);
}

/**
 * the page a custom www box only frames (order 193: Frankfurt 2024's and 2025's agenda, the event
 * agency's agenda page at 2,902 px): { url, height } for an Embed (social) row, the height from the
 * frame's style within 600 to 4000 px (600 without one); null for no https page.
 * Tests: test/eurex-html-box-frame.test.mjs
 */
/**
 * whether an element is a www video player box (figure.eurex-video, .embedded.video, and
 * .video.teaserStandard in rich text: Project readiness's Readiness Videos, order 199): the cleanup
 * gives it as its poster and an (MP4) link. Tests: test/eurex-video-box.test.mjs
 */
export function isVideoBox(tagName, classes) {
  const c = new Set(classes || []);
  if (String(tagName).toUpperCase() === 'FIGURE') return c.has('eurex-video');
  return (c.has('embedded') && c.has('video')) || (c.has('video') && c.has('teaserStandard'));
}

export function boxFrame(src, style) {
  let url;
  try { url = new URL(String(src || '')); } catch (e) { return null; }
  if (url.protocol !== 'https:') return null;
  const px = Number((/(?:^|;)\s*height:\s*(\d+)px/i.exec(String(style || '')) || [])[1]) || 0;
  return { url: url.href, height: px ? Math.min(Math.max(px, 600), 4000) : 600 };
}

export default function transform(hookName, element, payload) {
  const { document } = payload;
  if (hookName === 'beforeTransform') {
    // a one-column table holding accordions is layout: its cells' content in its place, row by
    // row, so the accordions are found as accordion blocks (they were nested in a Table block)
    element.querySelectorAll('table').forEach((table) => {
      if (table.parentElement && table.parentElement.closest('table')) return;
      const rows = [...table.querySelectorAll('tr')].filter((tr) => tr.closest('table') === table);
      if (!isAccordionLayoutTable(rows.map((tr) => tr.children.length), table.querySelectorAll('.dbx-accordion').length)) return;
      const nodes = rows.flatMap((tr) => [...tr.firstElementChild.childNodes]);
      (table.closest('.tableWrapper') || table).replaceWith(...nodes);
    });
    // link buttons (MDS: "Find out more" as <button onclick="window.location.href=…">) become
    // links before the buttons are removed below; the bold link is the authored button
    element.querySelectorAll('button[onclick]').forEach((b) => {
      const href = onclickHref(b.getAttribute('onclick'));
      if (!href || !txt(b)) return;
      const a = document.createElement('a');
      a.href = href;
      a.textContent = txt(b);
      const strong = document.createElement('strong');
      strong.append(a);
      b.replaceWith(strong);
    });
    // custom HTML boxes are dropped below; two of them on the Derivatives Forum page carry
    // content: the key topics (a list) and the save-the-date line (its countdown is left out)
    element.querySelectorAll('.htmlBox ul.ekt-key-topics-list').forEach((list) => {
      const ul = document.createElement('ul');
      list.querySelectorAll('li.ekt-key-topic-item').forEach((li) => {
        if (txt(li)) { const x = document.createElement('li'); x.textContent = txt(li); ul.append(x); }
      });
      list.closest('.htmlBox').replaceWith(ul);
    });
    // a form www embeds only in the browser (Salesforce marketing forms: Rundschreiben &
    // Newsflashes abonnieren): the import sees an empty box, so a line to the form on www
    // instead, in the page language, kept on www by the link rewrite below (order 150)
    const pageUrl = (payload.params && payload.params.originalURL) || '';
    element.querySelectorAll('[data-external-form]').forEach((form) => {
      if (!pageUrl) return;
      const box = form.closest('.htmlBox') || form;
      const a = document.createElement('a');
      a.href = pageUrl;
      a.textContent = importWords(importLang(pageUrl)).formOnWww;
      a.setAttribute('data-eurex-source', '');
      const para = document.createElement('p');
      const strong = document.createElement('strong');
      strong.append(a);
      para.append(strong);
      box.replaceWith(para);
    });
    // embedded videos (Member Section releases): the player with its poster as two background
    // images -> the poster (its DA copy) and a link to the video file on www.eurex.com, named
    // after the file; left to the importer, the poster and the link stayed relative. Also the
    // player of www's video cards (figure.eurex-video, Member Section 2.3, order 174): its poster
    // came twice, once from the background image and once relative around a relative .mp4 link.
    // And the .video.teaserStandard boxes of a tab (Project readiness, order 199): only the
    // outermost player box of a video, so a figure's inner box is not done twice
    const isBox = (e) => isVideoBox(e.tagName, [...e.classList]);
    [...element.querySelectorAll('figure, div')].filter((e) => isBox(e))
      .filter((e) => { for (let a = e.parentElement; a; a = a.parentElement) if (isBox(a)) return false; return true; })
      .forEach((box) => {
      const video = box.querySelector('video[src]');
      if (!video) return;
      const out = document.createElement('div');
      const poster = video.getAttribute('poster');
      if (poster) {
        const img = document.createElement('img');
        // www's address: finishPage gives it its DA copy and its words in the page language
        img.src = new URL(poster, SOURCE).href;
        img.alt = '';
        const para = document.createElement('p');
        para.append(img);
        out.append(para);
      }
      const src = new URL(video.getAttribute('src'), SOURCE).href;
      let name = 'Video';
      try {
        name = decodeURIComponent(src.split('/').pop()).replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim() || name;
      } catch (e) { /* keep "Video" */ }
      const a = document.createElement('a');
      a.href = src;
      a.textContent = `${name} (MP4)`;
      a.setAttribute('data-eurex-source', '');
      const para = document.createElement('p');
      para.append(a);
      out.append(para);
      box.replaceWith(out);
    });
    // a search-result contact entry's label ("Contact" above the address: Trading activity,
    // Technology, Circulars & Newsflashes) is a small line on www, not a heading: it became a
    // second "Contact" heading under the section's own. Its empty description goes
    element.querySelectorAll('.teasable-search-result-container h2.search-result-tagline').forEach((h) => {
      const para = document.createElement('p');
      para.className = h.className;
      para.append(...h.childNodes);
      h.replaceWith(para);
    });
    element.querySelectorAll('.teasable-search-result-container h1.search-result-description').forEach((h) => {
      if (!h.textContent.trim()) h.remove();
    });
    // call-to-action links in rich text (a.btn-eurex-cta…: Buy-Side Services' green "Find out
    // more") are the authored button, a bold link; they were plain links
    element.querySelectorAll('a[class*="btn-eurex-cta"]').forEach((a) => {
      if (a.closest('strong, b')) return;
      const strong = document.createElement('strong');
      a.replaceWith(strong);
      strong.append(a);
    });
    // the Forum's event statistics (five coloured tiles: number and label) -> Teaser-grid
    // (cols-5, stats), drawn in www's tile colours by styles/eurex.css; the tiles' icons are
    // decorative and left out
    element.querySelectorAll('.htmlBox .ehl-stats-boxes').forEach((boxes) => {
      const rows = [...boxes.querySelectorAll('.ehl-stats-box')].map((b) => {
        const cell = document.createElement('div');
        const num = document.createElement('p');
        const strong = document.createElement('strong');
        strong.textContent = txt(b.querySelector('.ehl-stats-box-number'));
        num.append(strong);
        const label = document.createElement('p');
        label.textContent = txt(b.querySelector('.ehl-stats-box-label'));
        cell.append(num, label);
        return [cell];
      }).filter(([c]) => txt(c));
      if (!rows.length) return;
      const t = block(document, 'Teaser-grid (cols-5, stats)', rows);
      t.setAttribute('data-eurex-block', '');
      boxes.closest('.htmlBox').replaceWith(t);
    });
    element.querySelectorAll('.htmlBox .countdown-heading').forEach((h) => {
      const box = h.closest('.htmlBox');
      const out = document.createElement('div');
      const sub = box.querySelector('.countdown-subtitle');
      if (sub && txt(sub)) { const x = document.createElement('p'); x.textContent = txt(sub); out.append(x); }
      const h2 = document.createElement('h2');
      h2.textContent = txt(h);
      out.append(h2);
      box.replaceWith(out);
    });
    // a custom box that only frames a page (Frankfurt 2024's and 2025's agenda: an <h3>Agenda</h3>
    // over the event agency's agenda page) -> Embed (social): its heading, the page, the frame's
    // height (order 193); custom boxes are dropped below, frames with them
    element.querySelectorAll('.htmlBox').forEach((box) => {
      const frames = box.querySelectorAll('iframe[src]');
      if (frames.length !== 1 || box.querySelector('form, input, [data-external-form]')) return;
      const frame = boxFrame(frames[0].getAttribute('src'), frames[0].getAttribute('style'));
      const head = [...box.querySelectorAll('h1, h2, h3, h4')].find((h) => txt(h));
      if (!frame || !head) return;
      const title = document.createElement(head.tagName === 'H1' ? 'h2' : head.tagName.toLowerCase());
      title.textContent = txt(head);
      const a = document.createElement('a');
      a.href = frame.url;
      // the frame's own title, else the box heading: the frame's accessible name in the block
      a.textContent = (frames[0].getAttribute('title') || '').trim() || txt(head);
      const t = block(document, 'Embed (social)', [[title, a, String(frame.height)]]);
      t.setAttribute('data-eurex-block', '');
      box.replaceWith(t);
    });
    WebImporter.DOMUtils.remove(element, [
      'header.header', '.dbx-footer-main', '.dbx-footer-nav', '.dbx-card--footer-logo', '#cookiescript_injected', '[id^="cookiescript"]', '.dbx-toolbar',
      '.dbx-eurex-status-box', '.dbx-print-btns', '.dbx-print-share', '.dbx-image-lightbox',
      '.consent-layover', '.accept-cookies-link-container', '.htmlBox',
      // the header's search overlays go with the header; the homepage band's product search
      // field (.dbx-container-screen) is kept for eurex-home-band
      'header .search-container--product-groups', 'noscript', 'iframe', 'link', 'style',
    ]);
    // TradingView widget with its fake <h1>Price Chart</h1>
    element.querySelectorAll('h1.prices-chart-header-style').forEach((h) => (h.closest('.container') || h).remove());
    // third-party data promos in rich text (Quantitative Brokers roll charts): links into an
    // external app laid out in nested tables; not part of the showcase
    element.querySelectorAll('.dbx-richtext').forEach((rt) => {
      if (rt.querySelector('a[href*="rolltracker.quantitativebrokers.com"]') && /roll charts/i.test(rt.textContent)) rt.remove();
    });
    // tables inside table cells (layout grids): keep their content, drop the inner table
    element.querySelectorAll('table table').forEach((inner) => {
      const box = document.createElement('div');
      inner.querySelectorAll('td, th').forEach((c) => box.append(...c.childNodes));
      inner.replaceWith(box);
    });
    element.querySelectorAll('table:not([data-eurex-block])').forEach((t) => t.setAttribute('data-eurex-table', ''));
    element.querySelectorAll('table[data-eurex-block]').forEach((t) => t.removeAttribute('data-eurex-block'));
    // the breadcrumb's "..." overflow item
    element.querySelectorAll('.breadcrumb-brick__item.hidden').forEach((li) => li.remove());
    return;
  }
  if (hookName === 'afterTransform') {
    element.querySelectorAll('table[data-eurex-table]').forEach((t) => {
      if (t.parentElement && t.parentElement.closest('table')) return;
      const b = isContactTable(t) ? contactCards(document, t) : tableBlock(document, t);
      t.replaceWith(b || '');
    });
    richHeadings(document, element);
    element.querySelectorAll('a[href]').forEach((a) => {
      if (a.hasAttribute('data-eurex-source')) a.removeAttribute('data-eurex-source');
      else a.setAttribute('href', twinHref(rewriteHref(repairHref(a.getAttribute('href'), a.textContent)), payload.params?.lang));
    });
    // section breaks with nothing between them (parsers that open and close their own section)
    const walker = document.createTreeWalker(element, 5 /* elements + text */);
    let seen = true; // nothing before the first break either
    const drop = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1 && n.tagName === 'HR') { if (seen) drop.push(n); seen = true; }
      else if ((n.nodeType === 3 && n.textContent.trim()) || (n.nodeType === 1 && /^(IMG|PICTURE|TABLE)$/.test(n.tagName))) seen = false;
    }
    drop.forEach((n) => n.remove());
    finishPage(document, element, altLanguage(document.documentElement.getAttribute('lang'), payload.params?.originalURL));
    // links without text or image (download icons repeated next to a named link) have no name
    element.querySelectorAll('a').forEach((a) => {
      if (!txt(a) && !a.querySelector('img, picture')) a.remove();
    });
    // empty paragraphs left by the rich text editor
    element.querySelectorAll('p').forEach((p) => { if (!txt(p) && !p.querySelector('img, picture')) p.remove(); });
  }
}

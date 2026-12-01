/**
 * Pages the showcase keeps on www on purpose (order 76): the nav and footer link them on
 * www.deutsche-boerse.com and www.eurex.com, and the readiness check reports those links OK.
 * A www link that is neither on the showcase nor here is a WARN, so a new one shows up.
 * Built from the live nav and footer of both brands on 1 Dec 2026 (group index 363 pages, Eurex
 * 167). Paths in the showcase's form (showcasePath). Unit tests: test/smoke-kept-on-www.test.mjs.
 */
export const KEPT_ON_WWW = {
  group: [
    {
      reason: 'the regulatory news hub (EQS distribution, legally binding on www)',
      paths: ['/dbg-de/media/reg', '/dbg-en/media/reg'],
    },
  ],
  eurex: [
    {
      reason: 'product and repo pages whose content is live data from Eurex systems',
      paths: [
        '/ex-en/markets/equ/fut', '/ex-en/markets/did/ssdf', '/ex-en/markets/fx/indicative-us-closing-prices',
        '/ex-en/markets/eurex-repo/special-repo', '/ex-en/markets/eurex-repo/gc-repo', '/ex-en/markets/eurex-repo/gcpooling',
      ],
    },
    {
      reason: 'operational information maintained in Eurex systems: calendars, newsboards, participant lists, releases, service status',
      paths: [
        '/ex-en/trade/production-newsboard', '/ex-en/trade/trading-calendar',
        '/ex-en/trade/trading-calendar/trading-calendar-archive', '/ex-en/trade/trading-calendar/indicative-trading-calendars',
        '/ex-en/trade/trading-calendar/simulation-calendar', '/ex-en/trade/participant-lists/exchange-participants',
        '/ex-en/trade/participant-lists/market-data-vendors', '/ex-en/trade/participant-lists/sponsored-access-provider',
        '/ex-en/support/initiatives/cross-project-calendar', '/ex-en/support/initiatives/t7release15-0',
        '/ex-en/support/initiatives/t7release14-1', '/ex-en/support/initiatives/t7-release-14-0',
        '/ex-en/support/information-channels/service-status', '/ex-en/support/information-channels/implementation-news',
        '/ex-en/support/information-channels/t7-weekend-maintenance-activity-overview', '/ex-en/support/f7/implementation-news',
      ],
    },
    {
      reason: 'interactive calculators and trading tools',
      paths: [
        '/ex-en/trade/trading-tools/strategy-master', '/ex-en/trade/trading-tools/trf-calculator',
        '/ex-en/trade/trading-tools/variancecalculator', '/ex-en/trade/margin-calculators/eurexotc-clear-prisma-margin-calculator',
      ],
    },
    {
      reason: 'statistics and lists of daily files for download',
      paths: [
        '/ex-en/data/statistics/market-statistics-online', '/ex-en/data/statistics/trading-statistics',
        '/ex-en/data/statistics/monthly-statistics', '/ex-en/data/statistics/repo-statistics',
        '/ex-en/data/statistics/snapshot-summary-report', '/ex-en/data/trading-files',
        '/ex-en/data/trading-files/product-information', '/ex-en/data/trading-files/t7-entry-service-parameters',
        '/ex-en/data/trading-files/efs', '/ex-en/data/trading-files/efpf', '/ex-en/data/trading-files/efpi',
        '/ex-en/data/trading-files/com-instruments', '/ex-en/data/trading-files/total-return-futures-conversion-parameters',
        '/ex-en/data/trading-files/product-and-price-report', '/ex-en/data/trading-files/variance-futures-conversion-parameters',
        '/ex-en/data/trading-files/suspension-reports', '/ex-en/data/trading-files/position-limits',
        '/ex-en/data/trading-files/rdf-files', '/ex-en/data/clearing-files',
        '/ex-en/data/clearing-files/notified-deliverable-bonds-conversion-factors', '/ex-en/data/clearing-files/risk-parameters',
        '/ex-en/data/clearing-files/securities-margin-groups-and-classes', '/ex-en/data/clearing-files/haircut-and-adjusted-exchange-rate',
        '/ex-en/data/automatic-file-downloads',
      ],
    },
    {
      reason: "the entry to Eurex Clearing's own site",
      paths: ['/ex-en/clear'],
    },
    {
      reason: 'published lists with legal effect: corporate actions, DID adjustments, sanctions',
      paths: [
        '/ex-en/rules-regs/corporate-actions/corporate-action-information', '/ex-en/rules-regs/corporate-actions/did-adjustments',
        '/ex-en/rules-regs/sanctions/publication-of-sanctions',
      ],
    },
    {
      reason: 'forms and subscriptions (they send data to Eurex)',
      paths: [
        '/ex-en/find/newsletter-subscription', '/ex-en/find/circulars-newsflashes-subscription',
        '/ex-en/find/subscriptions', '/ex-en/find/news-center/publications',
      ],
    },
    {
      reason: 'legal pages, authoritative on www',
      paths: ['/ex-en/disclaimer', '/ex-en/privacy-notice', '/ex-en/imprint', '/ex-en/sitemap'],
    },
  ],
};

/** every kept path of both brands */
export const keptPaths = () => new Set(Object.values(KEPT_ON_WWW).flat().flatMap((g) => g.paths));

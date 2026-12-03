# Quality sweep of the Eurex pages added since orders 120 and 150 (order 181, 3 Dec 2026)

## Which pages

The last Eurex sweeps were order 120 (the English pages, 2 Dec) and order 150 (the 156 German pages,
main 48a6775). The pages never swept are the Eurex query index's pages (488: 311 ex-en, 177 ex-de)
that the Eurex importer's `IMPORTED` list did not hold at 48a6775 and holds on main (160, orders
160 to 174), plus the four pages published under a `PATH_ALIASES` target added since 48a6775 (T7
Release 14.0, RRS 1.1, T7 Release 13.1, TSL enhancements): **164 pages, 143 ex-en and 21 ex-de**.
The other 324 index pages (168 ex-en, 156 ex-de) are those of the two earlier sweeps: the
`IMPORTED` pages at 48a6775 and the landing pages of the first orders, which the list never held.
The next sweep can take the difference against the list at the end of this file.

## Method

Per page on aem.live (main--dbg-eurex--moved-permanently.aem.live), one at a time, the showcase
notice acknowledged: Lighthouse 13.7.0 mobile (one run; performance, accessibility, best practices;
SEO left out, the demo hosts send noindex) and axe-core 4.14.1 (WCAG 2.0/2.1 A and AA, 2.2 AA and
best-practice rules) at 390 and at 1280.

## Spread

| Category (164 pages) | 100 | 90-99 | below 90 |
|---|---|---|---|
| Performance | 142 | 22 | 0 |
| Accessibility | 164 | 0 | 0 |
| Best practices | 164 | 0 | 0 |

axe: no violation of any impact on any of the 164 pages at either width. Largest layout shift 0.04
(/ex-en/disclaimer), largest total blocking time 216 ms, largest LCP 2.2 s (simulated, slow 4G).

No page is below 90 (the lowest is 96), so no page is a finding.

## The pages at 90-99, by cause

Largest contentful paint 1.6-2.2 s (10 pages): the largest paint is the intro paragraph or a list
item (one picture, on Repo statistics).

| Page | Performance | LCP | TBT | CLS |
|---|---|---|---|---|
| /ex-en/data/statistics/repo-statistics | 99 | 1.58 s | 83 ms | 0.001 |
| /ex-en/find/tc/products/stoxx | 99 | 1.98 s | 21 ms | 0.001 |
| /ex-en/markets/idx/stx/market-on-close | 99 | 1.97 s | 21 ms | 0.003 |
| /ex-en/markets/int/financing-of-futures-ctds | 99 | 2.12 s | 12 ms | 0.003 |
| /ex-en/markets/int/long-term-interest-rates/fix | 99 | 1.97 s | 13 ms | 0.006 |
| /ex-en/markets/int/long-term-interest-rates/fix-opt | 99 | 1.80 s | 71 ms | 0.006 |
| /ex-en/markets/int/mon/euribor-derivatives | 99 | 1.98 s | 0 ms | 0.01 |
| /ex-en/markets/int/mon/saron-futures | 99 | 1.98 s | 9 ms | 0.006 |
| /ex-en/markets/vol/vstoxx/vstoxx-futures-and-options | 99 | 1.96 s | 20 ms | 0.002 |
| /ex-en/support/initiatives/archive/member-section-release-2-8 | 99 | 2.19 s | 11 ms | 0.007 |

Total blocking time 96-216 ms in the one sweep run (12 pages): no common cause (accordions on
some, tabs or cards on others, documents of 3-22 KB). The two lowest, re-measured (median of 3,
nothing else running), score 100: /ex-en/rules-regs/regulations/ibor-reform/faq 100 (TBT 36 ms),
/ex-en/support/initiatives/archive/member-section-release-may2023 100 (TBT 25 ms). Run-to-run
variation, not a finding.

| Page | Performance | LCP | TBT | CLS |
|---|---|---|---|---|
| /ex-en/markets/idx/msci/esg | 99 | 0.90 s | 96 ms | 0.003 |
| /ex-en/markets/idx/stx/stoxx-europe-600/products | 99 | 0.90 s | 107 ms | 0.01 |
| /ex-en/markets/idx/trf/trf-products | 99 | 0.91 s | 106 ms | 0.005 |
| /ex-en/rules-regs/regulations/ibor-reform/faq | 96 | 0.90 s | 216 ms | 0.005 |
| /ex-en/support/initiatives/archive/member-section-release-2-9 | 98 | 1.28 s | 177 ms | 0.007 |
| /ex-en/support/initiatives/archive/member-section-release-may2023 | 97 | 0.90 s | 186 ms | 0.007 |
| /ex-en/support/initiatives/archive/t7-release-9-1 | 98 | 1.28 s | 176 ms | 0.003 |
| /ex-en/support/initiatives/archive/t7-release11-0 | 99 | 0.90 s | 122 ms | 0.003 |
| /ex-en/support/initiatives/archive/t7release71 | 99 | 0.90 s | 110 ms | 0.003 |
| /ex-en/support/initiatives/archive/t7release80 | 99 | 0.91 s | 96 ms | 0.003 |
| /ex-en/support/initiatives/archive/t7release90 | 98 | 0.90 s | 151 ms | 0.003 |
| /ex-en/support/initiatives/archive/transaction-size-limits-tsl-enhancements | 99 | 0.91 s | 137 ms | 0.009 |

None of these is below 95; no performance fix was made.

## Found beyond the scores: www's German placeholder alt

Repo statistics' largest paint is a chart whose alt is "Dies ist ein eingebettetes Bild" ("This is an
embedded image"), www's placeholder in German, on an English page. Neither Lighthouse nor axe flags
an alt that is present, so the scores stay at 100. The importer's placeholder rule (order 169) knew
only the English wording. Across all Eurex documents (not only the swept ones) it stood in 11
places on nine English pages, for nine pictures; no German page has it.

Fixed through the importer (main, test/eurex-image-alt-181.test.mjs): the German wording counts as a
placeholder, and the nine pictures (all informative: diagrams, charts, tables) get their words in
`IMAGE_ALTS`. The nine documents got the same alts by the importer's `imageAlt` rule; nothing else
in them changed.

| Page | Pictures |
|---|---|
| /ex-en/trade/market-models | execution mechanisms by transparency level |
| /ex-en/trade/trading-hours | trading phases and hours |
| /ex-en/trade/trading-hours/trading-phases | trading phases and hours |
| /ex-en/trade/trading-hours/thx | 2018 trading hours extension |
| /ex-en/find/asia-markets-hub | 2018 trading hours extension |
| /ex-en/trade/eurex-t7-entry-services/flex-trades | FLEX trading process |
| /ex-en/data/statistics/repo-statistics | Repo volumes per month; October figures and GC Pooling indices |
| /ex-en/find/about-us | corporate structure |
| /ex-en/support/emergencies-and-safeguards/volatility-interruption-functionality | static volatility thresholds; volatility interruption ranges |

Note for later imports: `IMAGE_ALTS` holds one text per picture, not per language; a German page
with the same picture and the placeholder would get the English words.

No other finding needs the Eurex importer, a block, Eurex CSS or a document change.

## Swept paths (164)

- /ex-de/datenschutz
- /ex-de/disclaimer
- /ex-de/handel/margin-calculators/eurexotc-clear-prisma-margin-calculator/cloud-prisma-margin-estimator
- /ex-de/handel/margin-calculators/eurexotc-clear-prisma-margin-calculator/prisma-online-margin-calculator
- /ex-de/impressum
- /ex-de/maerkte/idx/stx/blc
- /ex-de/maerkte/idx/stx/bmc
- /ex-de/maerkte/idx/stx/esf
- /ex-de/maerkte/idx/stx/esg
- /ex-de/maerkte/idx/stx/eso
- /ex-de/maerkte/idx/stx/select
- /ex-de/maerkte/idx/stx/sif
- /ex-de/maerkte/idx/stx/sio
- /ex-de/maerkte/int/fix-opt/staatsanleihen
- /ex-de/maerkte/int/fix/staatsanleihen
- /ex-de/maerkte/int/mon/estr
- /ex-de/maerkte/int/mon/euribor
- /ex-de/maerkte/vol/vstoxx/vstoxx-futures-und-optionen
- /ex-de/ressourcen/ueber-uns/das-unternehmen/die-boerse
- /ex-de/ressourcen/ueber-uns/das-unternehmen/organisationsstruktur
- /ex-de/ressourcen/ueber-uns/wichtiger-warnhinweis
- /ex-en/data/automatic-file-downloads
- /ex-en/data/clearing-files
- /ex-en/data/clearing-files/notified-deliverable-bonds-conversion-factors
- /ex-en/data/clearing-files/risk-parameters
- /ex-en/data/statistics/market-statistics-online
- /ex-en/data/statistics/repo-statistics
- /ex-en/data/trading-files
- /ex-en/data/trading-files/position-limits
- /ex-en/data/trading-files/product-information
- /ex-en/disclaimer
- /ex-en/find/about-us/eurex-repo/eurex-repo-regulatory-disclosures
- /ex-en/find/about-us/eurex-repo/eurex-repo-remuneration
- /ex-en/find/tc/products
- /ex-en/find/tc/products/credit
- /ex-en/find/tc/products/dailyoptions
- /ex-en/find/tc/products/dax
- /ex-en/find/tc/products/ltir
- /ex-en/find/tc/products/msci
- /ex-en/find/tc/products/stoxx
- /ex-en/imprint
- /ex-en/markets/did/ssdf
- /ex-en/markets/equ/equ-opt/options
- /ex-en/markets/equ/equity-trf/etrf
- /ex-en/markets/equ/fut
- /ex-en/markets/eurex-repo/buyside-services/select-finance
- /ex-en/markets/eurex-repo/buyside-services/select-invest
- /ex-en/markets/eurex-repo/gc-repo
- /ex-en/markets/eurex-repo/gcpooling
- /ex-en/markets/eurex-repo/special-repo
- /ex-en/markets/fx/indicative-us-closing-prices
- /ex-en/markets/fx/portfolio-margining
- /ex-en/markets/fx/the-best-of-both-worlds-in-fx
- /ex-en/markets/idx/country/six
- /ex-en/markets/idx/country/vse
- /ex-en/markets/idx/equity-index-esg/product-overview
- /ex-en/markets/idx/ftse/ftse-100
- /ex-en/markets/idx/ftse/ftse-all-world
- /ex-en/markets/idx/ftse/ftse-epra
- /ex-en/markets/idx/ftse/ftse-partnership
- /ex-en/markets/idx/micro-product-suite/educational-video-series-by-tariq-dennison
- /ex-en/markets/idx/mini-dax/broker-list
- /ex-en/markets/idx/msci/country
- /ex-en/markets/idx/msci/esg
- /ex-en/markets/idx/msci/factor
- /ex-en/markets/idx/msci/regional
- /ex-en/markets/idx/msci/sector
- /ex-en/markets/idx/stx/esg
- /ex-en/markets/idx/stx/market-on-close
- /ex-en/markets/idx/stx/sectors
- /ex-en/markets/idx/stx/sectors/esf
- /ex-en/markets/idx/stx/sectors/eso
- /ex-en/markets/idx/stx/sectors/sif
- /ex-en/markets/idx/stx/sectors/sio
- /ex-en/markets/idx/stx/select
- /ex-en/markets/idx/stx/stoxx-europe-600
- /ex-en/markets/idx/stx/stoxx-europe-600/products
- /ex-en/markets/idx/stx/stoxx-us
- /ex-en/markets/idx/trf/focus-day-on-funding-and-futurization-sessions
- /ex-en/markets/idx/trf/focus-day-on-futurization-sessions
- /ex-en/markets/idx/trf/trf-products
- /ex-en/markets/int/credit-index-futures/products
- /ex-en/markets/int/financing-of-futures-ctds
- /ex-en/markets/int/long-term-interest-rates/fix
- /ex-en/markets/int/long-term-interest-rates/fix-opt
- /ex-en/markets/int/long-term-interest-rates/fix/government-bonds
- /ex-en/markets/int/mon/3m-euro-str-futures/estr
- /ex-en/markets/int/mon/euribor-derivatives
- /ex-en/markets/int/mon/euribor-derivatives/euribor
- /ex-en/markets/int/mon/focus-day
- /ex-en/markets/int/mon/saron-futures
- /ex-en/markets/vol/macro-events
- /ex-en/markets/vol/vstoxx/vstoxx-focus
- /ex-en/markets/vol/vstoxx/vstoxx-futures-and-options
- /ex-en/privacy-notice
- /ex-en/rules-regs/corporate-actions/did-adjustments
- /ex-en/rules-regs/regulations/ibor-reform/faq
- /ex-en/rules-regs/regulations/mifid-mifir/dea-dma
- /ex-en/rules-regs/regulations/mifid-mifir/post-trade-transparency
- /ex-en/rules-regs/sanctions/publication-of-sanctions
- /ex-en/support/information-channels/t7-weekend-maintenance-activity-overview
- /ex-en/support/initiatives/archive/annual-eurex-deutschland-trading-participant-due-diligence
- /ex-en/support/initiatives/archive/equity-basket-total-return-futures
- /ex-en/support/initiatives/archive/eurex-buy-side-trading-disclosure
- /ex-en/support/initiatives/archive/euro-stoxx-50-total-return-futures-transition-to-str-flat
- /ex-en/support/initiatives/archive/mandatory-interface-encryption
- /ex-en/support/initiatives/archive/member-section-release-2-0
- /ex-en/support/initiatives/archive/member-section-release-2-3
- /ex-en/support/initiatives/archive/member-section-release-2-7
- /ex-en/support/initiatives/archive/member-section-release-2-8
- /ex-en/support/initiatives/archive/member-section-release-2-9
- /ex-en/support/initiatives/archive/member-section-release-april2023
- /ex-en/support/initiatives/archive/member-section-release-december2022
- /ex-en/support/initiatives/archive/member-section-release-december2023
- /ex-en/support/initiatives/archive/member-section-release-february2024
- /ex-en/support/initiatives/archive/member-section-release-june2023
- /ex-en/support/initiatives/archive/member-section-release-march2023
- /ex-en/support/initiatives/archive/member-section-release-march2024
- /ex-en/support/initiatives/archive/member-section-release-may2023
- /ex-en/support/initiatives/archive/member-section-release-october2023
- /ex-en/support/initiatives/archive/member-section-release-september2023
- /ex-en/support/initiatives/archive/new-market-data-and-order-entry-switches
- /ex-en/support/initiatives/archive/next-generation-etd-contracts
- /ex-en/support/initiatives/archive/passive-liquidity-protection
- /ex-en/support/initiatives/archive/regulatory-reporting-solution-rrs-1-1-for-non-mifir-firms
- /ex-en/support/initiatives/archive/release7
- /ex-en/support/initiatives/archive/release71
- /ex-en/support/initiatives/archive/release8
- /ex-en/support/initiatives/archive/self-match-prevention
- /ex-en/support/initiatives/archive/short-code-algo-id-upload-gui
- /ex-en/support/initiatives/archive/t7-gui-launcher
- /ex-en/support/initiatives/archive/t7-market-on-close
- /ex-en/support/initiatives/archive/t7-release-10-0
- /ex-en/support/initiatives/archive/t7-release-10-1
- /ex-en/support/initiatives/archive/t7-release-11-1
- /ex-en/support/initiatives/archive/t7-release-13-1
- /ex-en/support/initiatives/archive/t7-release-8-1
- /ex-en/support/initiatives/archive/t7-release-9-1
- /ex-en/support/initiatives/archive/t7-release11-0
- /ex-en/support/initiatives/archive/t7-release13
- /ex-en/support/initiatives/archive/t7release120
- /ex-en/support/initiatives/archive/t7release121
- /ex-en/support/initiatives/archive/t7release70
- /ex-en/support/initiatives/archive/t7release71
- /ex-en/support/initiatives/archive/t7release80
- /ex-en/support/initiatives/archive/t7release90
- /ex-en/support/initiatives/archive/trading-hour-extension
- /ex-en/support/initiatives/archive/transaction-size-limits-tsl-enhancements
- /ex-en/support/initiatives/cross-project-calendar
- /ex-en/support/initiatives/initiatives-lifecycle
- /ex-en/support/initiatives/t7-release-14-0
- /ex-en/support/initiatives/t7release14-1
- /ex-en/support/initiatives/t7release15-0
- /ex-en/technology/connecting-to-the-exchange
- /ex-en/technology/simulation-calendar
- /ex-en/trade/margin-calculators/eurexotc-clear-prisma-margin-calculator
- /ex-en/trade/participant-lists/market-data-vendors
- /ex-en/trade/participant-lists/sponsored-access-provider
- /ex-en/trade/trading-calendar/indicative-trading-calendars
- /ex-en/trade/trading-calendar/simulation-calendar
- /ex-en/trade/trading-hours/thx
- /ex-en/trade/trading-tools/strategy-master
- /ex-en/trade/trading-tools/trf-calculator
- /ex-en/trade/trading-tools/variancecalculator

# Quality sweep of the group pages added or changed since order 175 (order 186, 3 Dec 2026)

The pages of orders 176 (30) and 178 (30), the 13 new pages of order 182 and its 6 documents with the lead fix (Time Services DE, Adressen, Addresses, Reports, Statements, Policies & Guidelines DE and EN, Disclaimer EN), and the 28 Supervisory Board CVs order 171b retitled (its importer change was committed at 10:07 UTC, during the order 175 sweep, so they were measured again): 106 pages, one counted in two orders. Per page on aem.live, one at a time, 16:10-16:45 UTC: Lighthouse 13.6.0 mobile (one run; performance, accessibility, best practices) and axe-core 4.14.1 at 1280 and 390. Nothing else ran on the machine meanwhile (the noise of order 175).

## Spread

| Category | 100 | 90-99 | below 90 |
|---|---|---|---|
| Performance | 15 | 91 | 0 |
| Accessibility | 106 | 0 | 0 |
| Best practices | 106 | 0 | 0 |

axe: no violation of any impact on any page at either width. Lowest performance 91 (/dbg-de/investor-relations/corporate-governance/cv-greie: total blocking time 323 ms in that run).

## Below 90

None, so nothing was re-measured and nothing needs a fix in CSS, blocks or the Worker, nor in the group importer or a document. Lighthouse marks the largest paint on 22 pages (10 bond documents, 7 board CVs, 4 PS technology pages, 1 bond page): 2.5-3.0 s, just over its 2.5 s line, on pages that score 93-97; on the CVs it is the portrait, as in order 175.

## Pages

| Page | Order | Performance | Accessibility | Best practices | axe violations |
|---|---|---|---|---|---|
| /dbg-de/investor-relations/aktie-und-anleihen/anleihebedingungen-de000a5gs529 | 178 | 99 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-achim-karle | 171b CV | 100 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-barbara-lambert | 171b CV | 100 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-carsten-schaefer | 171b CV | 97 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-charles-stonehill | 171b CV | 99 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-clara-christina-streit | 171b CV | 99 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-claudia-nemat | 171b CV | 100 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-gottschling | 171b CV | 98 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-greenwood | 171b CV | 96 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-greie | 171b CV | 91 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-kozmiensky | 171b CV | 97 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-markus-beck | 171b CV | 99 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-mueller | 171b CV | 97 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-tan | 171b CV | 97 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/cv-wohak | 171b CV | 98 | 100 | 100 | 0 |
| /dbg-de/investor-relations/corporate-governance/vorstand-overview/vorstand/vorstand-verguetungsbericht | 176 | 100 | 100 | 100 | 0 |
| /dbg-de/investor-relations/finanzberichte/annual-thirteen | 176 | 98 | 100 | 100 | 0 |
| /dbg-de/investor-relations/finanzberichte/annual-twelve | 176 | 99 | 100 | 100 | 0 |
| /dbg-de/investor-relations/finanzberichte/geschaeftsbericht-2021 | 176 | 100 | 100 | 100 | 0 |
| /dbg-de/investor-relations/finanzberichte/unternehmensbericht-2017 | 176 | 99 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-m7/ps-m7-auction | 178 | 97 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-cee-stock-exchange-group-anbindung | 178 | 99 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-eurex-anbindung | 178 | 99 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-extranet-services | 178 | 97 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-six-repo-anbindung | 178 | 97 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-six-swiss-exchange-anbindung | 178 | 92 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-time-services | 178 | 97 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-tradegate-exchange-anbindung | 178 | 98 | 100 | 100 | 0 |
| /dbg-de/maerkte-services/ps-technologie/ps-7-market-technology/ps-n7/ps-connectivity-services-xetra-anbindung | 178 | 95 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/kontakt/adressen | 182 lead fix | 98 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/nachhaltigkeit/nachhaltigkeitsstrategie/mitarbeitende | 176 | 99 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/nachhaltigkeit/nachhaltigkeitsstrategie/stakeholder-engagement | 176 | 99 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/nachhaltigkeit/nachhaltigkeitsstrategie/sustainability-related-business | 176 | 100 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/nachhaltigkeit/nachhaltigkeitsstrategie/unternehmerisches-handeln | 176 | 97 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/nachhaltigkeit/reports-statements-policies-guidelines | 182 lead fix | 99 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/regulierung/list-of-public-authorities-and-associations | 176 | 97 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/regulierung/publikationen/studien | 176 | 99 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/regulierung/publikationen/white-paper | 176 | 100 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/regulierung/regulation-df/reg-digitaler-euro | 176 | 99 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/regulierung/regulation-df/reg-new-technologies-dlt | 176 | 100 | 100 | 100 | 0 |
| /dbg-de/ueber-uns/regulierung/regulation-post-trading/t-1-settlement-zyklus | 176 | 100 | 100 | 100 | 0 |
| /dbg-en/about-us/contact/addresses | 182 lead fix | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/regulation/list-of-public-authorities-and-associations | 176 | 96 | 100 | 100 | 0 |
| /dbg-en/about-us/regulation/publications/studies | 176 | 98 | 100 | 100 | 0 |
| /dbg-en/about-us/regulation/publications/white-papers | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/regulation/regulation-df/dlt-blockchain | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/regulation/regulation-df/reg-digital-euro | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/regulation/regulation-post-trading/t-1-settlement-cycle | 176 | 98 | 100 | 100 | 0 |
| /dbg-en/about-us/sustainability/reports-statements-policies-guidelines | 182 lead fix | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/sustainability/sustainability-strategy/employees | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/sustainability/sustainability-strategy/entrepreneurial-action | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/sustainability/sustainability-strategy/stakeholder-engagement | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/about-us/sustainability/sustainability-strategy/sustainability-related-business | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-achim-karle | 171b CV | 98 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-barbara-lambert | 171b CV | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-carsten-schaefer | 171b CV | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-charles-stonehill | 171b CV | 95 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-clara-christina-streit | 171b CV | 94 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-claudia-nemat | 171b CV | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-gottschling | 171b CV | 98 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-greenwood | 171b CV | 98 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-greie | 171b CV | 98 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-kozmiensky | 171b CV | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-markus-beck | 171b CV | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-mueller | 171b CV | 98 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-tan | 171b CV | 94 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/cv-wohak | 171b CV | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/corporate-governance/executive-board-overview/executive-board/remuneration-report | 176 | 100 | 100 | 100 | 0 |
| /dbg-en/investor-relations/financial-reports/annual-report-2017 | 176 | 100 | 100 | 100 | 0 |
| /dbg-en/investor-relations/financial-reports/annual-report-2018 | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/financial-reports/annual-report-2019 | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/financial-reports/annual-report-2020 | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/financial-reports/annual-report-2021 | 176 | 100 | 100 | 100 | 0 |
| /dbg-en/investor-relations/financial-reports/annual-thirteen | 176 | 98 | 100 | 100 | 0 |
| /dbg-en/investor-relations/financial-reports/annual-twelve | 176 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/de000a2lqj75 | 178 | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/final-terms-de000a460qr6 | 182 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/final-terms-de000a5gs5n4 | 182 | 100 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a289n78 | 178 | 95 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a351zr8 | 178 | 95 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a351zs6 | 182 | 96 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a351zt4 | 182 | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a3h2465 | 182 | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a3mqqv5 | 182 | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a3mqxz2 | 182 | 94 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a460qr6 | 182 | 96 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a5gs529 | 178 | 97 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/master-data-de000a5gs5n4 | 182 | 93 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/prospectus-de000a289n78 | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/prospectus-de000a2lqj75 | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/prospectus-de000a351zr8 | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/prospectus-de000a351zs6 | 182 | 100 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/prospectus-de000a351zt4 | 182 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/prospectus-de000a3mqqv5 | 182 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/prospectus-de000a3mqxz2 | 182 | 99 | 100 | 100 | 0 |
| /dbg-en/investor-relations/share-and-bonds/terms-and-conditions-de000a5gs529 | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-m7/ps-m7-auction | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-cee-stock-exchange-group-connectivity | 178 | 100 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-eurex-connectivity | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-extranet-services | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-six-repo-connectivity | 178 | 96 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-six-swiss-exchange-connectivity | 178 | 97 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-time-services | 178 | 96 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-tradegate-exchange-connectivity | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/markets-services/ps-technology/ps-7-market-technology/ps-n7/ps-connectivity-services-xetra-connectivity | 178 | 99 | 100 | 100 | 0 |
| /dbg-en/meta/disclaimer | 182 lead fix | 96 | 100 | 100 | 0 |

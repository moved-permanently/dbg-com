/* eslint-disable */
/*
 * The page template of the dbg importer (mirrored in page-templates.json by dev/build-data.mjs):
 * blocks in claim order, each with the CSS selectors of its www elements.
 */
export default {
  name: 'dbg-page',
  description: 'www.deutsche-boerse.com pages (dbg-de, dbg-en) in the content model of the showcase',
  urls: [],
  blocks: [
    { name: 'breadcrumb', instances: ['div.breadcrumb'] },
    { name: 'sub-navigation', instances: ['div.sub-navi--outer'] },
    // tabs first: a page-tab panel holds headline and profiles the tabs parser builds itself
    // tabs in running text (IMS Index: below its paragraphs) go with their text (default, flow)
    { name: 'tabs', instances: ['[data-module="pe14-tabs"]:not(.detailText [data-module="pe14-tabs"])'] },
    // search lists of their own: the glossary terms, a media library album (Mediathek Audio)
    { name: 'glossary', instances: ['[data-module="m15-search-list"]:has(form[action*="-article/"])'] },
    { name: 'media-album', instances: ['[data-module="pe15-media-lightbox"]:has(.media-lib-album-header)'] },
    // other search lists fed from systems on www (media releases, IR announcements): lib/lists.js
    { name: 'search-list', instances: ['[data-module="m15-search-list"]:not(:has(form[action*="-article/"])):not(:has([data-module="pe15-media-lightbox"]))'] },
    { name: 'profile', instances: ['.contact-big-teaser'] },
    // contact tiles in running text go with the text (default flow): Hotlines
    { name: 'contact-grid', instances: ['.grid-item:has(> .contact-block.normal-contact):not(.detailText .grid-item)'] },
    { name: 'financial-calendar', instances: ['[data-module="app02-calendar-app"]'] },
    // www's image map without the dynamic wrapper and without areas (the annual report 2021's
    // chapter banners, order 176): a picture
    { name: 'image-map', instances: ['.dynamic-image-map:has(img[data-areas])', '.gridMaxCol:has(> img.init-jquery-imagemap)'] },
    // a text teaser inside a heading collection (the annual report 2021's key-figure tables of
    // pictures, order 176) is text of the page; the 25-year page's teasers stand beside it (teaser-grid)
    { name: 'default', instances: ['.dbg-headline-container', '.eurex-document-teaser-container:not(:has(.teaser-lightbox))', '.job-offers-text-teaser-collection .teaser-innerContent'] },
    { name: 'lightbox-image', instances: ['.eurex-document-teaser-container:has(.teaser-lightbox)'] },
    // teaser boxes in running text go with it (flow); this takes the rows of their own
    { name: 'embedded-teaser', instances: ['.teaserBox.box:not(.furtherInformation):has(.teaser-content)'] },
    { name: 'press-teaser', instances: ['.dbg-half-content-row.first-half:has([data-module="m08-iframe-media"])'] },
    { name: 'embed', instances: ['.dbg-grid-container > .iframe-container[data-module="responsive-IFrame"]', '.dbg-grid-container > .M08_iframe', '.htmlBox:has(iframe)'] },
    { name: 'career-search', instances: ['.teaser-with-background-image.job-portal-background'] },
    { name: 'teaser-background', instances: ['.teaser-with-background-image'] },
    { name: 'values-brands', instances: ['.dbg-half-content-row.first-half:has(.icon-collection)'] },
    { name: 'accordion', instances: ['.accordion-navigation-container'] },
    { name: 'further-information', instances: ['.furtherInformation-outer-container', '.teaserBox.furtherInformation', 'section.dbg-footer-before-content-section > .teaserSpecial'] },
    { name: 'video', instances: ['.teaser-media-container:has(video[src])'] },
    { name: 'news-list', instances: ['.row-one-slot:has(.outerList)'] },
    { name: 'teaser-grid', instances: ['.dbg-grid-container > div:has(> .teaser-content)'] },
    { name: 'news-slider', instances: ['.dbg-full-content-row:has(> div > .dbg-outer-content-container .dbg-slider-container)'] },
    // magazine collections, and the blog search list of News & Stories (Insights: its cards as static content)
    { name: 'cards', instances: ['.row-one-slot:has(.magazine-item)', '[data-module="m15-search-list-blog"]'] },
    { name: 'teaser', instances: ['.engagement-outer-container'] },
    { name: 'stage', instances: ['section.dbg-headline-content-section div.stage-module', '[data-module="m01-stage"]'] },
    { name: 'heading', instances: ['h2.row-slot-title', '.magazine-collection-title h2', '.job-offers-text-teaser-collection h2'] },
  ],
};

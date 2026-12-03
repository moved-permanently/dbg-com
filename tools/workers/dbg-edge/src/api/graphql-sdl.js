/**
 * The schema of /api/graphql in SDL (order 91), a module of its own without graphql-js (order 95):
 * GET /api/graphql/schema answers it without loading the engine, and graphql-schema.js builds the
 * executable schema from it. `@max` on an argument is the largest value a query may give (the
 * validation rules in graphql.js check it); a root field with a `limit` costs 1 plus its limit.
 */
export const SCHEMA_SDL = `"""The largest value of an argument; larger values are refused before anything runs."""
directive @max(value: Int!) on ARGUMENT_DEFINITION

"""Read-only access to the pages, news and instruments of the showcase."""
type Query {
  """Pages of the query indexes of both brands, newest first."""
  pages(
    brand: Brand
    lang: Lang
    """page, news, press release, circular, announcement (an IR notice: ad-hoc, voting rights, other regulatory; ranked after the editorial pages)"""
    type: String
    """words in title, description or path"""
    query: String
    limit: Int = 20 @max(value: 100)
    offset: Int = 0 @max(value: 10000)
  ): PageList
  """Full-text search over the pages of both brands, ranked as the site search (as /api/search; order 128)."""
  search(
    """the words to search for: 2 to 100 characters, at most 8 words"""
    q: String!
    """one brand; both when not given"""
    brand: Brand
    """the page language: pages in it first, a twin in the other language left out"""
    lang: Lang
    limit: Int = 10 @max(value: 50)
    offset: Int = 0 @max(value: 500)
  ): SearchResult
  """One page by its path (also a published page the query index does not list). A trailing slash names the folder's index page (/x/), without one the page /x. Its content costs 10 more."""
  page(path: String!): Page
  """The latest items of a news source (as /api/news)."""
  news(
    source: NewsSource = ALL
    lang: Lang = EN
    """at most 50 for ALL and FEEDS; up to 300 for the lists read across www's pages: DBG_AD_HOC, DBG_VOTING_RIGHTS, DBG_REGULATORY (the last 3 years), DBG_PRESS, EUREX_CIRCULARS, EUREX_NEWS (the last 12 months)"""
    limit: Int = 10 @max(value: 300)
    tag: String
  ): NewsList
  """The instrument search (as /api/instruments/search): words, an ISIN or a WKN, and filters."""
  instruments(
    query: String
    isin: String
    wkn: String
    type: [String!]
    issuer: [String!]
    underlying: [String!]
    currency: [String!]
    venue: [String!]
    """YYYY-MM-DD"""
    maturityFrom: String
    """YYYY-MM-DD"""
    maturityTo: String
    sort: InstrumentSort
    limit: Int = 20 @max(value: 100)
    offset: Int = 0 @max(value: 10000)
  ): InstrumentList
  """One instrument by ISIN or WKN."""
  instrument(isin: String, wkn: String): Instrument
}

type PageList {
  total: Int!
  items: [Page!]!
  meta: Meta
}

type Page {
  path: String!
  url: String!
  title: String
  description: String
  lang: Lang
  brand: Brand!
  type: String
  """last modified, ISO 8601"""
  date: String
  """the page's content, as /api/content answers it (only on page(path:), 10 more cost)"""
  content: PageContent
  """the page and its twin in the other language, from the group's or the Eurex language map (none without a twin), as /api/content's alternates"""
  alternates: [Alternate!]!
}

"""An hreflang alternate of a page (order 134): one language of a pair of twins."""
type Alternate {
  lang: Lang!
  """the page path on the group site"""
  path: String!
  """absolute on the group host"""
  url: String!
}

"""A page's content (as /api/content): metadata, sections, then items (default content and blocks) in order."""
type PageContent {
  title: String
  description: String
  """the page language (de, en), from the page or its language folder"""
  lang: String
  metadata: [Entry!]!
  sections: [Section!]!
  """default content and blocks of all sections, in order; each says its section"""
  items: [ContentItem!]!
}

type Entry {
  name: String!
  value: String!
}

type Section {
  index: Int!
  """section metadata (style and the like)"""
  metadata: [Entry!]!
}

type ContentItem {
  """the index of its section"""
  section: Int!
  """default (text, headings, images) or block"""
  kind: String!
  """the block name (null for default content)"""
  name: String
  variants: [String!]!
  """default content as sanitized HTML (text markup, links and images, absolute URLs); null for a block"""
  html: String
  """default content as plain text, one line per paragraph, heading or list item; null for a block"""
  text: String
  images: [Image!]!
  """a block's cells, row by row (empty for default content)"""
  cells: [Cell!]!
  """the block's structured form (order 116): items, links, accordion, tabs, table, news-feed or video; null for default content and blocks without a mapping"""
  form: String
  """items, links, accordion items and tabs of the structured form (empty otherwise)"""
  entries: [BlockEntry!]!
  """form table: header and rows"""
  table: BlockTable
  """form news-feed: the feed's source and options"""
  feed: BlockFeed
  """form video"""
  video: BlockVideo
  """form tabs: true when the next sections are the tabs' panels (one per tab, in order)"""
  panels: Boolean
  """form accordion: how many of the following items belong to the item's panel"""
  adopts: Int
}

"""One item of a block's structured form; fields that do not apply are null or empty."""
type BlockEntry {
  title: String
  """plain text without the title and the call to action"""
  text: String
  image: Image
  """a video slide's .mp4"""
  video: String
  """the title's link, else the call to action"""
  link: Link
  """every link of the item"""
  links: [Link!]!
  """a stage slide's options (blue, white, left, right)"""
  options: [String!]!
  """form links: the list level (0 = top)"""
  level: Int
  """form tabs: the current tab"""
  current: Boolean
  row: Int
  column: Int
}

type Link {
  href: String!
  label: String!
}

type BlockTable {
  """the first row when it is bold, else null"""
  header: [String!]
  rows: [[String!]!]!
}

type BlockFeed {
  source: String
  limit: Int
  tag: String
  """every authored row of the block as name and value"""
  options: [Entry!]!
}

type BlockVideo {
  src: String
  poster: Image
  title: String
}

type Cell {
  row: Int!
  column: Int!
  """sanitized HTML"""
  html: String!
  """plain text"""
  text: String!
  images: [Image!]!
}

type Image {
  """absolute, on the brand host"""
  src: String!
  alt: String!
  width: Int
  height: Int
}

type SearchResult {
  """how many pages match"""
  total: Int!
  items: [SearchHit!]!
  """the query indexes the answer was ranked from"""
  index: SearchIndexInfo
  meta: Meta
}

type SearchHit {
  path: String!
  """the page on its brand host"""
  url: String!
  title: String
  description: String
  brand: Brand!
  lang: Lang
  """the page's image (absolute), when the index has one"""
  image: String
  """page, news, press release, circular or announcement"""
  type: String
  """last modified, ISO 8601"""
  date: String
  """a page in the other language that has no twin in the asked one (ranked after)"""
  other: Boolean!
}

type SearchIndexInfo {
  """when the index was read"""
  asOf: String
  """how many pages it has"""
  pages: Int!
}

type NewsList {
  items: [NewsItem!]!
  """how many entries the source has (www's count); null when unknown (a tag filter, the feed imports)"""
  total: Int
  """entries exist beyond this answer: cut off by the limit, the 3-year cap or a source read only in part"""
  more: Boolean!
  meta: Meta
}

type NewsItem {
  source: NewsSource
  date: String
  time: String
  title: String!
  """the item on www"""
  url: String
  """the showcase's own copy of the item on the brand host, where it has one (else null)"""
  showcaseUrl: String
  """the IR lists: the topic chip of the item on www (Regulatory announcement, Ad-hoc-Meldung, …)"""
  topic: String
  """the IR lists: the teaser text under the title on www, plain text"""
  teaser: String
  tags: [String!]!
}

type InstrumentList {
  total: Int!
  estimated: Boolean!
  items: [Instrument!]!
  meta: Meta
}

type Instrument {
  isin: String!
  wkn: String
  symbol: String
  name: String!
  type: String
  issuer: String
  underlying: String
  currency: String
  venue: String
  maturity: String
  strike: Float
  segment: String
  """invented for the demo (QZ ISINs), not real reference data"""
  testData: Boolean!
}

"""Where the answer of the route came from (its meta)."""
type Meta {
  source: String
  asOf: String
  stale: Boolean
  mock: Boolean
  """the list was read only in part (a page of the source failed): what was read"""
  partial: Boolean
}

enum Brand {
  DBG
  EUREX
}

enum Lang {
  DE
  EN
}

enum NewsSource {
  ALL
  DBG_PRESS
  DBG_AD_HOC
  DBG_VOTING_RIGHTS
  DBG_REGULATORY
  EUREX_CIRCULARS
  EUREX_NEWS
  FEEDS
}

enum InstrumentSort {
  RELEVANCE
  NAME
  MATURITY
}
`;

export default SCHEMA_SDL;

/* eslint-disable */
/* the parsers of tools/importer/page-template.js, by block name */
import breadcrumb from './breadcrumb.js';
import subNavigation from './sub-navigation.js';
import stage from './stage.js';
import lightboxImage from './lightbox-image.js';
import cards from './cards.js';
import teaser from './teaser.js';
import newsSlider from './news-slider.js';
import defaultContent from './default.js';
import embed from './embed.js';
import pressTeaser from './press-teaser.js';
import valuesBrands from './values-brands.js';
import teaserBackground from './teaser-background.js';
import careerSearch from './career-search.js';
import newsList from './news-list.js';
import tabs from './tabs.js';
import teaserGrid from './teaser-grid.js';
import heading from './heading.js';
import accordion from './accordion.js';
import furtherInformation from './further-information.js';
import video from './video.js';
import financialCalendar from './financial-calendar.js';
import contactGrid from './contact-grid.js';
import profile from './profile.js';
import embeddedTeaser from './embedded-teaser.js';
import glossary from './glossary.js';
import mediaAlbum from './media-album.js';
import searchList from './search-list.js';
import imageMap from './image-map.js';

export default {
  breadcrumb,
  'embedded-teaser': embeddedTeaser,
  glossary,
  'media-album': mediaAlbum,
  'search-list': searchList,
  'image-map': imageMap,
  'sub-navigation': subNavigation,
  stage,
  'lightbox-image': lightboxImage,
  cards,
  teaser,
  'news-slider': newsSlider,
  default: defaultContent,
  embed,
  'press-teaser': pressTeaser,
  'values-brands': valuesBrands,
  'teaser-background': teaserBackground,
  'career-search': careerSearch,
  'news-list': newsList,
  tabs,
  'teaser-grid': teaserGrid,
  heading,
  accordion,
  'further-information': furtherInformation,
  video,
  'financial-calendar': financialCalendar,
  'contact-grid': contactGrid,
  profile,
};

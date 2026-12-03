import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageWidth, imageSize, largestCopies } from '../tools/importer/lib/media-copies.js';

// order 192: the importer keys its picture lookup (data/dbg-media.js) on www's picture number.
// The financial markets solutions references picture (2611452 / 2611454) is in DA twice: the
// 346 px copy another page shows and the 1280 px copy the references pages show. The lookup
// took the first file found (landing/, the small one), so a re-import brought the small picture
// back. For a picture number with several copies the lookup takes the largest (pixel width).

const png = (w, h) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
};
// a JPEG with an APP0 segment before its frame header (SOF0: height, then width)
const jpeg = (w, h) => {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03]);
  b.writeUInt16BE(h, 13); b.writeUInt16BE(w, 15);
  return b;
};
const gif = (w, h) => {
  const b = Buffer.alloc(10);
  b.write('GIF89a', 0, 'latin1'); b.writeUInt16LE(w, 6); b.writeUInt16LE(h, 8);
  return b;
};

test('imageWidth: the pixel width of a PNG, JPEG or GIF', () => {
  assert.equal(imageWidth(png(1280, 776)), 1280);
  assert.equal(imageWidth(png(346, 209)), 346);
  assert.equal(imageWidth(jpeg(1920, 1080)), 1920);
  assert.equal(imageWidth(gif(185, 138)), 185);
});

test('imageWidth: anything else (an SVG, a PDF, too short) has no width', () => {
  assert.equal(imageWidth(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), 0);
  assert.equal(imageWidth(Buffer.from('%PDF-1.7')), 0);
  assert.equal(imageWidth(Buffer.alloc(0)), 0);
  assert.equal(imageWidth(undefined), 0);
});

test('largestCopies: a picture number with several copies maps to the widest', () => {
  assert.deepEqual(largestCopies([
    { id: '2611452', path: '/media-da/media/landing/2611452-business-ares-en.png', width: 346 },
    { id: '2611452', path: '/media-da/media/static/2611452-business-ares-en.png', width: 1280 },
    { id: '5611568', path: '/media-da/media/article/5611568-social-days.jpg', width: 346 },
    { id: '5611568', path: '/media-da/media/landing/5611568-social-days.jpg', width: 1920 },
    { id: '1859412', path: '/media-da/media/static/1859412-futurama-prague-2.png', width: 346 },
  ]), {
    2611452: '/media-da/media/static/2611452-business-ares-en.png',
    5611568: '/media-da/media/landing/5611568-social-days.jpg',
    1859412: '/media-da/media/static/1859412-futurama-prague-2.png',
  });
});

test('largestCopies: copies of the same width (or none) keep the first found, as before', () => {
  assert.deepEqual(largestCopies([
    { id: '4053120', path: '/media-da/media/article/4053120-teaser.jpg', width: 1920 },
    { id: '4053120', path: '/media-da/media/landing/4053120-teaser.jpg', width: 1920 },
    { id: '9000001', path: '/media-da/media/static/9000001-a.svg', width: 0 },
    { id: '9000001', path: '/media-da/media/static/9000001-b.svg', width: 0 },
  ]), {
    4053120: '/media-da/media/article/4053120-teaser.jpg',
    9000001: '/media-da/media/static/9000001-a.svg',
  });
  assert.deepEqual(largestCopies([]), {});
});

// a file of another crop is another picture, not a copy (the inclusion pages' banner 2593118 is
// 1600 x 420 beside its 1920 x 1080 picture): the widest copy of the first found's shape is taken
test('imageSize: the width and height of a PNG, JPEG or GIF', () => {
  assert.deepEqual(imageSize(png(1280, 700)), { width: 1280, height: 700 });
  assert.deepEqual(imageSize(jpeg(1600, 420)), { width: 1600, height: 420 });
  assert.deepEqual(imageSize(gif(185, 138)), { width: 185, height: 138 });
  assert.deepEqual(imageSize(Buffer.from('%PDF-1.7 and more')), { width: 0, height: 0 });
});

test('largestCopies: a copy of another shape (another crop) does not replace the first found', () => {
  assert.deepEqual(largestCopies([
    {
      id: '2593118', path: '/media-da/media/static/2593118-header-80x21.jpg', width: 1600, height: 420,
    },
    {
      id: '2593118', path: '/media-da/media/static/2593118-header.jpg', width: 1920, height: 1080,
    },
    {
      id: '2611452', path: '/media-da/media/landing/2611452-business-ares-en.png', width: 346, height: 189,
    },
    {
      id: '2611452', path: '/media-da/media/static/2611452-business-ares-en.png', width: 1280, height: 700,
    },
  ]), {
    2593118: '/media-da/media/static/2593118-header-80x21.jpg',
    2611452: '/media-da/media/static/2611452-business-ares-en.png',
  });
});

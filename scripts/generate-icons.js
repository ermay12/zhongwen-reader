/*
 * Generates the app icon assets in assets/images/ from a single SVG design.
 *
 * The logo: a Google-Translate-style blue badge bearing the English letter "Z"
 * and the Chinese character "中" (zhōng), resting on an open book.
 *
 * Requires `sharp` to be installed. It is not a project dependency, so run:
 *     npm install --no-save sharp
 *     node scripts/generate-icons.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const OUT = path.join(__dirname, '..', 'assets', 'images');

// ---- palette ----------------------------------------------------------------
const C = {
  bgTop: '#FFFFFF',
  bgBot: '#EFE7D3',
  coverFill: '#D9583E',
  coverEdge: '#B8472F',
  page: '#FFFFFF',
  pageEdge: '#E4DECC',
  pageLine: '#CBC4B0',
  badge: '#4287E0',
  badgeEdge: '#2E6BC2',
  glyph: '#FFFFFF',
};

// blocky "Z" traced as a single polygon (clockwise from top-left)
const Z_PTS =
  '356,250 518,250 518,290 408,388 518,388 518,428 356,428 356,388 466,290 356,290';

// 中 strokes: the 口 box and the vertical bar piercing it
const ZHONG_BOX = { x: 524, y: 372, w: 156, h: 156, sw: 32 };
const ZHONG_BAR = { x: 587, y: 346, w: 30, h: 208 };

// ---- artwork (designed in 1024 space, nudged down 49px to centre vertically)--
function colorArt() {
  return `
  <defs>
    <filter id="soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="15"/>
    </filter>
  </defs>
  <g transform="translate(0,49)">
    <!-- open book: red cover peeking under white pages -->
    <path d="M512 552 C380 575 268 584 152 612 C132 642 132 668 150 706
             C268 674 384 692 512 720 C640 692 756 674 874 706
             C892 668 892 642 872 612 C756 584 644 575 512 552 Z"
          fill="${C.coverFill}" stroke="${C.coverEdge}" stroke-width="6"/>
    <path d="M512 540 C380 565 270 575 165 605 C150 635 150 660 165 690
             C270 660 380 675 512 700 Z"
          fill="${C.page}" stroke="${C.pageEdge}" stroke-width="5"/>
    <path d="M512 540 C644 565 754 575 859 605 C874 635 874 660 859 690
             C754 660 644 675 512 700 Z"
          fill="${C.page}" stroke="${C.pageEdge}" stroke-width="5"/>
    <path d="M512 543 L512 698" stroke="${C.pageEdge}"
          stroke-width="6" stroke-linecap="round"/>
    <g stroke="${C.pageLine}" stroke-width="9" stroke-linecap="round">
      <line x1="250" y1="650" x2="430" y2="634"/>
      <line x1="256" y1="667" x2="436" y2="651"/>
      <line x1="262" y1="684" x2="404" y2="671"/>
      <line x1="774" y1="650" x2="594" y2="634"/>
      <line x1="768" y1="667" x2="588" y2="651"/>
      <line x1="762" y1="684" x2="620" y2="671"/>
    </g>

    <!-- soft shadow under the badge -->
    <ellipse cx="512" cy="602" rx="196" ry="30" fill="#000000"
             opacity="0.22" filter="url(#soft)"/>

    <!-- translate badge -->
    <rect x="320" y="200" width="384" height="384" rx="86"
          fill="${C.badge}" stroke="${C.badgeEdge}" stroke-width="4"/>

    <!-- Z (English) top-left -->
    <polygon points="${Z_PTS}" fill="${C.glyph}" stroke-linejoin="round"/>

    <!-- 中 (Chinese) bottom-right -->
    <rect x="${ZHONG_BOX.x}" y="${ZHONG_BOX.y}" width="${ZHONG_BOX.w}"
          height="${ZHONG_BOX.h}" fill="none" stroke="${C.glyph}"
          stroke-width="${ZHONG_BOX.sw}" stroke-linejoin="miter"/>
    <rect x="${ZHONG_BAR.x}" y="${ZHONG_BAR.y}" width="${ZHONG_BAR.w}"
          height="${ZHONG_BAR.h}" fill="${C.glyph}"/>
  </g>`;
}

function monoArt() {
  const ink = '#101010';
  return `
  <defs>
    <mask id="glyphMask">
      <rect x="300" y="180" width="424" height="424" fill="#fff"/>
      <polygon points="${Z_PTS}" fill="#000"/>
      <rect x="${ZHONG_BOX.x}" y="${ZHONG_BOX.y}" width="${ZHONG_BOX.w}"
            height="${ZHONG_BOX.h}" fill="none" stroke="#000"
            stroke-width="${ZHONG_BOX.sw}"/>
      <rect x="${ZHONG_BAR.x}" y="${ZHONG_BAR.y}" width="${ZHONG_BAR.w}"
            height="${ZHONG_BAR.h}" fill="#000"/>
    </mask>
  </defs>
  <g transform="translate(0,49)">
    <path d="M512 552 C380 575 268 584 152 612 C132 642 132 668 150 706
             C268 674 384 692 512 720 C640 692 756 674 874 706
             C892 668 892 642 872 612 C756 584 644 575 512 552 Z"
          fill="none" stroke="${ink}" stroke-width="22"/>
    <path d="M512 543 C380 568 270 578 168 607 M512 543 C644 568 754 578 856 607"
          fill="none" stroke="${ink}" stroke-width="20" stroke-linecap="round"/>
    <path d="M512 545 L512 702" stroke="${ink}"
          stroke-width="20" stroke-linecap="round"/>
    <rect x="320" y="200" width="384" height="384" rx="86"
          fill="${ink}" mask="url(#glyphMask)"/>
  </g>`;
}

// ---- svg assembly -----------------------------------------------------------
function buildSvg({ bg, scale, mono }) {
  const cx = 512, cy = 510;
  let bgEl = '';
  if (bg === 'gradient') {
    bgEl = `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${C.bgTop}"/>
        <stop offset="1" stop-color="${C.bgBot}"/>
      </linearGradient></defs>
      <rect width="1024" height="1024" fill="url(#bg)"/>`;
  } else if (bg && bg !== 'none') {
    bgEl = `<rect width="1024" height="1024" fill="${bg}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    ${bgEl}
    <g transform="translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})">
      ${mono ? monoArt() : colorArt()}
    </g>
  </svg>`;
}

// ---- targets ----------------------------------------------------------------
const targets = [
  { file: 'icon.png',                    size: 1024, bg: 'gradient', scale: 1.0,  mono: false },
  { file: 'splash-icon.png',             size: 1024, bg: 'none',     scale: 1.0,  mono: false },
  { file: 'android-icon-foreground.png', size: 512,  bg: 'none',     scale: 0.68, mono: false },
  { file: 'android-icon-monochrome.png', size: 512,  bg: 'none',     scale: 0.68, mono: true  },
  { file: 'favicon.png',                 size: 48,   bg: 'gradient', scale: 1.0,  mono: false },
];

(async () => {
  for (const t of targets) {
    const svg = buildSvg(t);
    await sharp(Buffer.from(svg))
      .resize(t.size, t.size)
      .png()
      .toFile(path.join(OUT, t.file));
    console.log(`wrote ${t.file} (${t.size}x${t.size})`);
  }

  // adaptive-icon background layer: flat colour matching app.json
  await sharp({
    create: { width: 512, height: 512, channels: 4, background: '#E6F4FE' },
  })
    .png()
    .toFile(path.join(OUT, 'android-icon-background.png'));
  console.log('wrote android-icon-background.png (512x512)');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

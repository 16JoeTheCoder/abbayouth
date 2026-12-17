// Builds all AbbaYouth XYZ & aboveall brand icons, favicons, and lean WebP marks.
// Run: node scripts/build-brand.mjs
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = (p) => resolve(root, 'public', p);

const DARK = '#0E0C0B';

// Core AbbaYouth Pluit icon-only mark (white circle + crisp black heartbeat, clipped cleanly to circle).
function aySvg({ bg = DARK, rx = 0, scale = 1 } = {}) {
  const tx = 256 - 295.5 * scale;
  const ty = 256 - 254.5 * scale;
  const bgRect = bg ? `<rect width="512" height="512"${rx ? ` rx="${rx}"` : ''} fill="${bg}"/>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
    `<defs><clipPath id="c"><circle cx="295.5" cy="254.5" r="217.5"/></clipPath></defs>` +
    bgRect +
    `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})" clip-path="url(#c)">` +
    `<circle cx="295.5" cy="254.5" r="217.5" fill="#fff"/>` +
    `<path d="M70 278h123l61-167h10l91 240 44-114h122M355 351v61" fill="none" stroke="#000" stroke-width="34" stroke-linejoin="miter"/>` +
    `</g></svg>`
  );
}

// Standalone aboveall monogram favicon: pure black ground, solid lowercase 'a' + outlined uppercase 'A' echo.
const ABOVEALL_FAVICON_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
  `<rect width="512" height="512" rx="96" fill="#000"/>` +
  `<path d="M120 342c-26 0-44-16-44-42 0-29 22-46 58-50l42-5v-9c0-18-11-28-31-28-19 0-31 9-34 24H68c4-37 33-60 79-60 47 0 74 23 74 66v100h-43v-23c-12 17-32 27-58 27zm14-34c24 0 42-15 42-35v-10l-32 4c-16 2-24 9-24 21 0 12 9 20 14 20z" fill="#fff"/>` +
  `<path d="M250 338l72-212h44l72 212h-48l-13-44h-66l-13 44h-48zm74-82h40l-20-68-20 68z" fill="none" stroke="#fff" stroke-width="18" stroke-linejoin="miter"/>` +
  `<circle cx="198" cy="382" r="14" fill="#FF3300"/>` +
  `</svg>\n`;

function renderSvgPng(svg, width) {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: width } });
  return Buffer.from(resvg.render().asPng());
}

// Pack one or more PNG buffers into a standard multi-size Windows/browser .ico file.
function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;
  entries.forEach(({ size, png }, i) => {
    const pos = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, pos);
    dir.writeUInt8(size >= 256 ? 0 : size, pos + 1);
    dir.writeUInt8(0, pos + 2);
    dir.writeUInt8(0, pos + 3);
    dir.writeUInt16LE(1, pos + 4);
    dir.writeUInt16LE(32, pos + 6);
    dir.writeUInt32LE(png.length, pos + 8);
    dir.writeUInt32LE(offset, pos + 12);
    offset += png.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

async function main() {
  const aboveallSrc = pub('assets/brand/aboveall-logo.png');
  if (!existsSync(aboveallSrc)) {
    console.error(`ERROR: Missing source logo at ${aboveallSrc}`);
    console.error('Place the high-resolution transparent aboveALL wordmark PNG at public/assets/brand/aboveall-logo.png and re-run.');
    process.exit(1);
  }

  mkdirSync(pub('assets/icons'), { recursive: true });
  mkdirSync(pub('assets/brand'), { recursive: true });

  // 1. Verify favicon.svg (<600 bytes)
  const favSvg = readFileSync(pub('favicon.svg'), 'utf8');
  if (Buffer.byteLength(favSvg, 'utf8') >= 600) {
    console.error(`ERROR: public/favicon.svg is ${Buffer.byteLength(favSvg, 'utf8')} bytes (must be <600 bytes).`);
    process.exit(1);
  }

  // 2. Multi-size favicon.ico (16, 32, 48) from favicon.svg
  const icoEntries = [16, 32, 48].map((size) => ({ size, png: renderSvgPng(favSvg, size) }));
  writeFileSync(pub('favicon.ico'), buildIco(icoEntries));

  // 3. AbbaYouth PNG icons (full-bleed #0E0C0B ground for OS masks)
  const fullBgSvg = aySvg({ bg: DARK, rx: 0, scale: 0.98 });
  writeFileSync(pub('assets/icons/icon-192.png'), await sharp(renderSvgPng(fullBgSvg, 192)).png({ compressionLevel: 9 }).toBuffer());
  writeFileSync(pub('assets/icons/icon-512.png'), await sharp(renderSvgPng(fullBgSvg, 512)).png({ compressionLevel: 9 }).toBuffer());
  writeFileSync(pub('assets/icons/apple-touch-icon.png'), await sharp(renderSvgPng(fullBgSvg, 180)).png({ compressionLevel: 9 }).toBuffer());

  // 4. Maskable icon: 20% safe-zone padding on #0E0C0B (icon diameter <= 60% of 512px)
  const maskableSvg = aySvg({ bg: DARK, rx: 0, scale: 0.70 });
  writeFileSync(pub('assets/icons/maskable-512.png'), await sharp(renderSvgPng(maskableSvg, 512)).png({ compressionLevel: 9 }).toBuffer());

  // 5. AbbaYouth WebP marks (transparent bg, crisp circle + heartbeat, zero unreadable text)
  const markSvg = aySvg({ bg: null, scale: 1.14 });
  for (const size of [128, 256, 512]) {
    const png = renderSvgPng(markSvg, size);
    await sharp(png).webp({ quality: 92, alphaQuality: 100 }).toFile(pub(`assets/brand/ay-logo-${size}.webp`));
  }

  // 6. aboveALL logo WebP (trim empty margins, subtle padding, lean WebP)
  const trimmed = await sharp(aboveallSrc)
    .trim()
    .extend({ top: 10, bottom: 10, left: 12, right: 12, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .resize({ width: 560, withoutEnlargement: true })
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(pub('assets/brand/aboveall-logo.webp'));

  // 7. aboveALL favicons (SVG + 192 PNG)
  writeFileSync(pub('assets/icons/aboveall-favicon.svg'), ABOVEALL_FAVICON_SVG);
  writeFileSync(
    pub('assets/icons/aboveall-favicon-192.png'),
    await sharp(renderSvgPng(ABOVEALL_FAVICON_SVG, 192)).png({ compressionLevel: 9 }).toBuffer(),
  );

  console.log(`Built brand assets successfully:`);
  console.log(`  favicon.svg: ${Buffer.byteLength(favSvg, 'utf8')} B`);
  console.log(`  aboveall-logo.webp: ${trimmed.width}x${trimmed.height} (${trimmed.size} B)`);
  console.log(`  aboveall-favicon.svg: ${Buffer.byteLength(ABOVEALL_FAVICON_SVG, 'utf8')} B`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

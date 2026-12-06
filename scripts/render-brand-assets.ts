import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { BRAND_FONT_FAMILY, BRAND_FONT_FILE } from './lib/brand-font';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = join(root, 'public', 'icons');
const iconSvg = await readFile(join(iconsDir, 'icon-512.svg'));
const maskableSvg = await readFile(join(iconsDir, 'icon-maskable.svg'));
const ogSvg = await readFile(join(root, 'public', 'og-image.svg'));

for (const size of [180, 192, 512, 1024] as const) {
  await sharp(iconSvg).resize(size, size).png().toFile(join(iconsDir, `icon-${size}.png`));
}
await sharp(maskableSvg).resize(512, 512).png().toFile(join(iconsDir, 'icon-maskable-512.png'));
await sharp(ogSvg).resize(1200, 630).png().toFile(join(root, 'public', 'og-image.png'));

console.log(`Rendered brand assets with ${BRAND_FONT_FAMILY} from ${BRAND_FONT_FILE}`);

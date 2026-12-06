import { access, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BRAND_FONT_FAMILY = 'Pretendard Variable';

const fontDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'fonts');
export const BRAND_FONT_FILE = join(fontDirectory, 'PretendardVariable.ttf');
export const BRAND_FONT_CONFIG_FILE = join(fontDirectory, 'fonts.conf');

export async function configureBrandFontEnvironment() {
  await Promise.all([access(BRAND_FONT_FILE), access(BRAND_FONT_CONFIG_FILE)]);

  const root = resolve(fontDirectory, '..', '..', '..');
  const cacheDirectory = join(root, 'node_modules', '.cache', 'brand-fontconfig');
  await mkdir(cacheDirectory, { recursive: true });

  process.env.FONTCONFIG_FILE = BRAND_FONT_CONFIG_FILE;
  process.env.FONTCONFIG_PATH = fontDirectory;
  process.env.XDG_CACHE_HOME = cacheDirectory;

  return {
    family: BRAND_FONT_FAMILY,
    file: BRAND_FONT_FILE,
    config: BRAND_FONT_CONFIG_FILE,
  };
}

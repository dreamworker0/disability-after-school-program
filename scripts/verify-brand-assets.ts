import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const expected = [
  ['public/icons/icon-180.png', 180, 180],
  ['public/icons/icon-192.png', 192, 192],
  ['public/icons/icon-512.png', 512, 512],
  ['public/icons/icon-1024.png', 1024, 1024],
  ['public/icons/icon-maskable-512.png', 512, 512],
  ['public/og-image.png', 1200, 630],
] as const;

for (const [relativePath, width, height] of expected) {
  const absolutePath = join(root, relativePath);
  await access(absolutePath);
  const metadata = await sharp(absolutePath).metadata();
  if (metadata.width !== width || metadata.height !== height) {
    throw new Error(`${relativePath}: expected ${width}x${height}, got ${metadata.width}x${metadata.height}`);
  }
}

const serviceName = '장애 청소년 방과후 교실 기록관리 시스템';
const [indexHtml, manifestSource] = await Promise.all([
  readFile(join(root, 'index.html'), 'utf8'),
  readFile(join(root, 'public', 'manifest.json'), 'utf8'),
]);
const manifest = JSON.parse(manifestSource) as {
  name?: string;
  short_name?: string;
  description?: string;
};

if (!indexHtml.includes(`<title>방과후 교실 — ${serviceName}</title>`)) {
  throw new Error('index.html: page title must use the fully spaced after-school service name');
}
for (const property of ['og:site_name', 'og:title'] as const) {
  if (!indexHtml.includes(`<meta property="${property}" content="${serviceName}" />`)) {
    throw new Error(`index.html: ${property} must use the fully spaced after-school service name`);
  }
}
if (manifest.name !== serviceName) {
  throw new Error(`public/manifest.json: expected name "${serviceName}", got "${manifest.name}"`);
}
if (manifest.short_name !== '방과후 교실') {
  throw new Error(`public/manifest.json: expected short_name "방과후 교실", got "${manifest.short_name}"`);
}
if (!manifest.description?.startsWith('장애 청소년 방과후 교실')) {
  throw new Error('public/manifest.json: description must use the fully spaced after-school service name');
}

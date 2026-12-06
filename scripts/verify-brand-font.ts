import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BRAND_FONT_CONFIG_FILE,
  BRAND_FONT_FAMILY,
  BRAND_FONT_FILE,
  configureBrandFontEnvironment,
} from './lib/brand-font';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const licenseFile = join(root, 'scripts', 'assets', 'fonts', 'OFL.txt');
const generatorFile = join(root, 'scripts', 'generate-brand-assets.ts');
const rendererFile = join(root, 'scripts', 'render-brand-assets.ts');
const probeRendererFile = join(root, 'scripts', 'verify-brand-font-render.ts');
const ogSvgFile = join(root, 'public', 'og-image.svg');
const expectedFontSha256 = '3090ccde0442bb347aa7685d9ba8b17436a60682df6e8f92a9a670de14056e22';
const expectedProbeRasterSha256 = '10d1379e8c716fc9ead866708e658dd78fa47d186b615803e9ffc2fa52c770f2';

function decodeUtf16Be(value: Buffer): string {
  const swapped = Buffer.alloc(value.length);
  for (let index = 0; index + 1 < value.length; index += 2) {
    swapped[index] = value[index + 1];
    swapped[index + 1] = value[index];
  }
  return swapped.toString('utf16le').replaceAll('\u0000', '');
}

function findSfntTable(font: Buffer, tag: string): number {
  const tableCount = font.readUInt16BE(4);
  for (let index = 0; index < tableCount; index += 1) {
    const recordOffset = 12 + index * 16;
    if (font.toString('ascii', recordOffset, recordOffset + 4) === tag) {
      return font.readUInt32BE(recordOffset + 8);
    }
  }
  throw new Error(`PretendardVariable.ttf: missing SFNT ${tag} table`);
}

function readSfntNames(font: Buffer): string[] {
  const nameTableOffset = findSfntTable(font, 'name');
  const recordCount = font.readUInt16BE(nameTableOffset + 2);
  const stringsOffset = nameTableOffset + font.readUInt16BE(nameTableOffset + 4);
  const names = new Set<string>();

  for (let index = 0; index < recordCount; index += 1) {
    const recordOffset = nameTableOffset + 6 + index * 12;
    const platformId = font.readUInt16BE(recordOffset);
    const nameId = font.readUInt16BE(recordOffset + 6);
    if (![1, 4, 6, 16].includes(nameId)) continue;

    const length = font.readUInt16BE(recordOffset + 8);
    const offset = font.readUInt16BE(recordOffset + 10);
    const value = font.subarray(stringsOffset + offset, stringsOffset + offset + length);
    const decoded = platformId === 0 || platformId === 3
      ? decodeUtf16Be(value)
      : value.toString('latin1');
    if (decoded.trim()) names.add(decoded.trim());
  }

  return [...names];
}

function cmapFormat4HasGlyph(font: Buffer, tableOffset: number, codePoint: number): boolean {
  const segmentCount = font.readUInt16BE(tableOffset + 6) / 2;
  const endCodesOffset = tableOffset + 14;
  const startCodesOffset = endCodesOffset + segmentCount * 2 + 2;
  const deltasOffset = startCodesOffset + segmentCount * 2;
  const rangeOffsetsOffset = deltasOffset + segmentCount * 2;

  for (let index = 0; index < segmentCount; index += 1) {
    const endCode = font.readUInt16BE(endCodesOffset + index * 2);
    const startCode = font.readUInt16BE(startCodesOffset + index * 2);
    if (codePoint < startCode || codePoint > endCode) continue;

    const delta = font.readInt16BE(deltasOffset + index * 2);
    const rangeOffsetRecord = rangeOffsetsOffset + index * 2;
    const rangeOffset = font.readUInt16BE(rangeOffsetRecord);
    if (rangeOffset === 0) {
      return ((codePoint + delta) & 0xffff) !== 0;
    }

    const glyphOffset = rangeOffsetRecord + rangeOffset + (codePoint - startCode) * 2;
    if (glyphOffset + 2 > font.length) return false;
    const glyphId = font.readUInt16BE(glyphOffset);
    return glyphId !== 0 && ((glyphId + delta) & 0xffff) !== 0;
  }
  return false;
}

function cmapFormat12HasGlyph(font: Buffer, tableOffset: number, codePoint: number): boolean {
  const groupCount = font.readUInt32BE(tableOffset + 12);
  for (let index = 0; index < groupCount; index += 1) {
    const groupOffset = tableOffset + 16 + index * 12;
    const startCode = font.readUInt32BE(groupOffset);
    const endCode = font.readUInt32BE(groupOffset + 4);
    if (codePoint < startCode || codePoint > endCode) continue;
    const startGlyph = font.readUInt32BE(groupOffset + 8);
    return startGlyph + codePoint - startCode !== 0;
  }
  return false;
}

function fontHasGlyph(font: Buffer, codePoint: number): boolean {
  const cmapOffset = findSfntTable(font, 'cmap');
  const subtableCount = font.readUInt16BE(cmapOffset + 2);
  const checkedOffsets = new Set<number>();

  for (let index = 0; index < subtableCount; index += 1) {
    const recordOffset = cmapOffset + 4 + index * 8;
    const platformId = font.readUInt16BE(recordOffset);
    const encodingId = font.readUInt16BE(recordOffset + 2);
    if (platformId !== 0 && !(platformId === 3 && [1, 10].includes(encodingId))) continue;

    const tableOffset = cmapOffset + font.readUInt32BE(recordOffset + 4);
    if (checkedOffsets.has(tableOffset)) continue;
    checkedOffsets.add(tableOffset);

    const format = font.readUInt16BE(tableOffset);
    if (format === 4 && codePoint <= 0xffff && cmapFormat4HasGlyph(font, tableOffset, codePoint)) {
      return true;
    }
    if (format === 12 && cmapFormat12HasGlyph(font, tableOffset, codePoint)) {
      return true;
    }
  }
  return false;
}

await Promise.all([access(BRAND_FONT_FILE), access(BRAND_FONT_CONFIG_FILE), access(licenseFile)]);

const [font, fontConfig, license, generator, renderer, ogSvg] = await Promise.all([
  readFile(BRAND_FONT_FILE),
  readFile(BRAND_FONT_CONFIG_FILE, 'utf8'),
  readFile(licenseFile, 'utf8'),
  readFile(generatorFile, 'utf8'),
  readFile(rendererFile, 'utf8'),
  readFile(ogSvgFile, 'utf8'),
]);

const fontSha256 = createHash('sha256').update(font).digest('hex');
if (fontSha256 !== expectedFontSha256) {
  throw new Error(`PretendardVariable.ttf: expected SHA-256 ${expectedFontSha256}, got ${fontSha256}`);
}

const fontNames = readSfntNames(font);
if (!fontNames.includes(BRAND_FONT_FAMILY)) {
  throw new Error(`PretendardVariable.ttf: unexpected SFNT names: ${fontNames.join(', ')}`);
}
const requiredHangul = [...new Set(ogSvg.match(/[\uac00-\ud7a3]/gu) ?? [])];
const missingHangul = requiredHangul.filter((character) => !fontHasGlyph(font, character.codePointAt(0)!));
if (missingHangul.length > 0) {
  const missingCodePoints = missingHangul
    .map((character) => `${character}(U+${character.codePointAt(0)!.toString(16).toUpperCase()})`)
    .join(', ');
  throw new Error(`PretendardVariable.ttf: missing required OG Hangul glyphs: ${missingCodePoints}`);
}
if (!fontConfig.includes('<reset-dirs/>') || !fontConfig.includes('<dir prefix="relative">.</dir>')) {
  throw new Error('fonts.conf must isolate rendering to the vendored font directory');
}
if (!license.includes('SIL OPEN FONT LICENSE Version 1.1')) {
  throw new Error('OFL.txt must contain the Pretendard SIL Open Font License');
}

const configureIndex = generator.indexOf('await configureBrandFontEnvironment()');
const rendererSpawnIndex = generator.indexOf('const renderer = spawn(');
if (configureIndex < 0 || rendererSpawnIndex < 0 || configureIndex > rendererSpawnIndex) {
  throw new Error('generate-brand-assets.ts must configure the local font before starting the renderer');
}
if (!renderer.includes("import sharp from 'sharp'")) {
  throw new Error('render-brand-assets.ts must render through Sharp in the configured child process');
}

await configureBrandFontEnvironment();
const probe = spawn(
  process.execPath,
  ['--import', 'tsx', probeRendererFile],
  {
    cwd: root,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
let probeOutput = '';
let probeError = '';
probe.stdout.setEncoding('utf8');
probe.stderr.setEncoding('utf8');
probe.stdout.on('data', (chunk: string) => {
  probeOutput += chunk;
});
probe.stderr.on('data', (chunk: string) => {
  probeError += chunk;
});
const probeExitCode = await new Promise<number | null>((resolve, reject) => {
  probe.once('error', reject);
  probe.once('exit', resolve);
});
if (probeExitCode !== 0 || probeError.trim()) {
  throw new Error(`Configured Pretendard render probe failed: ${probeError.trim() || `exit ${probeExitCode}`}`);
}
let probeProof: unknown;
try {
  probeProof = JSON.parse(probeOutput);
} catch {
  throw new Error('Configured Pretendard render probe must return deterministic raster proof');
}
if (
  typeof probeProof !== 'object'
  || probeProof === null
  || !('paintedPixels' in probeProof)
  || !('rasterSha256' in probeProof)
) {
  throw new Error('Configured Pretendard render probe is missing deterministic raster proof');
}
const paintedPixels = Number(probeProof.paintedPixels);
const rasterSha256 = String(probeProof.rasterSha256);
if (paintedPixels < 100) {
  throw new Error(`Local-only Pretendard render probe painted only ${paintedPixels} pixels`);
}
if (rasterSha256 !== expectedProbeRasterSha256) {
  throw new Error(
    `Local-only Pretendard raster expected SHA-256 ${expectedProbeRasterSha256}, got ${rasterSha256}`,
  );
}

console.log(`Verified local font: ${BRAND_FONT_FAMILY}`);
console.log(`SHA-256: ${fontSha256}`);
console.log(`Verified OG Hangul cmap coverage: ${requiredHangul.length} code points`);
console.log(`Local-only Korean raster: ${rasterSha256} (${paintedPixels} painted pixels)`);

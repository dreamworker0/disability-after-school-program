import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

const expectedBaseUrl = 'https://disability-after-school.web.app';
const expectedTitle = '장애 청소년 방과후 교실';
const expectedPushTag = 'disability-after-school';
const forbiddenRuntimeTerms = [
  'vehicle-drive-log',
  '차량운행일지',
  '차량 운행일지',
  'drive_log_reminder',
  'reservation_cancelled_maintenance',
  '차량',
  '운행',
  '주행',
  'vehicle',
  'driver',
  'reservation',
  'hipass',
  'fuel',
  'distance',
  ' km',
];
const checkedPaths = [
  'public',
  'src',
  'scripts',
  'functions/src',
  'e2e',
];
const thisTestPath = path.normalize('src/__tests__/serviceIdentityHygiene.test.ts');
const ignoredDirectoryNames = new Set([
  '__tests__',
  '.artifacts',
  'print-css-repro',
]);
const legacyScreenshotHashes = new Set([
  'ef200b7f91a280a84e2d228c17ade9ac1adae342dbb190719f7e1214d83bdcf6',
  'a5cacc084f8a2d439f44cbda84e0cc0eaf71bd2951e40ffd6eb0452f05b61ad9',
]);

function findForbiddenMatches(directory: string): string[] {
  const matches: string[] = [];

  if (!existsSync(directory)) return matches;

  for (const entry of readdirSync(directory)) {
    const filePath = path.join(directory, entry);
    const relativePath = path.normalize(filePath);
    const stats = statSync(filePath);

    if (stats.isDirectory()) {
      if (ignoredDirectoryNames.has(entry)) continue;
      matches.push(...findForbiddenMatches(filePath));
      continue;
    }

    if (relativePath === thisTestPath) continue;

    const source = readFileSync(filePath, 'utf8').toLowerCase();
    const matchedTerms = forbiddenRuntimeTerms.filter((term) => source.includes(term));
    if (matchedTerms.length > 0) {
      matches.push(`${relativePath}: ${matchedTerms.join(', ')}`);
    }
  }

  return matches;
}

describe('service identity hygiene', () => {
  it('contains no former vehicle-domain terminology in runtime or public files', () => {
    const matches = checkedPaths.flatMap(findForbiddenMatches);

    expect(matches, `차량 도메인 잔재:\n${matches.join('\n')}`).toEqual([]);
  }, 30_000);

  it('publishes the after-school service identity assets', async () => {
    expect(readFileSync('public/robots.txt', 'utf8')).toContain(
      `Sitemap: ${expectedBaseUrl}/sitemap.xml`,
    );
    expect(readFileSync('public/sitemap.xml', 'utf8')).not.toContain('vehicle-drive-log');
    expect(await sharp('public/icons/screenshot-mobile.webp').metadata())
      .toMatchObject({ width: 390, height: 844, format: 'webp' });
    expect(await sharp('public/icons/screenshot-desktop.webp').metadata())
      .toMatchObject({ width: 1280, height: 800, format: 'webp' });
    for (const screenshotPath of [
      'public/icons/screenshot-mobile.webp',
      'public/icons/screenshot-desktop.webp',
    ]) {
      const hash = createHash('sha256').update(readFileSync(screenshotPath)).digest('hex');
      expect(legacyScreenshotHashes).not.toContain(hash);
    }
    expect(readFileSync('public/firebase-messaging-sw.template.js', 'utf8'))
      .toContain(`title || '${expectedTitle}'`);
    expect(readFileSync('public/firebase-messaging-sw.template.js', 'utf8'))
      .toContain(`tag: '${expectedPushTag}'`);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/index.css', 'utf8');
const publicThemeSource = [
  readFileSync('src/components/auth/LandingPage.tsx', 'utf8'),
  readFileSync('src/components/common/PublicNav.tsx', 'utf8'),
].join('\n');

function readHexToken(name: string): string {
  const match = css.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`));
  if (!match) throw new Error(`Missing color token: ${name}`);
  return match[1].toUpperCase();
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [red, green, blue] = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastOnWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

describe('after-school theme', () => {
  it('uses the approved coral, mint, and warm-surface anchors', () => {
    expect(readHexToken('--color-primary-600')).toBe('#C94325');
    expect(readHexToken('--color-accent-600')).toBe('#0F806F');
    expect(readHexToken('--color-surface-50')).toBe('#FFF9F2');
    expect(css).toMatch(/--app-canvas:\s*radial-gradient/);
    expect(css).toContain('--app-card-bg: rgba(255, 252, 247, 0.9)');
    expect(css).not.toContain('--color-primary-600: #2563eb');
  });

  it('keeps solid brand buttons readable with white text', () => {
    expect(contrastOnWhite(readHexToken('--color-primary-600'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastOnWhite(readHexToken('--color-accent-600'))).toBeGreaterThanOrEqual(4.5);
  });

  it('routes the public landing palette through brand tokens', () => {
    expect(publicThemeSource).toContain('bg-surface-950');
    expect(publicThemeSource).toContain('from-primary-600');
    expect(publicThemeSource).not.toMatch(/\b(?:indigo|violet|purple|pink|slate)-\d{2,3}\b/);
  });
});

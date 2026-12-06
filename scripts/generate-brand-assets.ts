import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configureBrandFontEnvironment } from './lib/brand-font';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rendererFile = join(root, 'scripts', 'render-brand-assets.ts');

await configureBrandFontEnvironment();
const renderer = spawn(
  process.execPath,
  ['--import', 'tsx', rendererFile],
  {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  },
);

const exitCode = await new Promise<number | null>((resolve, reject) => {
  renderer.once('error', reject);
  renderer.once('exit', resolve);
});
if (exitCode !== 0) {
  throw new Error(`Brand asset renderer exited with code ${exitCode}`);
}

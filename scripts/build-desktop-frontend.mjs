import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
execSync('npm run build', { stdio: 'inherit', cwd: root });

const distMouseImages = path.join(root, 'dist', 'mouse-images');
if (fs.existsSync(distMouseImages)) {
  fs.rmSync(distMouseImages, { recursive: true, force: true });
  console.log('[build-desktop] Removed dist/mouse-images for on-demand cached desktop bundle.');
}

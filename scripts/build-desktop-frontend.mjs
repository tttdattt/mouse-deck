import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
execSync('npm run build', { stdio: 'inherit', cwd: root });

for (const folder of ['mouse-images', 'screenshots']) {
  const targetDir = path.join(root, 'dist', folder);
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    console.log(`[build-desktop] Removed dist/${folder} for on-demand cached desktop bundle.`);
  }
}

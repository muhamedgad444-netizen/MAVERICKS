import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const distAssets = path.join(repoRoot, 'client', 'dist', 'assets');

fs.mkdirSync(distAssets, { recursive: true });

for (const folder of ['911', 'bmwm4', 'ams']) {
  const srcDir = path.join(repoRoot, folder);
  const destDir = path.join(distAssets, folder);
  if (fs.existsSync(srcDir)) {
    fs.cpSync(srcDir, destDir, { recursive: true });
    console.log(`[copy-assets] Copied ${folder}/ -> client/dist/assets/${folder}/`);
  }
}

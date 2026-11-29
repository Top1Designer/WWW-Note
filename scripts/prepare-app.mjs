import { mkdir, copyFile, cp, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

export async function prepareApp() {
  const project = require('../package.json'), stage = '.build/app';
  await mkdir(stage, { recursive: true });
  await build({ entryPoints: ['electron/main.cjs'], bundle: true, platform: 'node', format: 'cjs', outfile: `${stage}/main.cjs`, external: ['electron'], target: 'node22' });
  await copyFile('electron/preload.cjs', `${stage}/preload.cjs`);
  await cp('.build/renderer', `${stage}/renderer`, { recursive: true });
  await mkdir(`${stage}/third-party-licenses`, { recursive: true });
  await copyFile('node_modules/lucide/LICENSE', `${stage}/third-party-licenses/lucide.txt`);
  await writeFile(`${stage}/package.json`, JSON.stringify({ name: project.name, productName: 'WWW Note', version: project.version, main: 'main.cjs', author: 'WWW Note', description: 'A local editor for documents and projects' }));
  return stage;
}

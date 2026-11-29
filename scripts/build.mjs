import { build } from 'esbuild';
import { mkdir, copyFile, rm } from 'node:fs/promises';
import { buildIcons } from './build-icons.mjs';
import {readStarterAppearance} from '../electron/starter-appearance.cjs';
const out = '.build/renderer';
await mkdir(out, { recursive: true });
await build({ entryPoints: ['ui/app.js'], bundle: true, outfile: `${out}/app.js`, format: 'esm', target: 'chrome140', sourcemap: true });
await Promise.all(['index.html', 'styles.css','clean-sheet.css','components.css','themes.css','lock-about.css'].map(file => copyFile(`ui/${file}`, `${out}/${file}`)));
await buildIcons();
await copyFile('assets/icon.png', `${out}/icon.png`);
await copyFile('assets/tray.png', `${out}/tray.png`);
await copyFile('assets/logo-source.png', `${out}/logo.png`);
await copyFile('ui/media-worker.js',`${out}/media-worker.js`);
const starter=readStarterAppearance('assets');
if(starter){await copyFile('assets/default-appearance.json',`${out}/default-appearance.json`);if(starter.backgroundImage)await copyFile('assets/default-background.png',`${out}/default-background.png`);else await rm(`${out}/default-background.png`,{force:true});}
else await Promise.all(['default-appearance.json','default-background.png'].map(file=>rm(`${out}/${file}`,{force:true})));
console.log('Built HTML / CSS / JavaScript');

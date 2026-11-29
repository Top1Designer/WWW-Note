import { prepareApp } from './prepare-app.mjs';
import { packager } from '@electron/packager';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const stage = await prepareApp();
const outputs = await packager({ dir: stage, name: 'WWW Note', icon: 'icon.ico', platform: 'win32', arch: 'x64', out: 'release', overwrite: true, asar: true, electronVersion: require('electron/package.json').version, executableName: 'WWW Note', win32metadata: { ProductName: 'WWW Note', FileDescription: 'WWW Note' } });
console.log(outputs.join('\n'));

import { build, Platform, Arch } from 'electron-builder';
import { createRequire } from 'node:module';
import { prepareApp } from './prepare-app.mjs';
const require = createRequire(import.meta.url);
await prepareApp();
const config = require('../electron-builder.config.cjs');
const artifacts = await build({ targets: Platform.WINDOWS.createTarget(['portable'], Arch.x64), config, publish: 'never' });
for (const artifact of artifacts) console.log('Portable: ' + artifact);

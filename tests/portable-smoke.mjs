import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { NtExecutable, NtExecutableResource } from 'resedit';
const require = createRequire(import.meta.url);
const project = require('../package.json');
const portable = path.resolve(process.argv[2] || `release/windows/WWW Note-${project.version}-x64-Portable.exe`);
const unpacked = path.resolve('release/windows/win-unpacked/WWW Note.exe');
const ico = fs.readFileSync('icon.ico');
assert.equal(ico.readUInt16LE(2), 1); assert.equal(ico.readUInt16LE(4), 7);
const last = 6 + 6 * 16, png256 = ico.subarray(ico.readUInt32LE(last + 12), ico.readUInt32LE(last + 12) + ico.readUInt32LE(last + 8));
const payload = fs.readFileSync(unpacked), header = payload.readUInt32LE(0x3c);
assert.equal(payload.readUInt16LE(header + 4), 0x8664, 'The application payload must be x64');
const installer=path.resolve(`release/windows/WWW Note-${project.version}-x64-Setup.exe`);
for (const file of [unpacked, portable,...(fs.existsSync(installer)?[installer]:[])]) {
  const resources = NtExecutableResource.from(NtExecutable.from(fs.readFileSync(file), { ignoreCert: true })).entries;
  assert.ok(resources.some(entry => entry.type === 14), 'No embedded Windows icon group');
  assert.ok(resources.some(entry => entry.type === 3 && Buffer.from(entry.bin).equals(png256)), 'The new 256px icon is not embedded');
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-portable-smoke-'));
const runDir = path.join(root, 'Run'), data = path.join(root, 'Data'); fs.mkdirSync(runDir);
const standalone = path.join(runDir, 'WWW Note.exe'); fs.copyFileSync(portable, standalone);
assert.deepEqual(fs.readdirSync(runDir), ['WWW Note.exe']);
const server = net.createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve));
const env = { ...process.env, FIESTA_TEST: '1', FIESTA_NOTES_HOME: data }; delete env.ELECTRON_RUN_AS_NODE;
let child, browser, page, done = false;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  child = spawn(standalone, [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1'], { cwd: runDir, env, windowsHide: true, stdio: 'ignore' });
  let endpoint;
  for (let attempt = 0; attempt < 180; attempt++) {
    try { endpoint = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await delay(500); }
  }
  assert.ok(endpoint?.webSocketDebuggerUrl, 'The standalone portable app did not start within 90 seconds');
  browser = await chromium.connectOverCDP(endpoint.webSocketDebuggerUrl);
  for (let attempt = 0; attempt < 100; attempt++) { page = browser.contexts().flatMap(context => context.pages()).find(page => page.url().includes('mode=library')); if (page) break; await delay(100); }
  assert.ok(page, 'Library window not found');
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.waitForSelector('body[data-ready=true]', { timeout: 30000 });
  assert.equal((await page.evaluate(() => window.fiesta.read())).folder, data);
  await page.locator('#welcome-new').click(); await page.waitForFunction(() => !document.querySelector('#note-title').readOnly);
  await page.locator('#note-title').fill('Portable smoke'); await page.locator('#library-editor .tiptap').fill('Автономный запуск без установки.');
  await page.keyboard.press('Control+s'); await page.waitForFunction(() => !document.querySelector('.save-status.pending'));
  const saved = await page.evaluate(async () => { const state = await window.fiesta.read(); return window.fiesta.getNote(state.notes[0].id); });
  assert.equal(saved.title, 'Portable smoke'); assert.equal(saved.text, 'Автономный запуск без установки.'); assert.deepEqual(errors, []);
  await page.evaluate(() => window.fiesta.action('quit'));
  for (let attempt = 0; attempt < 100; attempt++) { try { await fetch(`http://127.0.0.1:${port}/json/version`); await delay(100); } catch { done = true; break; } }
  assert.ok(done, 'The portable app did not close cleanly');
  console.log('PASS: Windows x64 payload; new icon.ico embedded in app and portable launcher; single copied EXE starts without neighboring DLLs or installation; editor and local saving work; clean exit.');
  console.log('Artifact: ' + portable);
} finally {
  if (!done && page) await page.evaluate(() => window.fiesta.action('quit')).catch(() => {});
  await browser?.close().catch(() => {});
  if (child?.exitCode === null) await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(5000)]);
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 });
}

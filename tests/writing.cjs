const { _electron: electron } = require('playwright');
const {action,choose}=require('./ui-helpers.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../electron/storage.cjs');
const { plainDoc } = require('../electron/document.cjs');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-writing-'));
const store = new Store(folder), book = store.createFolder('Рукопись');
const text = Array.from({ length: 120 }, (_, i) => `Абзац ${i + 1}. Текст главы для проверки удобства чтения и работы с длинной рукописью. Строка продолжается и переносится по ширине колонки.`).join('\n');
const note = store.saveNote({ title: 'Глава первая', text, doc: plainDoc(text), parentId: book.id });
let app, page;
const errors = [];
async function launch() {
  const env = { ...process.env, FIESTA_TEST: '1', FIESTA_NOTES_HOME: folder }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ ...(process.env.FIESTA_EXECUTABLE ? { executablePath: path.resolve(process.env.FIESTA_EXECUTABLE), args: [] } : { args: ['.'] }), env });
  await app.firstWindow();
  for (let i = 0; i < 60; i++) { page = app.windows().find(window => window.url().includes('mode=library')); if (page) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  page.on('pageerror', error => errors.push(error.message)); await page.waitForSelector('body[data-ready=true]');
}
const measure = () => page.evaluate(() => {
  const node = document.querySelector('#library-editor .tiptap'), r = node.getBoundingClientRect(), style = getComputedStyle(node), p = getComputedStyle(node.querySelector('p'));
  return { width: r.width, center: r.x + r.width / 2, viewport: innerWidth, padding: parseFloat(style.paddingBottom), lineHeight: parseFloat(style.lineHeight), fontSize: parseFloat(style.fontSize), font: style.fontFamily, paragraphMargin: parseFloat(p.marginBottom), outline: style.outlineStyle };
});
async function settle() { await page.waitForTimeout(320); }
(async () => {
  await launch();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('mode=library')).setSize(1680, 960));
  await settle();
  const initial = await measure(); assert.ok(initial.width <= 740); assert.ok(initial.padding >= 960 * .39); assert.ok(Math.abs(initial.lineHeight / initial.fontSize - 1.65) < .01); assert.ok(initial.paragraphMargin <= 4);
  const original = fs.readFileSync(store.documentPath(note.id), 'utf8');
  await page.locator('#text-settings summary').click(); await choose(page,'#writing-font','serif'); await choose(page,'#writing-size','20');
  await page.waitForFunction(() => document.querySelector('#preferences-status').textContent === '');
  assert.ok((await measure()).font.includes('Georgia')); assert.equal((await measure()).fontSize, 20); assert.equal(fs.readFileSync(store.documentPath(note.id), 'utf8'), original);
  await page.locator('#library-editor .tiptap').click(); await page.keyboard.press('Control+End');
  await page.keyboard.press('Control+Shift+Backslash'); await settle();
  assert.equal(await page.locator('body').evaluate(node => node.classList.contains('zen')), true);
  assert.equal(await page.locator('#navigation-drawer').evaluate(node => node.inert), true); assert.equal(await page.locator('#library-toolbar').isVisible(), false);
  assert.equal(await page.locator('#focus-toggle').getAttribute('aria-pressed'), 'true');
  const zen = await measure(); assert.ok(zen.width <= 740); assert.ok(Math.abs(zen.center - zen.viewport / 2) < 8); assert.equal(zen.outline, 'none');
  const caretInside = await page.evaluate(() => { const selection = getSelection(), r = selection.getRangeAt(0).getBoundingClientRect(), area = document.querySelector('#library-editor-scroll').getBoundingClientRect(); return r.top >= area.top - 2 && r.bottom <= area.bottom + 2; }); assert.ok(caretInside);
  fs.mkdirSync('test-artifacts', { recursive: true }); await page.screenshot({ path: 'test-artifacts/focus.png' });
  await page.keyboard.press('Escape'); await settle(); assert.equal(await page.locator('body').evaluate(node => node.classList.contains('zen')), false);
  assert.equal(await page.locator('#navigation-drawer').evaluate(node => node.inert), true);
  await action(page,'#focus-toggle'); await settle(); await action(page,'#focus-toggle'); await settle();
  await page.locator('#text-settings summary').click(); await choose(page,'#writing-font','mono'); await page.waitForFunction(() => document.querySelector('#preferences-status').textContent === '');
  assert.ok((await measure()).font.includes('Consolas')); await page.keyboard.press('Escape');
  // Tab replaces a selection with four spaces and remains an editable text operation.
  const editor = page.locator('#library-editor .tiptap'); await editor.fill('доПосле');
  await page.evaluate(() => { const text = document.querySelector('#library-editor .tiptap p').firstChild, range = document.createRange(); range.setStart(text, 2); range.collapse(true); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); document.dispatchEvent(new Event('selectionchange')); });
  await page.waitForFunction(() => getSelection().anchorOffset === 2);
  await page.keyboard.press('Tab');
  assert.equal(await editor.textContent(), 'до    После'); assert.equal(await editor.evaluate(node => node === document.activeElement), true);
  await page.keyboard.press('Control+s'); await page.waitForFunction(() => !document.querySelector('.save-status.pending'));
  assert.equal(new Store(folder).getNote(note.id).text, 'до    После');
  await page.locator('#text-settings summary').click(); await choose(page,'#writing-font','sans'); await page.waitForFunction(() => document.querySelector('#preferences-status').textContent === '');
  await page.keyboard.press('Escape'); await page.screenshot({ path: 'test-artifacts/writing.png' });
  await app.close(); await launch(); assert.equal((await measure()).fontSize, 20); assert.ok((await measure()).font.includes('Segoe UI')); assert.equal(await page.locator('#library-editor .tiptap').textContent(), 'до    После');
  assert.deepEqual(errors, []); await app.close();
  console.log('PASS: centered 740px column, 40vh padding, compact paragraphs, Sans/Serif/Mono, persistent size, unchanged document from display settings, Zen button/shortcut/Escape, caret retained, four-space Tab, restart');
})().catch(async error => { console.error(error); process.exitCode = 1; if (page) await page.screenshot({ path: 'test-artifacts/writing-failure.png' }).catch(() => {}); if (app) await app.close().catch(() => {}); }).finally(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));

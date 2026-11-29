const { _electron: electron } = require('playwright');
const {drawer,actions,action,select,choose}=require('./ui-helpers.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../electron/storage.cjs');
const { plainDoc } = require('../electron/document.cjs');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-navigation-'));
const store = new Store(folder), book = store.createFolder('Книга'), other = store.createFolder('Другой проект');
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const doc = { type: 'doc', content: [
  { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Введение' }] },
  { type: 'paragraph', content: [{ type: 'text', text: 'горный', marks: [{ type: 'bold' }] }, { type: 'text', text: ' ветер. ГОРНЫЙ ВЕТЕР. a+b.[x] и a+b.[x].' }] },
  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Раздел' }] },
  ...Array.from({ length: 90 }, (_, i) => plainDoc(`Абзац ${i + 1}. Большая глава для проверки переходов.`).content[0]),
  { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Заключение' }] },
  { type: 'paragraph', content: [{ type: 'text', text: 'Конец главы.' }] },
  { type: 'image', attrs: { src: image, alt: 'Иллюстрация' } },
] };
const first = store.saveNote({ title: 'Глава первая', text: 'горный ветер. a+b.[x]. Введение. Раздел. Заключение.', doc, parentId: book.id });
const archived = store.saveNote({ title: 'Архивный маяк', text: 'Уникальный маяк другого проекта.', doc: plainDoc('Уникальный маяк другого проекта.'), parentId: other.id }); store.setFlag(archived.id, 'archived');
const deleted = store.saveNote({ title: 'Удалённый маяк', text: 'маяк', doc: plainDoc('маяк'), parentId: other.id }); store.setFlag(deleted.id, 'deleted');
let app, page;
const errors = [];
const row = title => page.getByRole('treeitem', { name: title, exact: true });
async function launch() {
  const env = { ...process.env, FIESTA_TEST: '1', FIESTA_NOTES_HOME: folder }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ ...(process.env.FIESTA_EXECUTABLE ? { executablePath: path.resolve(process.env.FIESTA_EXECUTABLE), args: [] } : { args: ['.'] }), env });
  await app.firstWindow();
  for (let i = 0; i < 60; i++) { page = app.windows().find(window => window.url().includes('mode=library')); if (page) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  page.on('pageerror', error => errors.push(error.message)); await page.waitForSelector('body[data-ready=true]');
}
async function flush() { await page.keyboard.press('Control+s'); await page.waitForFunction(() => !document.querySelector('.save-status.pending')); }
async function exportTo(scope, format, name) {
  await actions(page);
  const file = path.join(folder, name + '.' + format);
  await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }); }, file);
  if (!await page.locator('#export-menu').evaluate(node => node.open)) await page.locator('#export-menu summary').click();
  await choose(page,'#export-scope',scope);
  if (scope === 'folder') await choose(page,'#export-folder',book.id);
  await page.locator(`[data-export-format=${format}]`).click();
  await page.waitForFunction(() => document.querySelector('#export-status').textContent === 'Сохранено', { timeout: 30000 });
  assert.ok(fs.existsSync(file)); return file;
}
(async () => {
  await launch();
  await action(page,'#outline-toggle');
  assert.equal(await page.locator('#outline-list button').count(), 3);
  await page.locator('#outline-list button').filter({ hasText: 'Заключение' }).click();
  await page.waitForFunction(() => document.querySelector('#library-editor-scroll').scrollTop > 1000);
  await page.locator('#outline-list button').filter({ hasText: 'Введение' }).click();
  await page.keyboard.type('Новое '); await page.locator('#outline-list button').filter({ hasText: 'Новое Введение' }).waitFor(); await flush();
  const original = fs.readFileSync(store.documentPath(first.id), 'utf8');
  await page.keyboard.press('Control+f'); await page.locator('#document-find-input').fill('горный ветер'); await page.waitForFunction(() => document.querySelector('#document-find-count').textContent.endsWith('/ 2'));
  assert.ok(await page.locator('.search-match').count() >= 2);
  await page.locator('#document-find-input').press('Enter'); assert.equal(await page.locator('#document-find-count').textContent(), '2 / 2');
  await page.locator('#document-find-input').press('Shift+Enter'); assert.equal(await page.locator('#document-find-count').textContent(), '1 / 2');
  await page.locator('#document-find-input').fill('a+b.[x]'); await page.waitForFunction(() => document.querySelector('#document-find-count').textContent.endsWith('/ 2'));
  await page.locator('#document-find-input').fill('несуществующее'); assert.equal(await page.locator('#document-find-count').textContent(), 'Не найдено');
  await page.keyboard.press('Escape'); assert.equal(await page.locator('#document-find').isVisible(), false); await flush(); assert.equal(fs.readFileSync(store.documentPath(first.id), 'utf8'), original);
  await page.keyboard.press('Control+Shift+f'); await page.locator('#search').fill('маяк'); await row('Архивный маяк').waitFor(); assert.equal(await row('Удалённый маяк').count(), 0);
  await row('Архивный маяк').click(); await page.waitForFunction(() => document.querySelector('#note-title').value === 'Архивный маяк');
  await page.keyboard.press('Control+f'); await page.locator('#document-find-input').fill('маяк'); assert.equal(await page.locator('#document-find-count').textContent(), '1 / 1'); await page.keyboard.press('Escape');
  await drawer(page);await page.locator('#search').fill(''); await select(page,'Глава первая'); await page.waitForFunction(() => document.querySelector('#note-title').value === 'Глава первая');
  for (const [pattern, selector] of [['# ', 'h1'], ['## ', 'h2'], ['### ', 'h3'], ['> ', 'blockquote'], ['- ', 'ul'], ['---', 'hr']]) {
    await drawer(page);await page.locator('#new-note').click(); await page.waitForFunction(() => document.querySelector('#note-title').value === '');
    await page.locator('#note-title').fill('Markdown ' + selector); await page.locator('#library-editor .tiptap').pressSequentially(pattern);
    await page.locator('#library-editor .tiptap ' + selector).waitFor(); if (selector !== 'hr') await page.keyboard.type('Проверка'); await flush();
  }
  await drawer(page);await page.locator('#new-note').click(); await page.waitForFunction(() => document.querySelector('#note-title').value === '');
  await page.locator('#note-title').fill('Статистика'); await page.locator('#library-editor .tiptap').fill('Привет, мир!');
  await page.waitForFunction(() => document.querySelector('#character-count').textContent === '12 символов'); assert.equal(await page.locator('#word-count').textContent(), '2 слова'); assert.equal(await page.locator('#reading-time').textContent(), '1 мин чтения');
  await select(page,'Глава первая'); await page.waitForFunction(() => document.querySelector('#note-title').value === 'Глава первая'); await flush();
  const beforeExport = fs.readFileSync(store.documentPath(first.id), 'utf8');
  for (const scope of ['document', 'folder']) for (const format of ['md', 'txt', 'pdf']) {
    const file = await exportTo(scope, format, scope + '-' + format);
    if (format === 'pdf') { const buffer = fs.readFileSync(file); assert.equal(buffer.subarray(0, 4).toString(), '%PDF'); assert.ok(buffer.length > 3000); }
    else { const output = fs.readFileSync(file, 'utf8'); assert.ok(output.includes('Глава первая')); if (scope === 'folder') assert.ok(output.includes('Статистика')); if (format === 'md') { assert.ok(output.includes('![Иллюстрация](')); assert.ok(fs.readdirSync(file.replace(/\.md$/, '.assets')).some(name => name.endsWith('.png'))); } }
  }
  assert.equal(fs.readFileSync(store.documentPath(first.id), 'utf8'), beforeExport);
  await app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true }); });
  await page.locator('[data-export-format=txt]').click(); await page.waitForFunction(() => document.querySelector('#export-status').textContent === '');
  await page.keyboard.press('Escape'); await action(page,'#outline-toggle');
  fs.mkdirSync('test-artifacts', { recursive: true }); await page.screenshot({ path: 'test-artifacts/navigation.png' });
  assert.deepEqual(errors, []); await app.close();
  console.log('PASS: live H1-H3 outline/jumps, case-insensitive and literal search across marks, search does not save edits, global archived-project search excludes trash, Markdown input rules, statistics, real MD/TXT/PDF exports for document and book, image assets, cancel and unchanged source');
})().catch(async error => { console.error(error); process.exitCode = 1; if (page) await page.screenshot({ path: 'test-artifacts/navigation-failure.png' }).catch(() => {}); if (app) await app.close().catch(() => {}); }).finally(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));

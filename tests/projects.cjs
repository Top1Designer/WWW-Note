const { _electron: electron } = require('playwright');
const {drawer,section,select}=require('./ui-helpers.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../electron/storage.cjs');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-projects-'));
let app, page;
const errors = [];
const read = () => new Store(folder);
const row = title => page.getByRole('treeitem', { name: title, exact: true });
async function launch() {
  const env = { ...process.env, FIESTA_TEST: '1', FIESTA_NOTES_HOME: folder }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ ...(process.env.FIESTA_EXECUTABLE ? { executablePath: path.resolve(process.env.FIESTA_EXECUTABLE), args: [] } : { args: ['.'] }), env });
  await app.firstWindow();
  for (let attempt = 0; attempt < 50; attempt++) { page = app.windows().find(window => window.url().includes('mode=library')); if (page) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  page.on('pageerror', error => errors.push(error.message)); await page.waitForSelector('body[data-ready=true]');
}
async function name(title) { await page.locator('#name-input').fill(title); await page.locator('#name-submit').click(); await page.locator('#name-dialog').waitFor({ state: 'hidden' }); }
async function menu(title, action) { await drawer(page);await row(title).locator('.tree-more').click({ force: true }); await page.getByRole('menuitem', { name: action, exact: true }).click(); }
async function newDocument(parent, title, text) {
  await menu(parent, 'Новый документ'); await page.locator('#note-title:not([readonly])').waitFor();
  await page.waitForFunction(() => document.querySelector('#note-title').value === '');
  await page.locator('#note-title').fill(title); await page.locator('#library-editor .tiptap').fill(text);await drawer(page);
}
async function waitForState(predicate) { for (let attempt = 0; attempt < 100; attempt++) { if (predicate(read().state)) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error('State was not persisted'); }
(async () => {
  await launch();await drawer(page);assert.equal(await page.locator('.tree-row').count(), 0);
  assert.equal(await page.locator('#tree-count').textContent(), '0'); assert.equal(await page.locator('#note-count').textContent(), '0');
  assert.equal(await page.locator('.tree-empty').textContent(), 'Пусто'); assert.equal(await page.locator('#list-empty').count(), 0);
  assert.equal(await page.locator('#focus-toggle').isDisabled(), true); assert.equal(await page.locator('#text-settings').evaluate(node => node.inert), true);
  assert.equal(await page.locator('#search').getAttribute('placeholder'), 'Поиск...'); assert.equal(await page.locator('#quick-capture').textContent(), 'Отдельный черновик');
  assert.equal(await page.locator('.sidebar-bottom kbd').count(), 0); assert.equal(await page.locator('.new-document-hint').textContent(), 'Ctrl + N');
  await page.locator('#new-folder').click(); await name('Книга 1'); await row('Книга 1').waitFor();
  await menu('Книга 1', 'Вложенная папка'); await name('Часть I'); await row('Часть I').waitFor();
  await newDocument('Часть I', 'Глава 1', 'Текст первой главы. Автосохранение перед переключением.');
  // Immediately switch documents: the pending edit must be flushed before navigation.
  await row('Глава 1').waitFor(); await newDocument('Часть I', 'Глава 2', 'Текст второй главы.');
  await waitForState(state => state.notes.some(note => note.title === 'Глава 2' && note.text.includes('второй')));
  const first = read().state.notes.find(note => note.title === 'Глава 1'); assert.ok(read().getNote(first.id).text.includes('первой главы'));
  await row('Глава 2').focus(); await row('Глава 2').press('F2'); await name('Глава вторая'); await row('Глава вторая').waitFor();
  await drawer(page);assert.equal(await page.locator('.tree-root').isVisible(),false); await page.locator('#new-folder').click(); await name('Черновики'); await row('Черновики').waitFor();
  await row('Глава вторая').dragTo(row('Черновики'));
  await waitForState(state => state.notes.find(note => note.title === 'Глава вторая').parentId === state.folders.find(node => node.title === 'Черновики').id);
  await newDocument('Черновики', 'Вставка', 'Текст вставки.'); await drawer(page);await row('Вставка').waitFor();
  await page.keyboard.press('Control+s');
  await row('Вставка').dragTo(row('Глава вторая'), { targetPosition: { x: 50, y: 3 } });
  await waitForState(state => state.notes.find(note => note.title === 'Вставка').order < state.notes.find(note => note.title === 'Глава вторая').order);
  await row('Часть I').dragTo(row('Черновики'));
  await waitForState(state => state.folders.find(node => node.title === 'Часть I').parentId === state.folders.find(node => node.title === 'Черновики').id);
  await row('Часть I').focus(); await row('Часть I').press('F2'); await name('Часть первая'); await row('Часть первая').waitFor();
  await menu('Часть первая', 'В корзину'); await page.locator('#name-submit').click(); await row('Часть первая').waitFor({ state: 'hidden' });
  assert.equal(read().state.notes.find(note => note.id === first.id).deleted, true);
  await section(page,'deleted'); await row('Часть первая').waitFor();
  await menu('Часть первая', 'Восстановить'); await row('Часть первая').waitFor({ state: 'hidden' });
  await section(page,'all'); await row('Часть первая').waitFor();
  await select(page,'Глава 1'); await page.waitForFunction(() => document.querySelector('#note-title').value === 'Глава 1');
  assert.ok((await page.locator('#library-editor .tiptap').textContent()).includes('первой главы'));
  // Save a book-sized document without touching unrelated document files.
  const large = Array.from({ length: 800 }, (_, index) => `Абзац ${index + 1}. Продолжение большой главы и проверка сохранения текста.`).join('\n');
  await page.locator('#library-editor .tiptap').fill(large);
  await select(page,'Глава вторая'); await page.waitForFunction(() => document.querySelector('#note-title').value === 'Глава вторая');
  assert.ok(read().getNote(first.id).text.includes('Абзац 800.'));
  await page.locator('#library-editor .tiptap').click(); await page.keyboard.press('Control+z');
  assert.equal((await page.locator('#library-editor .tiptap').textContent()).includes('Абзац 800.'), false);
  const snapshot = read().snapshot();
  await app.close(); await launch();
  assert.deepEqual(read().state.folders, snapshot.folders);
  assert.deepEqual(read().state.notes.map(note => [note.id, note.parentId, note.order]), snapshot.notes.map(note => [note.id, note.parentId, note.order]));
  await select(page,'Глава 1'); await page.waitForFunction(() => document.querySelector('#note-title').value === 'Глава 1'); assert.ok((await page.locator('#library-editor .tiptap').textContent()).includes('Абзац 800.'));
  fs.mkdirSync('test-artifacts', { recursive: true }); await page.screenshot({ path: 'test-artifacts/projects.png' });
  assert.deepEqual(errors, []); await app.close();
  console.log('PASS: folders/nesting, document creation/rename, real drag-and-drop moves/order, folder trash/restore, pending autosave on navigation, 800-paragraph document, restart persistence');
})().catch(async error => { console.error(error); process.exitCode = 1; if (page) await page.screenshot({ path: 'test-artifacts/projects-failure.png' }).catch(() => {}); if (app) await app.close().catch(() => {}); }).finally(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));

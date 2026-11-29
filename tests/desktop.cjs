const { _electron: electron } = require('playwright');
const {drawer,action,section}=require('./ui-helpers.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../electron/storage.cjs');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-ui-'));
const artifacts = path.resolve('test-artifacts'); fs.mkdirSync(artifacts, { recursive: true });
const store = new Store(folder);
const doc = { type: 'doc', content: [
  { type: 'paragraph', content: [{ type: 'text', text: 'Идеи приходят внезапно. ', marks: [{ type: 'bold' }] }, { type: 'text', text: 'Хочется дать им место, пока они не превратились в «потом вспомню».' }] },
  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Что хочется попробовать' }] },
  { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Собрать всё важное в одном месте' }] }] }, { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Оставить немного пространства для случайностей' }] }] }] },
  { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Не каждую мысль нужно сразу превращать в план.' }] }] },
] };
const first = store.saveNote({ title: 'Немного места для нового', text: 'Идеи приходят внезапно. Что хочется попробовать', doc }); store.setFlag(first.id, 'starred');
store.saveNote({ title: 'Одна маленькая идея', text: 'Устроить вечер без уведомлений. Музыка, блокнот и ничего лишнего.', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Устроить вечер без уведомлений. Музыка, блокнот и ничего лишнего.' }] }] } });
// Put the rich sample first deterministically.
store.saveNote({ ...first, title: first.title, text: first.text, doc });
let app;
const errors = [];
async function launch() {
  const env = { ...process.env, FIESTA_TEST: '1', FIESTA_NOTES_HOME: folder }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ ...(process.env.FIESTA_EXECUTABLE ? { executablePath: path.resolve(process.env.FIESTA_EXECUTABLE), args: [] } : { args: ['.'] }), env, timeout: 30000 });
  await app.firstWindow();
  await app.waitForEvent('window', { predicate: page => page.url().includes('mode=library'), timeout: 3000 }).catch(() => {});
  const library = app.windows().find(page => page.url().includes('mode=library'));
  if (!library) throw new Error('Library window not found');
  library.on('pageerror', error => errors.push(error.message));
  await library.waitForSelector('body[data-ready="true"]', { timeout: 20000 });
  return library;
}
async function flush(page) { await page.keyboard.press('Control+s'); await page.waitForFunction(() => !document.querySelector('.save-status.pending')); }
(async () => {
  let library = await launch();
  assert.equal(await library.locator('.tree-row[data-kind="document"]').count(), 2);
  assert.equal(await library.locator('#library-editor strong').count(), 1);
  assert.equal(await library.locator('#library-editor input[type="checkbox"]').count(), 2);
  await library.screenshot({ path: path.join(artifacts, 'library.png') });
  await library.locator('#note-title').fill('Изменённая мысль'); await flush(library);
  assert.equal(new Store(folder).state.notes.find(n => n.id === first.id).title, 'Изменённая мысль');
  await drawer(library);await library.locator('#search').fill('маленькая'); await library.waitForFunction(() => document.querySelectorAll('.tree-row[data-kind="document"]').length === 1);
  await library.locator('#search').fill('');
  await action(library,'#star-note');
  await action(library,'#archive-note');
  await section(library,'archived');
  await action(library,'#archive-note');
  await section(library,'all');
  await action(library,'#trash-note');
  await section(library,'deleted');
  await action(library,'#trash-note');
  await section(library,'all');
  await drawer(library);await library.locator('#quick-capture').click();
  let quick = app.windows().find(page => page.url().includes('mode=quick'));
  if (!quick) { await new Promise(resolve => setTimeout(resolve, 200)); quick = app.windows().find(page => page.url().includes('mode=quick')); }
  quick.on('pageerror', error => errors.push(error.message)); await quick.waitForSelector('body[data-ready="true"]');
  await quick.locator('#quick-title').fill('Мысль с изображением');
  await quick.locator('.tiptap').fill('Сохранить форматирование и изображение.');
  await quick.locator('.tiptap').press('Control+a'); await quick.locator('.tiptap').press('Control+b');
  await quick.locator('.tiptap').press('ArrowRight'); await quick.locator('.tiptap').press('End');
  await quick.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 320;
    const ctx = canvas.getContext('2d'), gradient = ctx.createLinearGradient(0, 0, 1000, 320); gradient.addColorStop(0, '#172b48'); gradient.addColorStop(1, '#294e7a'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1000, 320);
    ctx.fillStyle = '#468cf0'; ctx.beginPath(); ctx.arc(805, 160, 160, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#97c0ff'; ctx.beginPath(); ctx.arc(805, 160, 88, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaf2ff'; ctx.font = '500 40px Segoe UI'; ctx.fillText('Сначала - мысль.', 44, 154); ctx.fillStyle = '#88a7d1'; ctx.font = '22px Segoe UI'; ctx.fillText('Для всего остального будет время.', 46, 196);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const transfer = new DataTransfer(); transfer.items.add(new File([blob], 'test.png', { type: 'image/png' }));
    document.querySelector('.tiptap').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
  });
  await quick.locator('.tiptap img').waitFor(); await flush(quick);
  await quick.locator('.tiptap img').click(); await quick.getByTitle('Изображение: половина / полная ширина').click(); await flush(quick);
  assert.ok(new Store(folder).state.draft.doc.content.some(n => n.type === 'image'));
  assert.ok(new Store(folder).state.draft.doc.content.find(n => n.type === 'image').attrs.width > 100);
  await quick.screenshot({ path: path.join(artifacts, 'quick.png') });
  await quick.keyboard.press('Escape');
  await drawer(library);await library.locator('#quick-capture').click(); await quick.waitForSelector('.tiptap img');
  await quick.locator('#capture').click();
  await library.waitForFunction(() => [...document.querySelectorAll('.tree-title')].some(el => el.textContent === 'Мысль с изображением'));
  const afterCapture = new Store(folder); assert.equal(afterCapture.state.notes.length, 3); assert.equal(afterCapture.state.draft.text, '');
  await app.close();
  library = await launch();
  await drawer(library);await library.locator('.tree-row').filter({ hasText: 'Мысль с изображением' }).click();
  await library.locator('#library-editor img').waitFor(); assert.ok(await library.locator('#library-editor strong').count());
  assert.deepEqual(errors, []);
  await library.locator('#note-title').fill('Сохранить перед выходом');
  await app.close();
  assert.ok(new Store(folder).state.notes.some(note => note.title === 'Сохранить перед выходом'));
  console.log('PASS: rich editor, autosave, search, favorite, archive, trash/restore, quick capture, pasted image, image resize, draft, restart, flush on exit, no renderer errors');
})().catch(async error => { console.error(error); process.exitCode = 1; if (app) { try { await app.close(); } catch {} } }).finally(() => { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); });

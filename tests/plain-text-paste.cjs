const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Store } = require('../electron/storage.cjs');
const { plainDoc } = require('../electron/document.cjs');
const { select, drawer } = require('./ui-helpers.cjs');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-plain-paste-'));
new Store(home).saveNote({ title: 'Вставка', text: 'Исходный текст', doc: plainDoc('Исходный текст') });
let app, page;
const errors = [];
async function clipboard(text, html) {
  await app.evaluate(({ clipboard, ClipboardItem }, data) => clipboard.write([
    new ClipboardItem({ 'text/plain': data.text, 'text/html': data.html }),
  ]), { text, html });
}
async function paste(text, html, keys = 'Control+Shift+v') {
  await clipboard(text, html);
  await page.keyboard.press(keys);
}
(async () => {
  const env = { ...process.env, FIESTA_TEST: '1', FIESTA_NOTES_HOME: home };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ args: ['.'], env });
  await app.firstWindow();
  for (let i = 0; i < 60; i++) {
    page = app.windows().find(w => w.url().includes('mode=library'));
    if (page) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  page.on('pageerror', error => errors.push(error.message));
  await page.waitForSelector('body[data-ready=true]');
  await select(page, 'Вставка');
  const editor = page.locator('#library-editor .tiptap');
  await editor.click(); await page.keyboard.press('Control+a');
  const text = '# Заголовок\r\n\r\n**Без стиля** <b>буквально</b>\r\n';
  await paste(text, '<h1 style="color:red"><strong>Форматированный HTML</strong></h1>');
  await page.waitForFunction(() => document.querySelector('#library-editor .tiptap').textContent.includes('буквально'));
  assert.deepEqual(await editor.locator(':scope > p').allTextContents(), ['# Заголовок', '', '**Без стиля** <b>буквально</b>', '']);
  assert.equal(await editor.locator('strong,b,em,mark,h1,img,[style]').count(), 0);
  await page.keyboard.press('Control+z');
  assert.equal(await editor.textContent(), 'Исходный текст');
  await page.keyboard.press('Control+y');
  assert.equal(await editor.locator(':scope > p').count(), 4);

  // The local writing style is inherited; source styles never are.
  await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace');
  await page.keyboard.press('Control+b');
  await paste('Локальный стиль', '<i style="font-size:40px">Другой текст</i>');
  assert.equal(await editor.locator('strong').textContent(), 'Локальный стиль');
  assert.equal(await editor.locator('i,em,[style]').count(), 0);

  // Ordinary paste still imports rich text after the modifier keys are released.
  await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace');
  await paste('Обычная вставка', '<p><em>Обычная вставка</em></p>', 'Control+v');
  assert.equal(await editor.locator('em').textContent(), 'Обычная вставка');

  await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace');
  await page.keyboard.press('Control+Alt+c');
  await paste('Строка 1\r\n\r\nСтрока 3', '<h1>Не вставлять</h1>');
  assert.equal(await editor.locator('pre code').textContent(), 'Строка 1\n\nСтрока 3');
  await page.keyboard.press('Control+z');
  assert.equal(await editor.locator('pre code').textContent(), '');

  await drawer(page); await page.locator('#settings-button').click();
  const row = page.locator('.shortcut-row').filter({ hasText: 'Вставить без форматирования' });
  assert.deepEqual(await row.locator('kbd').allTextContents(), ['Ctrl', 'Shift', 'V']);
  assert.deepEqual(errors, []);
  console.log('PASS: native Ctrl+Shift+V ignores HTML and Markdown, preserves blank/trailing lines and local marks, undo/redo works, rich Ctrl+V remains intact, About shows individual keycaps.');
})().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => { if (app) await app.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); });

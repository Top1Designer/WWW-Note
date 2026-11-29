const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Store } = require('../electron/storage.cjs');
const { plainDoc } = require('../electron/document.cjs');
const { collectExport, toMarkdown, toPlainText, toPrintHtml, imageAsset } = require('../electron/export.cjs');
const { countStatistics } = require('../electron/statistics.cjs');
function fixture(t) { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-export-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); return new Store(folder); }
test('book export follows mixed tree order and skips deleted subtrees', t => {
  const store = fixture(t), root = store.createFolder('Книга'), child = store.createFolder('Часть', root.id);
  const first = store.saveNote({ title: 'Глава 1', text: 'Один', doc: plainDoc('Один'), parentId: root.id }), second = store.saveNote({ title: 'Глава 2', text: 'Два', doc: plainDoc('Два'), parentId: child.id });
  const deleted = store.createFolder('Удалённая', root.id); store.saveNote({ title: 'Не экспортировать', text: 'Секрет', doc: plainDoc('Секрет'), parentId: deleted.id }); store.removeFolder(deleted.id);
  store.moveNode('document', first.id, root.id, child.id);
  const before = fs.readFileSync(store.file, 'utf8'), book = collectExport(store, { scope: 'folder', id: root.id });
  assert.deepEqual(book.entries.map(entry => entry.title), ['Глава 1', 'Часть', 'Глава 2']); assert.equal(book.entries[2].id, second.id);
  const markdown = toMarkdown(book); assert.ok(markdown.startsWith('# Книга\n')); assert.ok(markdown.includes('## Глава 1')); assert.ok(markdown.includes('### Глава 2')); assert.ok(!markdown.includes('Секрет'));
  assert.equal(fs.readFileSync(store.file, 'utf8'), before); assert.ok(toPlainText(book).includes('Два'));
});
test('Markdown, text and print preserve text, formatting and embedded image content', t => {
  const store = fixture(t), source = 'data:image/png;base64,AQID';
  const doc = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Раздел' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Жирный', marks: [{ type: 'bold' }] }, { type: 'text', text: ' и курсив', marks: [{ type: 'italic' }] }] },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [plainDoc('Сделано').content[0]] }] },
    { type: 'codeBlock', content: [{ type: 'text', text: 'const value = "```";' }] },
    { type: 'image', attrs: { src: source, alt: 'Фото' } },
  ] };
  const note = store.saveNote({ title: '<script>alert(1)</script>', text: 'Жирный и курсив', doc }), book = collectExport(store, { scope: 'document', id: note.id });
  const assets = []; const markdown = toMarkdown(book, source => { const image = imageAsset(source); assets.push(image); return 'assets/' + image.name; });
  assert.ok(markdown.includes('**Жирный**')); assert.ok(markdown.includes(' *и курсив*')); assert.ok(markdown.includes('- [x] Сделано')); assert.ok(markdown.includes('````')); assert.ok(markdown.includes('![Фото](assets/image-'));
  assert.deepEqual(assets[0].data, Buffer.from([1, 2, 3]));
  const html = toPrintHtml(book); assert.ok(!html.includes('<script>')); assert.ok(html.includes('&lt;script&gt;')); assert.ok(html.includes('<strong>Жирный</strong>')); assert.ok(html.includes(source)); assert.ok(html.includes('size:A4')); assert.ok(!html.includes('editor-toolbar'));
  const plain = toPlainText(book); assert.ok(plain.includes('[x] Сделано')); assert.ok(plain.includes('[Изображение: Фото]')); assert.ok(!plain.includes('data:image'));
});
test('empty folders, trashed documents, invalid scopes and non-embedded images fail explicitly', t => {
  const store = fixture(t), folder = store.createFolder('Пустая'), note = store.saveNote({ title: 'Документ', text: 'Текст', doc: plainDoc('Текст') });
  assert.throws(() => collectExport(store, { scope: 'folder', id: folder.id })); store.setFlag(note.id, 'deleted'); assert.throws(() => collectExport(store, { scope: 'document', id: note.id })); assert.throws(() => collectExport(store, { scope: '../', id: 'x' })); assert.throws(() => imageAsset('https://example.com/image.png'));
});
test('statistics handle Cyrillic, empty documents, Unicode graphemes and reading time', () => {
  assert.deepEqual(countStatistics(''), { words: 0, characters: 0, readingMinutes: 0 });
  assert.deepEqual(countStatistics('Привет, мир!'), { words: 2, characters: 12, readingMinutes: 1 });
  assert.equal(countStatistics('👩‍💻').characters, 1); assert.equal(countStatistics('слово '.repeat(201)).readingMinutes, 2);
});

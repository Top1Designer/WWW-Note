const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../electron/storage.cjs');
const { plainDoc } = require('../electron/document.cjs');
function fixture(t) { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-v3-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); return folder; }
const input = { title: 'Мысль 🌙', text: 'Строка 1\nСтрока 2', doc: plainDoc('Строка 1\nСтрока 2') };
test('persists Unicode, formatting, images and flags across restart', t => {
  const folder = fixture(t), store = new Store(folder);
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Жирный', marks: [{ type: 'bold' }] }] }, { type: 'image', attrs: { src: 'data:image/png;base64,aGVsbG8=' } }] };
  const note = store.saveNote({ ...input, doc }); store.setFlag(note.id, 'starred'); store.setFlag(note.id, 'archived'); store.setFlag(note.id, 'deleted');
  const loaded = new Store(folder).getNote(note.id); assert.deepEqual(loaded.doc, doc); assert.equal(loaded.title, input.title); assert.equal(loaded.starred, true); assert.equal(loaded.archived, true); assert.equal(loaded.deleted, true);
  store.setFlag(note.id, 'deleted'); assert.equal(new Store(folder).state.notes[0].deleted, false);
});
test('capture creates note and clears draft atomically', t => {
  const folder = fixture(t), store = new Store(folder); store.saveDraft(input); store.saveNote({ ...input, capture: true });
  const loaded = new Store(folder); assert.equal(loaded.state.notes.length, 1); assert.equal(loaded.state.draft.text, ''); assert.ok(fs.existsSync(store.file + '.bak'));
});
test('failed write retains draft and in-memory state', t => {
  const store = new Store(fixture(t)); store.saveDraft(input); const before = store.snapshot();
  fs.mkdirSync(store.file + '.tmp'); assert.throws(() => store.saveNote({ ...input, capture: true })); assert.deepEqual(store.snapshot(), before);
});
test('recovers good backup while preserving damaged original', t => {
  const folder = fixture(t), store = new Store(folder); store.saveNote(input); store.saveDraft(input); fs.writeFileSync(store.file, '{broken');
  const recovered = new Store(folder); assert.equal(recovered.state.notes.length, 1); assert.ok(recovered.recovery); assert.ok(fs.readdirSync(folder).some(file => file.includes('.damaged-')));
  recovered.saveDraft(input); assert.doesNotThrow(() => JSON.parse(fs.readFileSync(store.file + '.bak', 'utf8')));
});
test('corruption without backup prevents overwrite', t => {
  const folder = fixture(t); fs.writeFileSync(path.join(folder, 'data-v3.json'), 'broken'); assert.throws(() => new Store(folder)); assert.equal(fs.readFileSync(path.join(folder, 'data-v3.json'), 'utf8'), 'broken');
});
test('starts empty and leaves old notes and draft untouched', t => {
  const folder = fixture(t); const old = JSON.stringify([{ Id: 'old-id', Title: 'Старая', Body: 'Текст', Created: '/Date(1700000000000)/', Star: true }]);
  fs.writeFileSync(path.join(folder, 'notes.json'), old); fs.writeFileSync(path.join(folder, 'draft.txt'), '\uFEFFЧерновик');
  const store = new Store(folder); assert.equal(store.state.notes.length, 0); assert.equal(store.state.draft.text, ''); store.persist(store.snapshot()); assert.equal(fs.readFileSync(path.join(folder, 'notes.json'), 'utf8'), old);
});
test('rejects remote image URLs and unknown actions without changing storage', t => {
  const store = new Store(fixture(t)), before = store.snapshot(); assert.throws(() => store.saveNote({ ...input, doc: { type: 'image', attrs: { src: 'https://example.com/a.png' } } })); assert.throws(() => store.setFlag('x', '__proto__')); assert.deepEqual(store.snapshot(), before);
});
test('nested projects, rename, cross-folder moves and sibling order persist', t => {
  const folder = fixture(t), store = new Store(folder), book = store.createFolder('Книга 1'), part = store.createFolder('Часть 1', book.id), drafts = store.createFolder('Черновики');
  const chapter1 = store.saveNote({ ...input, title: 'Глава 1', parentId: part.id }), chapter2 = store.saveNote({ ...input, title: 'Глава 2', parentId: part.id });
  store.renameFolder(part.id, 'Первая часть'); store.moveNode('document', chapter2.id, part.id, chapter1.id);
  store.moveNode('folder', part.id, drafts.id);
  const reloaded = new Store(folder); assert.equal(reloaded.state.folders.find(f => f.id === part.id).title, 'Первая часть'); assert.equal(reloaded.state.folders.find(f => f.id === part.id).parentId, drafts.id);
  assert.deepEqual(reloaded.state.notes.filter(n => n.parentId === part.id).sort((a, b) => a.order - b.order).map(n => n.id), [chapter2.id, chapter1.id]);
  reloaded.moveNode('document', chapter1.id, null); reloaded.saveNote({ ...input, id: chapter1.id, parentId: part.id }); assert.equal(new Store(folder).state.notes.find(n => n.id === chapter1.id).parentId, null);
});
test('folder cycles and invalid destinations never change memory or disk', t => {
  const store = new Store(fixture(t)), a = store.createFolder('A'), b = store.createFolder('B', a.id), before = store.snapshot(), disk = fs.readFileSync(store.file, 'utf8');
  assert.throws(() => store.moveNode('folder', a.id, b.id)); assert.throws(() => store.moveNode('folder', a.id, a.id)); assert.throws(() => store.moveNode('folder', b.id, 'missing'));
  assert.deepEqual(store.snapshot(), before); assert.equal(fs.readFileSync(store.file, 'utf8'), disk);
});
test('folder trash/restore includes subtree and preserves previous independent deletions', t => {
  const store = new Store(fixture(t)), folder = store.createFolder('Книга'), child = store.createFolder('Часть', folder.id), note = store.saveNote({ ...input, parentId: child.id }), earlier = store.saveNote({ ...input, parentId: child.id });
  store.setFlag(earlier.id, 'deleted'); store.removeFolder(folder.id); assert.ok(store.state.folders.every(f => f.deleted)); assert.ok(store.state.notes.every(n => n.deleted));
  assert.throws(() => store.saveNote({ ...input, parentId: folder.id })); store.restoreFolder(folder.id);
  assert.ok(store.state.folders.every(f => !f.deleted)); assert.equal(store.state.notes.find(n => n.id === note.id).deleted, false); assert.equal(store.state.notes.find(n => n.id === earlier.id).deleted, true);
});
test('a document restored separately from a deleted project returns to root', t => {
  const store = new Store(fixture(t)), folder = store.createFolder('Папка'), note = store.saveNote({ ...input, parentId: folder.id }); store.removeFolder(folder.id); store.setFlag(note.id, 'deleted');
  assert.equal(store.state.notes[0].parentId, null); assert.equal(store.state.notes[0].deleted, false);
});
test('documents are separate files, lazily read, with independent recovery', t => {
  const folder = fixture(t), store = new Store(folder), first = store.saveNote(input), second = store.saveNote(input);
  store.saveNote({ ...input, id: first.id, title: 'Новая версия' });
  assert.equal(store.snapshot().notes[0].doc, undefined); assert.equal(JSON.parse(fs.readFileSync(store.file, 'utf8')).notes[0].doc, undefined);
  fs.writeFileSync(store.documentPath(second.id), 'broken'); const reloaded = new Store(folder); assert.equal(reloaded.getNote(first.id).title, 'Новая версия'); assert.throws(() => reloaded.getNote(second.id));
  fs.writeFileSync(store.documentPath(first.id), 'broken'); assert.equal(reloaded.getNote(first.id).title, input.title); assert.ok(fs.readdirSync(store.documents).some(name => name.includes('.damaged-')));
});
test('failed index save rolls document content back and retains in-memory state', t => {
  const store = new Store(fixture(t)), note = store.saveNote(input), before = store.snapshot(), content = store.getNote(note.id); fs.mkdirSync(store.file + '.tmp');
  assert.throws(() => store.saveNote({ ...input, id: note.id, title: 'Не записано', doc: plainDoc('Изменение') })); assert.deepEqual(store.snapshot(), before); assert.deepEqual(store.getNote(note.id), content);
});
test('v2 data is not imported or modified', t => {
  const folder = fixture(t); const previous = { version: 2, notes: [{ id: 'from-v2', ...input, created: new Date().toISOString(), updated: new Date().toISOString(), starred: true }], draft: input };
  const source = JSON.stringify(previous); fs.writeFileSync(path.join(folder, 'data-v2.json'), source);
  const store = new Store(folder); store.persist(store.snapshot()); const loaded = new Store(folder);
  assert.equal(loaded.state.version, 3); assert.equal(loaded.state.notes.length, 0); assert.equal(loaded.state.draft.text, ''); assert.equal(fs.readFileSync(path.join(folder, 'data-v2.json'), 'utf8'), source);
});
test('writing preferences persist separately without changing documents or project index', t => {
  const folder = fixture(t), store = new Store(folder), note = store.saveNote(input);
  const index = fs.readFileSync(store.file, 'utf8'), content = fs.readFileSync(store.documentPath(note.id), 'utf8');
  assert.deepEqual(store.getPreferences(), { font: 'sans', fontSize: 17 });
  store.savePreferences({ font: 'serif' }); store.savePreferences({ fontSize: 21 });
  assert.deepEqual(new Store(folder).getPreferences(), { font: 'serif', fontSize: 21 });
  assert.equal(fs.readFileSync(store.file, 'utf8'), index); assert.equal(fs.readFileSync(store.documentPath(note.id), 'utf8'), content);
  assert.throws(() => store.savePreferences({ font: 'remote-font' })); assert.throws(() => store.savePreferences({ fontSize: 90 })); assert.throws(() => store.savePreferences({ script: 'x' }));
  const before = store.getPreferences(); fs.mkdirSync(store.preferencesFile + '.tmp'); assert.throws(() => store.savePreferences({ fontSize: 18 })); assert.deepEqual(store.getPreferences(), before);
});

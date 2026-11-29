const {t,lt,locale}=require('./localization.cjs');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { plainDoc } = require('./document.cjs');
const { fonts, validateTypography } = require('./style-options.cjs');
const { countStatistics } = require('./statistics.cjs');
const emptyDraft = () => ({ title: '', text: '', doc: plainDoc('') });
const hasImages = doc => doc.type === 'image' || !!doc.content?.some(hasImages);
const defaultPreferences = () => ({ font: 'sans', fontSize: 17 });
function validatePreferences(value) {
  validateTypography(value);
  if(value.language!==undefined&&!['ru','en','auto'].includes(value.language))throw new Error(t('Неизвестный язык.'));
  if(value.theme!==undefined&&!['dark','light','auto'].includes(value.theme))throw new Error(t('Неизвестная тема.'));
  for(const key of ['ambientAnimation','quickSwitcher'])if(value[key]!==undefined&&typeof value[key]!=='boolean')throw new Error(t('Некорректная настройка внешнего вида.'));
  if(value.backgroundImage!==undefined&&value.backgroundImage!==null&&(typeof value.backgroundImage!=='string'||value.backgroundImage.length>8*1024*1024||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.backgroundImage)))throw new Error(t('Некорректное фоновое изображение.'));
  if(value.backgroundName!==undefined&&(typeof value.backgroundName!=='string'||value.backgroundName.length>255))throw new Error(t('Некорректное имя фонового изображения.'));
  for(const [key,max]of [['backgroundBlur',40],['backgroundDim',90],['sidebarTransparency',100],['sidebarBlur',40]])if(value[key]!==undefined&&(!Number.isInteger(value[key])||value[key]<0||value[key]>max))throw new Error(t('Некорректная настройка фона.'));
  for(const key of ['backgroundColor','sidebarColor','lastHighlight'])if(value[key]!==undefined&&value[key]!==null&&(typeof value[key]!=='string'||!/^#[0-9a-f]{6}$/i.test(value[key])))throw new Error(t('Некорректный цвет. Используйте HEX: #RRGGBB.'));
  return { ...value, font: value.font, fontSize: value.fontSize };
}

function validateDocument(doc, depth = 0, budget = { count: 0 }) {
  if (!doc || typeof doc !== 'object' || depth > 80 || ++budget.count > 500000) throw new Error(t('Некорректный документ.'));
  const types = ['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'hardBreak', 'horizontalRule', 'image', 'taskList', 'taskItem'];
  if (!types.includes(doc.type)) throw new Error(t('Неизвестный элемент документа.'));
  if (doc.type === 'text' && typeof doc.text !== 'string') throw new Error(t('Некорректный текст.'));
  if (doc.type === 'image' && !/^data:image\/(png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/.test(doc.attrs?.src || '')) throw new Error(t('Изображение должно храниться внутри документа.'));
  if (doc.type === 'image' && doc.attrs?.originalSrc && !/^data:image\/(png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/.test(doc.attrs.originalSrc)) throw new Error(t('Оригинал изображения должен храниться внутри документа.'));
  for (const child of doc.content || []) validateDocument(child, depth + 1, budget);
  return doc;
}
function validateState(state) {
  if (state?.version !== 3 || !Array.isArray(state.notes) || !Array.isArray(state.folders) || typeof state.draft?.title !== 'string') throw new Error(t('Некорректный индекс документов.'));
  validateDocument(state.draft.doc);
  if(state.recentDocuments!==undefined&&(!Array.isArray(state.recentDocuments)||state.recentDocuments.some(id=>typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))))throw new Error(t('Некорректный список последних документов.'));
  const ids = new Set(), folders = new Map(state.folders.map(folder => [folder.id, folder]));
  for (const node of [...state.folders, ...state.notes]) {
    if (!node || !/^[a-zA-Z0-9_-]{1,100}$/.test(node.id) || ids.has(node.id) || typeof node.title !== 'string' || !Number.isFinite(node.order) || (node.parentId !== null && !folders.has(node.parentId))) throw new Error(t('Некорректная структура проекта.'));
    ids.add(node.id);
  }
  for (const folder of state.folders) {
    const ancestors = new Set([folder.id]); let parent = folder.parentId;
    while (parent !== null) { if (ancestors.has(parent) || ancestors.size > 40) throw new Error(t('Папку нельзя вложить в саму себя.')); ancestors.add(parent); parent = folders.get(parent).parentId; }
  }
  for (const note of state.notes) if (typeof note.text !== 'string') throw new Error(t('Некорректный текст документа.'));
  return state;
}
function atomicWrite(file, value, codec) {
  const temp = file + '.tmp', fd = fs.openSync(temp, 'w');
  try { fs.writeFileSync(fd, codec ? codec.encrypt(Buffer.from(JSON.stringify(value)), file) : JSON.stringify(value)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
  fs.renameSync(temp, file);
}
function recoverRead(file, validate, onRecover, codec) {
  const read = filename => { const data = fs.readFileSync(filename); return JSON.parse((codec ? codec.decrypt(data, file).toString('utf8') : data.toString('utf8')).replace(/^\uFEFF/, '')); };
  try { return validate(read(file)); }
  catch (error) {
    if (!fs.existsSync(file)) throw new Error(t('Файл документа не найден: ') + path.basename(file));
    fs.copyFileSync(file, `${file}.damaged-${Date.now()}`);
    if (!fs.existsSync(file + '.bak')) throw new Error(t('Не удалось прочитать ') + path.basename(file) + t('. Исходный файл сохранён. ') + error.message);
    const backup = validate(read(file + '.bak'));
    fs.copyFileSync(file + '.bak', file); onRecover?.(); return backup;
  }
}
class Store {
  constructor(folder, codec = null) {
    this.codec = codec;
    this.snapshotTimes=new Map();
    this.folder = folder; this.file = path.join(folder, 'data-v3.json'); this.documents = path.join(folder, 'documents');
    fs.mkdirSync(this.documents, { recursive: true }); this.recovery = null; this.state = this.load();
    this.preferencesFile = path.join(folder, 'preferences.json');
    this.preferences = fs.existsSync(this.preferencesFile) ? recoverRead(this.preferencesFile, validatePreferences, null, this.codec) : defaultPreferences();
  }
  documentPath(id) { if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error(t('Некорректный идентификатор.')); return path.join(this.documents, id + '.json'); }
  load() {
    if (fs.existsSync(this.file)) return recoverRead(this.file, validateState, () => { this.recovery = t('Восстановлен резервный индекс документов. Повреждённый файл сохранён отдельно.'); }, this.codec);
    // Start clean. Older note stores are intentionally neither read nor imported.
    return validateState({ version: 3, notes: [], folders: [], draft: emptyDraft() });
  }
  persist(next) { validateState(next); atomicWrite(this.file, next, this.codec); this.state = next; }
  snapshot() { return structuredClone(this.state); }
  getPreferences() { return structuredClone(this.preferences); }
  savePreferences(patch) {
    if (!patch || typeof patch !== 'object' || Object.keys(patch).some(key => !['language','font', 'fontSize','lineHeight','edgeNavigation','lastHighlight','typewriter','paragraphFocus','dailyGoal','dailyProgress','theme','ambientAnimation','quickSwitcher','backgroundImage','backgroundName','backgroundBlur','backgroundDim','sidebarTransparency','sidebarBlur','backgroundColor','sidebarColor'].includes(key))) throw new Error(t('Неизвестная настройка отображения.'));
    for (const key of ['typewriter','paragraphFocus','edgeNavigation','ambientAnimation','quickSwitcher']) if (key in patch && typeof patch[key] !== 'boolean') throw new Error(t('Некорректная настройка.'));
    if('theme' in patch&&!['dark','light','auto'].includes(patch.theme))throw new Error(t('Неизвестная тема.'));
    if ('dailyGoal' in patch && (!Number.isInteger(patch.dailyGoal) || patch.dailyGoal < 0 || patch.dailyGoal > 1000000)) throw new Error(t('Некорректная цель.'));
    const next = validatePreferences({ ...this.preferences, ...patch });
    atomicWrite(this.preferencesFile, next, this.codec); this.preferences = next; return this.getPreferences();
  }
  getNote(id) {
    const note = this.state.notes.find(note => note.id === id); if (!note) throw new Error(t('Документ не найден.'));
    const content = recoverRead(this.documentPath(id), value => { validateDocument(value.doc); if (value.id !== id || typeof value.text !== 'string' || typeof value.title !== 'string') throw new Error(t('Некорректный файл документа.')); return value; }, null, this.codec);
    // The document is authoritative if a crash occurred before the index write.
    return { ...structuredClone(note), ...content };
  }
  recordOpened(id){const note=this.state.notes.find(note=>note.id===id&&!note.deleted);if(!note)throw new Error(t('Документ недоступен.'));const recentDocuments=[id,...(this.state.recentDocuments||[]).filter(value=>value!==id)].slice(0,20);if(this.state.lastOpenedId!==id||this.state.recentDocuments?.[0]!==id)this.persist({...this.state,lastOpenedId:id,recentDocuments});return {lastOpenedId:id,recentDocuments};}
  checkParent(parentId) { if (parentId !== null && !this.state.folders.some(folder => folder.id === parentId && !folder.deleted)) throw new Error(t('Папка не найдена или находится в корзине.')); }
  nextOrder(parentId) { return Math.max(-1, ...[...this.state.notes, ...this.state.folders].filter(node => node.parentId === parentId).map(node => node.order)) + 1; }
  saveNote(input) {
    if (typeof input?.title !== 'string' || typeof input?.text !== 'string') throw new Error(t('Некорректный документ.')); validateDocument(input.doc);
    const existing = this.state.notes.find(note => note.id === input.id); if (existing?.deleted) throw new Error(t('Сначала восстановите документ из корзины.'));
    if (input.id && !existing) throw new Error(t('Документ не найден.'));
    const parentId = existing ? existing.parentId : input.parentId ?? null; this.checkParent(parentId);
    const now = new Date().toISOString();
    const note = { ...existing, id: existing?.id || crypto.randomUUID(), created: existing?.created || now, updated: now, starred: existing?.starred || false, archived: existing?.archived || false, deleted: false, title: input.title.slice(0, 500), text: input.text, hasImages: hasImages(input.doc), parentId, order: existing?.order ?? this.nextOrder(parentId) };
    const next = { ...this.state, notes: [...this.state.notes] };
    const day = new Date().toLocaleDateString('en-CA');
    if (input.trackWriting) { const delta = countStatistics(input.text).words - countStatistics(existing?.text || '').words; const days = { ...(this.state.writingDays || {}) }; days[day] = (days[day] || 0) + delta; next.writingDays = Object.fromEntries(Object.entries(days).sort().slice(-45)); }
    if (existing) next.notes[next.notes.findIndex(n => n.id === note.id)] = note; else next.notes.push(note);
    if (input.capture) next.draft = emptyDraft();
    const file = this.documentPath(note.id), old = fs.existsSync(file) ? fs.readFileSync(file) : null;
    if (existing && JSON.stringify(this.getNote(existing.id).doc) !== JSON.stringify(input.doc)) this.autoSnapshot(existing.id);
    atomicWrite(file, { id: note.id, title: note.title, text: note.text, updated: note.updated, doc: input.doc }, this.codec);
    try { this.persist(next); }
    catch (error) { if (old) fs.writeFileSync(file, old); else fs.unlinkSync(file); throw error; }
    return { ...structuredClone(note), todayWords: next.writingDays?.[day] || 0 };
  }
  setFlag(id, flag) {
    if (!['starred', 'archived', 'deleted'].includes(flag)) throw new Error(t('Неизвестное действие.'));
    const next = this.snapshot(), note = next.notes.find(note => note.id === id); if (!note) throw new Error(t('Документ не найден.'));
    note[flag] = !note[flag];
    if (flag === 'deleted') {
      delete note.deletedBy;
      if (!note.deleted && next.folders.find(folder => folder.id === note.parentId)?.deleted) { note.parentId = null; note.order = this.nextOrder(null); }
    }
    this.persist(next); return structuredClone(note);
  }
  saveDraft(draft) { if (typeof draft?.title !== 'string' || typeof draft?.text !== 'string') throw new Error(t('Некорректный черновик.')); validateDocument(draft.doc); this.persist({ ...this.state, draft: structuredClone(draft) }); }
  setTypography(id, value) { const typography = validateTypography(value), next = this.snapshot(), note = next.notes.find(n => n.id === id); if (!note || note.deleted) throw new Error(t('Документ недоступен.')); note.typography = typography; this.persist(next); return typography; }
  setGoal(id, target) { if (!Number.isInteger(target) || target < 0 || target > 1000000) throw new Error(t('Некорректная цель.')); const next = this.snapshot(), note = next.notes.find(n => n.id === id); if (!note) throw new Error(t('Документ не найден.')); note.wordGoal = target; this.persist(next); }
  historyPath(id) { this.documentPath(id); return path.join(this.folder, 'history', id + '.json'); }
  historyDirectory(id){this.documentPath(id);return path.join(this.folder,'history',id);}
  historyIndex(id){return path.join(this.historyDirectory(id),'index.json');}
  revisionPath(id,revision){if(!/^[\w-]{1,100}$/.test(revision))throw new Error(t('Некорректная версия.'));return path.join(this.historyDirectory(id),revision+'.json');}
  legacyHistory(id){const file=this.historyPath(id);return fs.existsSync(file)?recoverRead(file,value=>{if(!Array.isArray(value))throw new Error(t('Некорректная история.'));return value;},null,this.codec):[];}
  listHistory(id){const index=this.historyIndex(id);if(!fs.existsSync(index))return this.legacyHistory(id).map(({document,...entry})=>({...entry,title:document.title}));return recoverRead(index,value=>{if(!Array.isArray(value))throw new Error(t('Некорректный индекс истории.'));for(const entry of value){this.revisionPath(id,entry.revision);if(typeof entry.created!=='string')throw new Error(t('Некорректная дата версии.'));}return value;},null,this.codec);}
  readSnapshot(id,revision){
    if(!this.listHistory(id).some(item=>item.revision===revision))throw new Error(t('Версия не найдена.'));
    if(!fs.existsSync(this.historyIndex(id))){const entry=this.legacyHistory(id).find(item=>item.revision===revision);validateDocument(entry.document.doc);return entry;}
    return recoverRead(this.revisionPath(id,revision),entry=>{if(entry.revision!==revision||entry.document?.id!==id)throw new Error(t('Некорректная версия.'));validateDocument(entry.document.doc);return entry;},null,this.codec);
  }
  history(id){return this.listHistory(id).map(item=>this.readSnapshot(id,item.revision));}
  snapshotDocument(id,manual=true){
    const document=this.getNote(id),directory=this.historyDirectory(id);fs.mkdirSync(directory,{recursive:true});
    if(!fs.existsSync(this.historyIndex(id))){const legacy=this.legacyHistory(id);for(const entry of legacy){if(entry.document?.id!==id)throw new Error(t('Некорректная история.'));validateDocument(entry.document.doc);atomicWrite(this.revisionPath(id,entry.revision),entry,this.codec);}atomicWrite(this.historyIndex(id),legacy.map(({document,...entry})=>({...entry,title:document.title})),this.codec);}
    const previous=this.listHistory(id),entry={revision:crypto.randomUUID(),created:new Date().toISOString(),manual,document};atomicWrite(this.revisionPath(id,entry.revision),entry,this.codec);
    let automatic=0;const next=[{revision:entry.revision,created:entry.created,manual,title:document.title},...previous].filter(item=>item.manual||++automatic<=50);
    atomicWrite(this.historyIndex(id),next,this.codec);this.snapshotTimes.set(id,Date.parse(entry.created));
    const retained=new Set([...next,...previous].map(item=>item.revision));for(const name of fs.readdirSync(directory)){const revision=name.replace(/\.json(?:\.bak)?$/,'');if(name!=='index.json'&&name!=='index.json.bak'&&/^[\w-]+\.json(?:\.bak)?$/.test(name)&&!retained.has(revision))fs.unlinkSync(path.join(directory,name));}
    return entry.revision;
  }
  autoSnapshot(id){if(!this.snapshotTimes.has(id))this.snapshotTimes.set(id,Date.parse(this.listHistory(id)[0]?.created)||0);if(Date.now()-this.snapshotTimes.get(id)>180000)this.snapshotDocument(id,false);}
  restoreSnapshot(id,revision){const entry=this.readSnapshot(id,revision);this.snapshotDocument(id,true);return this.saveNote({...entry.document,id});}
  createFolder(title, parentId = null) {
    this.checkParent(parentId); if (typeof title !== 'string' || !title.trim()) throw new Error(t('Введите название папки.'));
    const folder = { id: crypto.randomUUID(), title: title.trim().slice(0, 200), parentId, order: this.nextOrder(parentId) };
    this.persist({ ...this.state, folders: [...this.state.folders, folder] }); return structuredClone(folder);
  }
  renameFolder(id, title) {
    if (typeof title !== 'string' || !title.trim()) throw new Error(t('Введите название папки.'));
    const next = this.snapshot(), folder = next.folders.find(folder => folder.id === id); if (!folder) throw new Error(t('Папка не найдена.')); folder.title = title.trim().slice(0, 200); this.persist(next);
  }
  removeFolder(id) {
    const next = this.snapshot(), folder = next.folders.find(folder => folder.id === id); if (!folder || folder.deleted) throw new Error(t('Папка не найдена.'));
    const descendants = new Set([id]); let changed = true;
    while (changed) { changed = false; for (const node of next.folders) if (descendants.has(node.parentId) && !descendants.has(node.id)) { descendants.add(node.id); changed = true; } }
    for (const node of [...next.folders, ...next.notes]) if ((descendants.has(node.id) || descendants.has(node.parentId)) && !node.deleted) { node.deleted = true; node.deletedBy = id; }
    this.persist(next);
  }
  restoreFolder(id) {
    const next = this.snapshot(), folder = next.folders.find(folder => folder.id === id); if (!folder?.deleted) throw new Error(t('Папка не найдена в корзине.'));
    const group = folder.deletedBy || id;
    const descendants = new Set([id]); let changed = true;
    while (changed) { changed = false; for (const node of next.folders) if (descendants.has(node.parentId) && !descendants.has(node.id)) { descendants.add(node.id); changed = true; } }
    for (const node of [...next.folders, ...next.notes]) if ((descendants.has(node.id) || descendants.has(node.parentId)) && node.deletedBy === group) { node.deleted = false; delete node.deletedBy; }
    if (folder.parentId && next.folders.find(node => node.id === folder.parentId)?.deleted) folder.parentId = null;
    this.persist(next);
  }
  moveNode(kind, id, parentId, beforeId = null) {
    if (!['folder', 'document'].includes(kind)) throw new Error(t('Неизвестный элемент.')); this.checkParent(parentId);
    const next = this.snapshot(), all = [...next.folders, ...next.notes], node = (kind === 'folder' ? next.folders : next.notes).find(node => node.id === id);
    if (!node || node.deleted) throw new Error(t('Элемент не найден или находится в корзине.')); if (id === beforeId) return;
    if (beforeId && !all.some(node => node.id === beforeId && node.parentId === parentId)) throw new Error(t('Место вставки не найдено.'));
    const oldParent = node.parentId; node.parentId = parentId;
    const siblings = all.filter(n => n.id !== id && n.parentId === parentId).sort((a, b) => a.order - b.order);
    const at = beforeId ? siblings.findIndex(n => n.id === beforeId) : siblings.length; siblings.splice(at, 0, node); siblings.forEach((n, index) => { n.order = index; });
    if (oldParent !== parentId) all.filter(n => n.parentId === oldParent).sort((a, b) => a.order - b.order).forEach((n, index) => { n.order = index; });
    // Validation rejects cycles and excessive nesting before anything is written.
    this.persist(next);
  }
}
module.exports = { Store, validateDocument, validateState };

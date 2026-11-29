import {t,lt,locale} from './localization.js';
import './custom-select.js';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { EditableImage, setupMediaEditor } from './media-editor.js';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TextStyleKit } from '@tiptap/extension-text-style';
import { PastelHighlight, setupHighlight } from './highlight.js';
import TextAlign from '@tiptap/extension-text-align';
import { ProjectTree } from './tree.js';
import { EditorState } from '@tiptap/pm/state';
import { setupWriting } from './writing.js';
import { ParagraphFocus, setupExperience } from './experience.js';
import { DocumentSearch, setupDocumentNavigation } from './document-navigation.js';
import { setupExport } from './export-menu.js';
import { countStatistics } from '../electron/statistics.cjs';
import { icon, mountStaticIcons } from './icons.js';
import { setupShell } from './shell.js';
import { setupEditorMenus } from './editor-menus.js';
import {setupAppearance} from './appearance.js';
import {setupQuickSwitcher} from './quick-switcher.js';
import {prepareDialogs} from './dialog-layout.js';
import {setupAbout} from './about.js';
import {plainTextPasteEvents} from './plain-text-paste.js';

const api = window.fiesta;
const $ = selector => document.querySelector(selector);
const mode = new URLSearchParams(location.search).get('mode') === 'quick' ? 'quick' : 'library';
const quickMode = mode === 'quick';
document.title = quickMode ? t('Записать мысль · WWW Note') : 'WWW Note';
document.body.classList.toggle('quick-mode', quickMode);
$('#' + mode).hidden = false;
mountStaticIcons();
$('#search-icon').innerHTML = icon('search');
$('#settings-button').innerHTML = icon('settings') + t('<span>О приложении</span>');
$('#star-note').innerHTML = icon('star'); $('#archive-note').innerHTML = icon('archive'); $('#trash-note').innerHTML = icon('trash');

let state, selected = null, activeFolder = null, filter = 'all', dirty = false, revision = 0, timer, toastTimer, loadGuard = false, selectionRequest = 0;
let saveChain = Promise.resolve(), actionQueue = Promise.resolve();
const pendingMedia=new Set();
function runAction(action) { actionQueue = actionQueue.catch(() => {}).then(action); return actionQueue.catch(showError); }
const titleInput = $(quickMode ? '#quick-title' : '#note-title');
const statusElement = $(quickMode ? '#draft-status' : '#save-status');
const emptyDoc = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });
const tree = new ProjectTree($('#note-list'), {
  onSelect: id => runAction(async()=>{await selectNote(id);shell.close();editor.view.focus();}),
  onFolder: id => { activeFolder = id; renderList(); },
  onCreateDocument: id => runAction(() => createDocument(id)),
  onCreateFolder: id => runAction(() => createFolder(id)),
  onRename: node => runAction(() => renameNode(node)),
  onDelete: node => runAction(() => deleteNode(node)),
  onRestore: node => runAction(() => restoreNode(node)),
  onMove: (kind, id, parentId, beforeId) => runAction(() => moveNode(kind, id, parentId, beforeId)),
  onError: showError,
});

const editor = new Editor({
  element: $('#' + mode + '-editor'),
  extensions: [
    StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: false, protocols: ['https', 'http'] } }),
    DocumentSearch, ParagraphFocus,
    EditableImage.configure({ allowBase64: true, resize: { enabled: true, directions: ['bottom-left', 'bottom-right'], minWidth: 100, minHeight: 50, alwaysPreserveAspectRatio: true } }),
    Placeholder.configure({ placeholder: quickMode ? t('Мысль, идея, пара слов… Или вставь изображение.') : t('Продолжи мысль…') }),
    TaskList, TaskItem.configure({ nested: true }), PastelHighlight, TextStyleKit, TextAlign.configure({ types: ['heading', 'paragraph'] }),
  ],
  content: emptyDoc(),
  editorProps: {
    attributes: { 'aria-label': quickMode ? t('Текст быстрой записи') : t('Текст заметки'), spellcheck: 'false' },
    handleDOMEvents: plainTextPasteEvents(),
    handleKeyDown: (view, event) => {
      if (event.key !== 'Tab' || !view.editable) return false;
      event.preventDefault(); view.dispatch(view.state.tr.insertText('    ').scrollIntoView()); return true;
    },
    handlePaste: (_view, event) => {
      const files = [...(event.clipboardData?.files || [])].filter(file => file.type.startsWith('image/'));
      if (files.length) { event.preventDefault(); insertFiles(files).catch(showError); return true; }
      return false;
    },
    handleDrop: (_view, event) => {
      const files = [...(event.dataTransfer?.files || [])].filter(file => file.type.startsWith('image/'));
      if (files.length) { event.preventDefault(); const pos = editor.view.posAtCoords({ left: event.clientX, top: event.clientY }); if (pos) editor.commands.setTextSelection(pos.pos); insertFiles(files).catch(showError); return true; }
      return false;
    },
  },
  onUpdate: () => { changed(); updateToolbar(); },
  onSelectionUpdate: () => updateToolbar(),
});
// Never allow pasted image links to fetch remote content. All inserted images are embedded.
editor.on('transaction', () => {
  if (loadGuard) return;
  const invalid = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'image' && !node.attrs.src?.startsWith('data:image/')) invalid.push({ pos, size: node.nodeSize }); });
  if (invalid.length) { const tr = editor.state.tr; for (const node of invalid.reverse()) tr.delete(node.pos, node.pos + node.size); editor.view.dispatch(tr); toast(t('Вставь изображение из файла или буфера обмена.')); }
});
const tools = [
  { icon: 'bold', title: t('Жирный · Ctrl + B'), command: 'toggleBold', active: 'bold' },
  { icon: 'italic', title: t('Курсив · Ctrl + I'), command: 'toggleItalic', active: 'italic' },
  { icon: 'underline', title: t('Подчёркнутый · Ctrl + U'), command: 'toggleUnderline', active: 'underline' },
  { divider: true },
  { icon: 'heading1', title: t('Заголовок'), command: 'toggleHeading', args: { level: 1 }, active: 'heading' },
  { icon: 'heading2', title: t('Подзаголовок'), command: 'toggleHeading', args: { level: 2 }, active: 'heading' },
  { icon: 'heading3', title: t('Заголовок третьего уровня'), command: 'toggleHeading', args: { level: 3 }, active: 'heading' },
  { divider: true },
  { icon: 'bullet', title: t('Маркированный список'), command: 'toggleBulletList', active: 'bulletList' },
  { icon: 'ordered', title: t('Нумерованный список'), command: 'toggleOrderedList', active: 'orderedList' },
  { icon: 'task', title: t('Список задач'), command: 'toggleTaskList', active: 'taskList' },
  { icon: 'quote', title: t('Цитата'), command: 'toggleBlockquote', active: 'blockquote' },
  { icon: 'code', title: t('Блок кода'), command: 'toggleCodeBlock', active: 'codeBlock' },
  { divider: true },
  { icon: 'undo', title: t('Отменить · Ctrl + Z'), command: 'undo' },
  { icon: 'redo', title: t('Повторить · Ctrl + Y'), command: 'redo' },
];
const toolbarButtons = [];
const toolbar = $('#' + mode + '-toolbar');
let groupIndex = 0; const groupNames = [t('Текст'),t('Заголовки'),t('Структура'),t('История')];
function toolbarGroup(){const element=document.createElement('div');element.className='toolbar-group';element.setAttribute('role','group');element.setAttribute('aria-label',groupNames[groupIndex++]||t('Инструменты'));toolbar.append(element);return element;}
let currentGroup = toolbarGroup();
for (const tool of tools) {
  if (tool.divider) { currentGroup = toolbarGroup(); continue; }
  const button = document.createElement('button'); button.type = 'button'; button.title = tool.title; button.setAttribute('aria-label', tool.title); button.className = tool.className || '';
  if (tool.icon) button.innerHTML = icon(tool.icon); else button.textContent = tool.label;
  button.addEventListener('mousedown', event => event.preventDefault());
  button.addEventListener('click', () => editor.chain().focus()[tool.command](tool.args).run());
  currentGroup.append(button); toolbarButtons.push({ button, tool });
}
const marker = setupHighlight(editor,api,toolbar,()=>state?.preferences);
const media=setupMediaEditor(editor,toolbar,toast);
const imageButton = document.createElement('button'); imageButton.className = 'image-tool'; imageButton.innerHTML = icon('image') + t(' Фото'); imageButton.title = t('Вставить изображение · Ctrl + Shift + I'); imageButton.setAttribute('aria-label', t('Вставить изображение'));
imageButton.addEventListener('click', () => pickImages().catch(showError)); toolbar.append(imageButton);
const imageSizeButton = document.createElement('button'); imageSizeButton.textContent = '50%'; imageSizeButton.title = t('Изображение: половина / полная ширина'); imageSizeButton.hidden = true;
imageSizeButton.addEventListener('click', () => { const width = editor.getAttributes('image').width; editor.chain().focus().updateAttributes('image', { width: width ? null : Math.round(editor.view.dom.clientWidth / 2), height: null }).run(); }); toolbar.append(imageSizeButton);
media.context.append(imageSizeButton);imageButton.hidden=true;
const writing = setupWriting(api, editor, {getDocument:(id=selected)=>state?.notes?.find(n=>n.id===id),onPreferences:value=>{if(state)state.preferences=value;},setDocumentTypography:async(value,id=selected)=>{if(!id)throw new Error(t('Выберите документ.'));await flush();await api.setTypography(id,value);state.notes.find(n=>n.id===id).typography=value;}});
const navigation = setupDocumentNavigation(editor, { quick: quickMode, exitFocus: writing.exitFocus, showProjects: () => { filter = 'all'; renderNavigation(); renderList(); shell.open(); $('#search').focus(); $('#search').select(); } });
const exporter = setupExport(api, { getState: () => state, getSelected: () => selected, flush, report: toast });
const experience = setupExperience(api, editor, {
  getState:()=>state,getSelected:()=>selected,flush,notify:toast,exitFocus:writing.exitFocus,
  createDocument,createFolder:()=>createFolder(null),
  reload:async force=>{const id=selected;await readState();writing.apply(state.preferences);if(force){selected=null;await selectNote(id);}experience.sync();},
  select:async id=>{await flush();writing.exitFocus();navigation.showProjects();filter=state.notes.find(n=>n.id===id)?.archived?'archived':'all';$('#search').value='';renderNavigation();await selectNote(id);},
  showFolder,
});
const shell=setupShell(api,editor,{getState:()=>state,getSelected:()=>selected,exitFocus:writing.exitFocus,onPreferences:value=>{state.preferences=value;},onFilter:key=>runAction(()=>setFilter(key)),onFolder:showFolder,rename:node=>runAction(()=>renameNode(node))});
const menus=setupEditorMenus(editor,api,toolbar,{notify:toast,registerCommands:experience.registerCommands});
const appearance=setupAppearance(api,{getState:()=>state,onPreferences:value=>{if(state)state.preferences=value;},registerCommands:experience.registerCommands,notify:toast});
setupAbout(api,{getState:()=>state,notify:toast});
const switcher=setupQuickSwitcher(api,editor,{getState:()=>state,getSelected:()=>selected,quick:quickMode,notify:toast,createQuickDocument,
  selectDocument:async id=>{await flush();filter=state.notes.find(note=>note.id===id)?.archived?'archived':'all';$('#search').value='';navigation.showProjects();renderNavigation();await selectNote(id);},
  closePanels:()=>{document.dispatchEvent(new Event('dismiss-editor-popovers'));shell.close();menus.hide();$('#text-settings').open=false;$('#actions-menu').open=false;navigation.closeFind();},
});
experience.registerCommands([
  {label:t('Папки и главы'),run:()=>shell.open({focus:true})},
  {label:t('Настройки текста'),run:()=>{shell.close();$('#text-settings').open=true;},when:()=>!!selected},
  {label:t('Маркер: выбрать цвет'),run:()=>{editor.commands.setMeta('selection-menu','show');$('#highlight-colors').click();},when:()=>editor.isEditable&&!editor.state.selection.empty},
  {label:t('Отменить'),run:()=>editor.chain().focus().undo().run(),when:()=>editor.isEditable&&editor.can().undo()},
  {label:t('Повторить'),run:()=>editor.chain().focus().redo().run(),when:()=>editor.isEditable&&editor.can().redo()},
  {label:t('Поиск по проектам'),run:()=>{navigation.showProjects();shell.open({focus:true});}},
  {label:t('Поиск в документе'),run:()=>navigation.openFind(),when:()=>!!selected},
  {label:t('Оглавление'),run:()=>{$('#outline-toggle').click();shell.open();},when:()=>!!selected},
  {label:t('Переименовать документ'),run:()=>renameNode({kind:'document',...state.notes.find(n=>n.id===selected)}),when:()=>!!selected},
  ...['starred','archived','deleted'].map((flag,i)=>({label:[t('Избранное: переключить'),t('Архив: переключить'),t('Корзина: переключить')][i],run:()=>flagNote(flag),when:()=>!!selected})),
  ...['md','txt','pdf'].map(format=>({label:t('Экспорт документа в ')+format.toUpperCase(),run:async()=>{await flush();await api.exportDocument({scope:'document',id:selected,format});},when:()=>!!selected})),
  {label:t('Создать резервную копию'),run:async()=>{await flush();try{await api.backupNow();toast(t('Резервная копия сохранена.'));}catch(error){await experience.openSecurity();toast(error.message);}}},
  {label:t('Быстрая запись'),run:()=>api.action('quick')},
]);

function updateToolbar() {
  for (const { button, tool } of toolbarButtons) {
    const active = tool.active && editor.isActive(tool.active, tool.args || {});
    button.classList.toggle('active', !!active); button.setAttribute('aria-pressed', String(!!active));
    button.disabled = !editor.isEditable || (tool.command === 'undo' && !editor.can().undo()) || (tool.command === 'redo' && !editor.can().redo());
  }
  imageButton.disabled = !editor.isEditable;
  imageSizeButton.hidden = !editor.isActive('image');
  marker.sync();
}
function setStatus(text, type = '') { statusElement.className = 'save-status ' + type; statusElement.replaceChildren(Object.assign(document.createElement('span'), {}), document.createTextNode(text)); }
function toast(message) { const element = $('#toast'); element.textContent = message; element.classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => element.classList.remove('visible'), 3800); }
function showError(error) { setStatus(t('Не сохранено - Ctrl S, чтобы повторить'), 'error'); toast(error.message || String(error)); }
function changed() {
  if (loadGuard || !state || (!quickMode && !selected)) return;
  dirty = true; revision++; setStatus(t('Сохраняем…'), 'pending'); updateWordCount(); clearTimeout(timer);
  timer = setTimeout(() => flush().catch(showError), 550);
}
titleInput.addEventListener('input', changed);
function currentContent() { return { title: titleInput.value, text: editor.getText(), doc: editor.getJSON() }; }
function flush() {
  clearTimeout(timer);
  saveChain = saveChain.catch(() => {}).then(async () => {
    await Promise.all([...pendingMedia]);await media.flush();
    let saved = false;
    while (dirty) {
      const version = revision, input = currentContent();
      if (quickMode) { await api.saveDraft(input); state.draft = input; }
      else {
        if (!selected) { dirty = false; break; }
        const result = await api.saveNote({ ...input, id: selected, trackWriting: true }); state.todayWords = result.todayWords;
        const index = state.notes.findIndex(note => note.id === result.id); if (index >= 0) state.notes[index] = result; else state.notes.unshift(result);
      }
      if (version === revision) { dirty = false; setStatus(quickMode ? t('Черновик сохранён') : t('Всё сохранено')); }
      saved = true;
    }
    if (!quickMode && saved) { renderList(); experience.sync(); }
  });
  return saveChain;
}
let statisticsTimer;
function updateWordCount() {
  if (quickMode) return; clearTimeout(statisticsTimer);
  statisticsTimer = setTimeout(() => {
    const stats = countStatistics(editor.getText());
    $('#word-count').textContent = `${stats.words} ${plural(stats.words, [t('слово'), t('слова'), t('слов')])}`;
    $('#character-count').textContent = `${stats.characters} ${plural(stats.characters, [t('символ'), t('символа'), t('символов')])}`;
    $('#reading-time').textContent = lt`${stats.readingMinutes} мин чтения`;
  }, 180);
}
function plural(n, forms) { if(locale() === 'en-US') return forms[n === 1 ? 0 : 2]; return forms[n % 100 >= 11 && n % 100 <= 14 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2]; }
const navItems = [['all', 'note', t('Документы')], ['starred', 'star', t('Избранное')], ['archived', 'archive', t('Архив')], ['deleted', 'trash', t('Корзина')]];
function matchesFilter(note) { return filter === 'deleted' ? note.deleted : !note.deleted && ($('#search').value.trim() || (filter === 'archived' ? note.archived : !note.archived && (filter !== 'starred' || note.starred))); }
function visibleNotes() { const query = $('#search').value.trim().toLocaleLowerCase(locale()); return state.notes.filter(matchesFilter).filter(note => (note.title + '\n' + note.text).toLocaleLowerCase(locale()).includes(query)).sort((a, b) => a.order - b.order); }
function renderNavigation() {
  $('#navigation').replaceChildren();
  for (const [key, glyph, label] of navItems) {
    const button = document.createElement('button'); button.classList.toggle('active', filter === key); button.innerHTML = icon(glyph, 18); button.append(document.createTextNode(label));
    if (key === 'all') { const count = document.createElement('span'); count.className = 'nav-count'; count.textContent = state.notes.filter(note => !note.archived && !note.deleted).length; button.append(count); }
    button.addEventListener('click', () => runAction(()=>setFilter(key)));
    $('#navigation').append(button);
  }
  $('#list-heading').textContent = navItems.find(item => item[0] === filter)[2];
  shell.setFilter(filter);
}
async function setFilter(key){await flush();navigation.showProjects();filter=key;activeFolder=null;$('#search').value='';renderNavigation();renderList();await selectNote(visibleNotes()[0]?.id||null);}
async function showFolder(id){writing.exitFocus();navigation.showProjects();filter='all';$('#search').value='';activeFolder=id;for(let current=id;current;current=state.folders.find(f=>f.id===current)?.parentId)tree.collapsed.delete(current);renderNavigation();renderList();shell.open();}
function hasImage(doc) { return doc?.type === 'image' || doc?.content?.some(hasImage); }
function renderList() {
  if (quickMode || !state) return;
  const result = tree.render({ state, selected, activeFolder, filter, query: $('#search').value });
  $('#note-count').textContent = result.count; $('#tree-count').textContent = result.itemCount;
  $('#list-description').textContent = $('#search').value ? t('Результаты поиска') : filter === 'deleted' ? t('Можно восстановить') : t('Папки и документы');
  $('#list-heading').textContent = $('#search').value.trim() ? t('Поиск') : navItems.find(item => item[0] === filter)[2];
  exporter.refresh();
  shell.refresh();
}
async function selectNote(id) {
  if (selected === id && id) return;
  const request = ++selectionRequest; await flush(); if (request !== selectionRequest) return;
  editor.setEditable(false, false); titleInput.readOnly = true;
  let note;
  try { note = id ? await api.getNote(id) : null; }
  catch (error) { editor.setEditable(!!selected && !state.notes.find(note => note.id === selected)?.deleted, false); titleInput.readOnly = !editor.isEditable; throw error; }
  if (request !== selectionRequest) return;
  selected = id; if (note) activeFolder = note.parentId; loadGuard = true;
  writing.setDocumentAvailable(!!note);
  writing.refreshDocument();
  titleInput.value = note?.title || ''; editor.commands.setContent(note?.doc || emptyDoc(), { emitUpdate: false });
  // Undo belongs to the opened document, never to the previously opened chapter.
  editor.view.updateState(EditorState.create({ schema: editor.schema, doc: editor.state.doc, plugins: editor.state.plugins }));
  editor.setEditable(!!note && !note.deleted, false); titleInput.readOnly = !note || note.deleted;
  navigation.documentChanged(!!note);
  $('#document-empty').hidden = !!note;
  $('#star-note').disabled = $('#archive-note').disabled = !note || note.deleted; $('#trash-note').disabled = !note;
  $('#star-note').classList.toggle('is-active', !!note?.starred);
  $('#archive-note').innerHTML = icon(note?.archived ? 'restore' : 'archive'); $('#archive-note').title = note?.archived ? t('Вернуть из архива') : t('В архив');
  $('#trash-note').innerHTML = icon(note?.deleted ? 'restore' : 'trash'); $('#trash-note').title = note?.deleted ? t('Восстановить заметку') : t('В корзину');
  $('#document-label').textContent = note?.deleted ? t('В корзине · можно восстановить') : note?.archived ? t('Документ в архиве') : folderPath(note?.parentId) || t('Документ');
  $('#document-meta').textContent = note ? t('СОЗДАНО ') + new Date(note.created).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).toLocaleUpperCase(locale()) : '';
  loadGuard = false; updateWordCount(); updateToolbar(); setStatus(note?.deleted ? t('Заметка в корзине') : t('Всё сохранено')); renderList();
  experience.sync();
  $('#library-editor-scroll').scrollTop = 0; $('#library-editor-scroll').classList.remove('document-switch'); requestAnimationFrame(() => $('#library-editor-scroll').classList.add('document-switch'));
  if(note&&!note.deleted)Object.assign(state,await api.recordOpened(id));
}
async function flagNote(flag) {
  if (!selected) return; await flush(); await api.flag(selected, flag); state = await api.read();
  const keep = visibleNotes().some(note => note.id === selected); const next = keep ? selected : visibleNotes()[0]?.id || null; selected = null;
  renderNavigation(); await selectNote(next);
  if (flag === 'deleted') toast(keep ? t('Документ восстановлен') : t('Документ перемещён'));
}
function folderPath(id) { const parts = []; while (id) { const folder = state.folders.find(folder => folder.id === id); if (!folder) break; parts.unshift(folder.title); id = folder.parentId; } return parts.join(' / '); }
async function readState() { state = await api.read(); if (activeFolder && !state.folders.some(folder => folder.id === activeFolder && !folder.deleted)) activeFolder = null; renderNavigation(); renderList(); }
function askName(heading, value = '', message = '', confirmation = false) {
  return new Promise(resolve => {
    const dialog = $('#name-dialog'), input = $('#name-input'), form = $('#name-form');
    $('#name-heading').textContent = heading; $('#name-message').textContent = message; input.value = value; input.hidden = confirmation; input.required = !confirmation; $('#name-submit').textContent = confirmation ? t('В корзину') : t('Сохранить');
    const close = result => { form.removeEventListener('submit', submit); dialog.removeEventListener('cancel', cancel); $('#name-cancel').removeEventListener('click', cancel); dialog.close(); resolve(result); };
    const submit = event => { event.preventDefault(); if (confirmation || input.value.trim()) close(confirmation ? true : input.value.trim()); };
    const cancel = event => { event.preventDefault(); close(null); };
    form.addEventListener('submit', submit); dialog.addEventListener('cancel', cancel); $('#name-cancel').addEventListener('click', cancel); dialog.showModal(); if (confirmation) $('#name-cancel').focus(); else { input.focus(); input.select(); }
  });
}
async function createDocument(parentId = activeFolder) {
  await flush(); const note = await api.saveNote({ title: '', text: '', doc: emptyDoc(), parentId }); filter = 'all'; $('#search').value = ''; await readState();
  for (let id = parentId; id; id = state.folders.find(folder => folder.id === id)?.parentId) tree.collapsed.delete(id);
  await selectNote(note.id); shell.close();titleInput.focus();
}
async function createQuickDocument(){await flush();const title=t('Заметка · ')+new Intl.DateTimeFormat(locale(),{dateStyle:'medium',timeStyle:'short'}).format(new Date()),note=await api.saveNote({title,text:'',doc:emptyDoc(),parentId:null});filter='all';$('#search').value='';await readState();await selectNote(note.id);shell.close();}
async function createFolder(parentId = activeFolder) {
  const title = await askName(t('Новая папка')); if (!title) return; await flush(); const folder = await api.createFolder(title, parentId); activeFolder = folder.id; filter = 'all'; $('#search').value = ''; await readState();
}
async function renameNode(node) {
  const title = await askName(node.kind === 'folder' ? t('Переименовать папку') : t('Переименовать документ'), node.title); if (!title) return; await flush();
  if (node.kind === 'folder') await api.renameFolder(node.id, title);
  else { const document = await api.getNote(node.id); await api.saveNote({ ...document, title }); if (selected === node.id) { loadGuard = true; titleInput.value = title; loadGuard = false; } }
  await readState(); $('#document-label').textContent = folderPath(activeFolder) || t('Документ');
}
async function deleteNode(node) {
  if (node.deleted) return;
  if (node.kind === 'folder' && !await askName(t('Переместить папку в корзину?'), '', t('Папка «') + node.title + t('» и её содержимое будут в корзине. Их можно восстановить.'), true)) return;
  await flush();
  if (node.kind === 'folder') await api.removeFolder(node.id); else await api.flag(node.id, 'deleted');
  await readState();
  if (selected && state.notes.find(note => note.id === selected)?.deleted) { selected = null; await selectNote(visibleNotes()[0]?.id || null); }
}
async function restoreNode(node) {
  await flush(); if (node.kind === 'folder') await api.restoreFolder(node.id); else await api.flag(node.id, 'deleted'); await readState();
  if (selected && !state.notes.find(note => note.id === selected)?.deleted) { selected = null; await selectNote(visibleNotes()[0]?.id || null); }
}
async function moveNode(kind, id, parentId, beforeId) { await flush(); await api.moveNode(kind, id, parentId, beforeId); if (parentId) tree.collapsed.delete(parentId); await readState(); const note = state.notes.find(note => note.id === selected); if (note) { activeFolder = note.parentId; $('#document-label').textContent = folderPath(note.parentId) || t('Документ'); } }
$('#star-note').addEventListener('click', () => runAction(() => flagNote('starred'))); $('#archive-note').addEventListener('click', () => runAction(() => flagNote('archived'))); $('#trash-note').addEventListener('click', () => runAction(() => flagNote('deleted')));
$('#search').addEventListener('input', () => flush().then(renderList).catch(showError));
for (const selector of ['#new-note', '#welcome-new']) $(selector).addEventListener('click', () => runAction(() => createDocument()));
$('#new-folder').addEventListener('click', () => runAction(() => createFolder(null)));
$('#quick-capture').addEventListener('click', () => api.action('quick'));
for (const button of document.querySelectorAll('[data-window]')) button.addEventListener('click', async () => { try { if (button.dataset.window === 'hide') await flush(); await api.action(button.dataset.window); } catch (error) { showError(error); } });

function insertFiles(files){const job=loadFiles(files);pendingMedia.add(job);const clear=()=>pendingMedia.delete(job);job.then(clear,clear);return job;}
async function loadFiles(files) {
  if (!editor.isEditable) return;
  for (const file of files) {
    if (file.size > 25 * 1024 * 1024) throw new Error(t('Изображение слишком большое. Максимум - 25 МБ.'));
    const src = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error(t('Не удалось прочитать изображение.'))); reader.readAsDataURL(file); });
    const image = new window.Image(); image.src = src; await image.decode();
    const width = Math.min(1800, image.naturalWidth), height = Math.round(image.naturalHeight * width / image.naturalWidth);
    if (!width || !height || height > 12000) throw new Error(t('Не удалось обработать изображение такого размера.'));
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; canvas.getContext('2d').drawImage(image, 0, 0, width, height);
    editor.chain().focus().setImage({ src: canvas.toDataURL('image/png'), alt: file.name || t('Изображение') }).run();
  }
}
async function pickImages() { if (!editor.isEditable) return; const images = await api.pickImages(); for (const image of images) editor.chain().focus().setImage(image).run(); }
let capturing = false;
async function capture() {
  if (capturing) return;
  const input = currentContent(); if (!input.title.trim() && !input.text.trim() && !hasImage(input.doc)) { editor.commands.focus(); return; }
  capturing = true; $('#capture').disabled = true; editor.setEditable(false, false); titleInput.readOnly = true;
  try {
    await flush();
    const firstLine = input.text.trim().split('\n').find(line => line.trim()) || t('Изображение');
    await api.saveNote({ ...input, title: input.title.trim() || firstLine.slice(0, 80), capture: true, trackWriting: true });
    loadGuard = true; titleInput.value = ''; editor.commands.setContent(emptyDoc(), { emitUpdate: false }); loadGuard = false; dirty = false; revision++; setStatus(t('Черновик сохранён'));
    editor.view.updateState(EditorState.create({ schema: editor.schema, doc: editor.state.doc, plugins: editor.state.plugins }));
    navigation.documentChanged(true);
    await api.action('hide');
  } finally { capturing = false; $('#capture').disabled = false; editor.setEditable(true, false); titleInput.readOnly = false; updateToolbar(); }
}
$('#capture').addEventListener('click', () => capture().catch(showError));
document.addEventListener('keydown', event => {
  if (document.body.classList.contains('vault-locked') || document.querySelector('dialog[open]')) return;
  const ctrl = event.ctrlKey || event.metaKey;
  if (ctrl && event.key.toLowerCase() === 's') { event.preventDefault(); flush().catch(showError); }
  else if (ctrl && event.key === 'Enter' && quickMode) { event.preventDefault(); capture().catch(showError); }
  else if (ctrl && event.key.toLowerCase() === 'n') { event.preventDefault(); if (quickMode) api.action('quick'); else runAction(() => createDocument()); }
  else if (ctrl && event.shiftKey && event.key.toLowerCase() === 'i') { event.preventDefault(); pickImages().catch(showError); }
  else if (event.key === 'Escape') { event.preventDefault(); flush().then(() => api.action('hide')).catch(showError); }
});
api.onFlush(async () => { await switcher.flush();await flush(); await writing.flush(); await experience.flush();await appearance.flush(); });
api.onFocus(() => { document.body.classList.remove('reopen'); requestAnimationFrame(() => document.body.classList.add('reopen')); if (quickMode) editor.commands.focus('end'); });
api.onWindowState(maximized => document.body.classList.toggle('maximized', maximized));
api.onChanged(async () => {
  try { if (!quickMode) await flush(); state = await api.read(); if(state.locked){experience.showLock();return;} appearance.apply(state.preferences);writing.apply(state.preferences); experience.sync(); if (quickMode) return; renderNavigation(); renderList(); if (!selected || !state.notes.some(note => note.id === selected)) await selectNote(visibleNotes()[0]?.id || null); }
  catch (error) { showError(error); }
});
async function init() {
  state = await api.read();
  if(state.locked){experience.showLock();document.body.dataset.ready='locked';api.ready();return;}
  appearance.apply(state.preferences);
  writing.apply(state.preferences);
  if (quickMode) { loadGuard = true; titleInput.value = state.draft.title; editor.commands.setContent(state.draft.doc || emptyDoc(), { emitUpdate: false }); loadGuard = false; editor.commands.focus('end'); updateToolbar(); }
  else {const last=state.notes.find(note=>note.id===state.lastOpenedId&&!note.deleted);if(last?.archived)filter='archived';renderNavigation();await selectNote(last?.id||visibleNotes()[0]?.id||null);}
  if (quickMode) navigation.documentChanged(true);
  experience.sync();
  document.body.dataset.ready = 'true';
  api.ready();
}
prepareDialogs();
init().catch(error => { toast(t('Не удалось открыть заметки: ') + error.message); document.body.dataset.ready = 'error'; });

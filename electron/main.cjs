const {t,lt,locale}=require('./localization.cjs');
const {setLanguage,resolveLanguage}=require('./localization.cjs');
const { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, nativeImage, dialog, shell, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { Store } = require('./storage.cjs');
const { Security } = require('./security.cjs');
const {inspectBackup,restoreBackup}=require('./backups.cjs');
const {readCache:readLockBackground,updateCache:updateLockBackground}=require('./lock-background.cjs');
const {seedFreshAppearance}=require('./starter-appearance.cjs');
const { collectExport, toMarkdown, toPlainText, toPrintHtml, imageAsset } = require('./export.cjs');
const testing = process.env.FIESTA_TEST === '1';
const uiDir = fs.existsSync(path.join(__dirname, 'renderer/index.html')) ? path.join(__dirname, 'renderer') : path.join(__dirname, '../.build/renderer');
let library, quick, tray, store, quitting = false, hotkeyAvailable = false;
let security, lastActivity = Date.now(), locking = false;
let libraryReady=false,pendingGlobalCapture=false,appearanceCache={theme:'dark',ambientAnimation:true,language:'auto'};
let lockBackground=null;
const lockBackgroundFile=()=>path.join(app.getPath('userData'),'lock-background.json');
function refreshLockBackground(){try{lockBackground=updateLockBackground(lockBackgroundFile(),security.folder,store.getPreferences().backgroundImage,nativeImage);}catch{lockBackground=null;try{fs.rmSync(lockBackgroundFile(),{force:true});}catch{}}}
const appearanceFile=()=>path.join(app.getPath('userData'),'appearance.json');
function appearancePreferences(){const prefs=store?.getPreferences()||{};const language=prefs.language??appearanceCache.language;return {theme:prefs.theme??appearanceCache.theme,ambientAnimation:prefs.ambientAnimation??appearanceCache.ambientAnimation,language,resolvedLanguage:resolveLanguage(language,testing?'ru':app.getSystemLocale())};}
function saveAppearanceCache(patch){if(!('theme' in patch)&&!('ambientAnimation' in patch)&&!('language' in patch))return;appearanceCache=appearancePreferences();const file=appearanceFile(),temp=file+'.tmp';fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(temp,JSON.stringify(appearanceCache));fs.renameSync(temp,file);}
const waiting = new Map();
let requestId = 0;
const exportJobs = new Set();
const backupTickets=new Map();
const vaultLocation=()=>path.join(app.getPath('userData'),'vault-location.json');
// Keep the existing profile and vault location across application renames.
app.setName('WWW Note');
app.setPath('userData', process.env.FIESTA_NOTES_HOME ? path.resolve(process.env.FIESTA_NOTES_HOME, 'electron-profile') : path.join(app.getPath('appData'), 'Fiesta Notes'));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => showLibrary());
  app.whenReady().then(start).catch(error => { dialog.showErrorBox('WWW Note', error.message); app.exit(1); });
}
function createWindow(mode) {
  const isQuick = mode === 'quick';
  const window = new BrowserWindow({
    icon: path.join(uiDir, 'icon.png'),
    title: isQuick ? t('Записать мысль · WWW Note') : 'WWW Note',
    width: isQuick ? 740 : 1280, height: isQuick ? 600 : 850,
    minWidth: isQuick ? 580 : 960, minHeight: isQuick ? 420 : 620,
    frame: false, transparent: true, roundedCorners: true, backgroundColor: '#00000000',
    show: false, autoHideMenuBar: true, hasShadow: true,
    skipTaskbar: isQuick, alwaysOnTop: isQuick,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.loadFile(path.join(uiDir, 'index.html'), { query: { mode } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  if(!isQuick)window.webContents.on('did-start-loading',()=>{libraryReady=false;});
  window.on('close', event => {
    if (quitting) return;
    event.preventDefault();
    flushWindow(window).then(() => window.hide()).catch(error => dialog.showErrorBox(t('Не удалось сохранить'), error.message));
  });
  const syncWindowState=()=>window.webContents.send('window-state',window.isMaximized()||window.isFullScreen());
  for(const event of ['maximize','unmaximize','enter-full-screen','leave-full-screen'])window.on(event,syncWindowState);
  window.webContents.on('did-finish-load',syncWindowState);
  window.webContents.on('render-process-gone', () => { if (!quitting) dialog.showErrorBox('WWW Note', t('Окно редактора завершилось. Сохранённые заметки остаются на диске. Перезапустите приложение.')); });
  return window;
}
async function start() {
  try{const cached=JSON.parse(fs.readFileSync(appearanceFile(),'utf8'));if(['dark','light','auto'].includes(cached.theme))appearanceCache.theme=cached.theme;if(typeof cached.ambientAnimation==='boolean')appearanceCache.ambientAnimation=cached.ambientAnimation;if(['ru','en','auto'].includes(cached.language))appearanceCache.language=cached.language;}catch{}
  setLanguage(appearancePreferences().resolvedLanguage);
  let root=process.env.FIESTA_NOTES_HOME || path.join(app.getPath('appData'), '../Local/FiestaNotes');
  if(fs.existsSync(vaultLocation())){const location=JSON.parse(fs.readFileSync(vaultLocation(),'utf8'));if(typeof location.folder!=='string'||!path.isAbsolute(location.folder)||!fs.existsSync(location.folder))throw new Error(t('Папка выбранной базы недоступна. Верните её на место или исправьте vault-location.json.'));root=location.folder;}
  security = new Security(root);
  store = security.status().locked ? null : security.store();
  setLanguage(appearancePreferences().resolvedLanguage);
  saveAppearanceCache({language:appearancePreferences().language});
  if(store){seedFreshAppearance(store,uiDir);refreshLockBackground();}else lockBackground=readLockBackground(lockBackgroundFile(),security.folder)?.image||null;
  if (store && !fs.existsSync(store.file)) store.persist(store.snapshot());
  library = createWindow('library'); quick = createWindow('quick');
  const session = library.webContents.session;
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, callback) => callback({ cancel: true }));
  registerIPC();
  tray = new Tray(path.join(uiDir, 'tray.png'));
  tray.setToolTip('WWW Note · Ctrl + Shift + Space');
  updateTrayMenu();
  tray.on('double-click', showLibrary);
  hotkeyAvailable = globalShortcut.register('CommandOrControl+Shift+Space', invokeGlobalEditor);
  library.once('ready-to-show', () => {
    showLibrary();
    if (store?.recovery) dialog.showMessageBox(library, { type: 'warning', message: store.recovery });
    if (!hotkeyAvailable && !testing) dialog.showMessageBox(library, { type: 'info', message: t('Ctrl + Shift + Space занято. Быстрая запись доступна через значок в трее.') });
  });
  setInterval(() => {
    if (security.status().enabled && !security.status().locked && Date.now() - lastActivity > security.status().idleMinutes * 60000) lockVault().catch(() => {});
    if (!locking && security.header.backupFolder && Date.now() - (Date.parse(security.header.lastBackup) || 0) > 86400000) security.backup().catch(error=>{security.backupError=error.message;});
  }, 15000).unref();
  const { powerMonitor } = require('electron'); powerMonitor.on('lock-screen', () => lockVault().catch(() => {})); powerMonitor.on('suspend', () => lockVault().catch(() => {}));
}
function updateTrayMenu(){tray?.setContextMenu(Menu.buildFromTemplate([{label:t('Записать мысль'),click:showQuick},{label:t('Документы'),click:showLibrary},{type:'separator'},{label:t('Выйти'),click:quitSafely}]));}
function showLibrary() { if (!library) return; if (library.isMinimized()) library.restore(); library.show(); library.focus(); library.webContents.send('focus-editor'); }
function invokeGlobalEditor(){
  if(!library)return;
  if(!library.isVisible()&&!library.isMaximized()){const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea,[width,height]=library.getSize();library.setPosition(Math.max(area.x,Math.round(area.x+(area.width-width)/2)),Math.max(area.y,Math.round(area.y+(area.height-height)/2)));}
  pendingGlobalCapture=true;showLibrary();dispatchGlobalCapture();
}
function dispatchGlobalCapture(){if(!pendingGlobalCapture||!libraryReady||!store||locking)return;pendingGlobalCapture=false;library.webContents.send('global-capture');}
function showQuick() {
  if (security?.status().locked) { showLibrary(); return; }
  if (!quick) return;
  if (!quick.isVisible()) {
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const [width, height] = quick.getSize(); quick.setPosition(Math.round(area.x + (area.width - width) / 2), Math.round(area.y + Math.min(140, Math.max(20, (area.height - height) / 3)))) ;
  }
  if (quick.isMinimized()) quick.restore(); quick.show(); quick.focus(); quick.webContents.send('focus-editor');
}
function flushWindow(window) {
  if (!window || window.isDestroyed()) return Promise.resolve();
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(t('Редактор не ответил. Окно оставлено открытым, чтобы не потерять текст.'))); }, 10000);
    waiting.set(id, { sender: window.webContents, resolve: () => { clearTimeout(timer); resolve(); }, reject: message => { clearTimeout(timer); reject(new Error(message)); } });
    window.webContents.send('flush-request', id);
  });
}
async function quitSafely() {
  if (quitting) return;
  try { await Promise.all([flushWindow(library), flushWindow(quick), ...exportJobs]); if (security?.header.backupOnClose && security.header.backupFolder) await security.backup(); else if(security?.backupJob)await security.backupJob; quitting = true; security?.lock(); app.quit(); }
  catch (error) { dialog.showErrorBox(t('Не удалось завершить WWW Note'), error.message); }
}
app.on('before-quit', event => { if (!quitting) { event.preventDefault(); quitSafely(); } });
app.on('will-quit', () => { globalShortcut.unregisterAll(); tray?.destroy(); });
function registerIPC() {
  const trusted = event => [library?.webContents, quick?.webContents].includes(event.sender) && event.senderFrame === event.sender.mainFrame;
  ipcMain.on('appearance:bootstrap',event=>{event.returnValue=trusted(event)?appearancePreferences():{theme:'dark',ambientAnimation:true};});
  ipcMain.on('lock-background:bootstrap',event=>{event.returnValue=trusted(event)?lockBackground:null;});
  ipcMain.on('renderer-ready',event=>{if(!trusted(event))return;const window=BrowserWindow.fromWebContents(event.sender);event.sender.send('window-state',window.isMaximized()||window.isFullScreen());if(event.sender===library.webContents){libraryReady=true;dispatchGlobalCapture();}});
  const handle = (channel, callback) => ipcMain.handle(channel, (event, ...args) => { if (!trusted(event)) throw new Error(t('Недоступно')); if (!store && !channel.startsWith('security:') && !['store:read','window:action','language:set'].includes(channel)) throw new Error(t('База заблокирована.')); return callback(event, ...args); });
  handle('language:set',async(_event,language)=>{
    if(!['ru','en','auto'].includes(language))throw new Error(t('Неизвестный язык.'));
    if(locking)throw new Error(t('Дождитесь завершения операции с базой.'));
    if(store){await Promise.all([flushWindow(library),flushWindow(quick)]);store.savePreferences({language});}
    appearanceCache.language=language;saveAppearanceCache({language});setLanguage(appearancePreferences().resolvedLanguage);updateTrayMenu();
    setTimeout(()=>{for(const window of [library,quick])if(window&&!window.isDestroyed())window.webContents.reload();},30);
    return true;
  });
  function notify(event) { for (const window of [library, quick]) if (window.webContents !== event.sender) window.webContents.send('store-changed'); }
  handle('store:read', () => store ? ({ ...store.snapshot(), todayWords: store.state.writingDays?.[new Date().toLocaleDateString('en-CA')] || 0, folder: store.folder, hotkeyAvailable, preferences: {...store.getPreferences(),...appearancePreferences()}, security: security.status() }) : ({ locked: true, security: security.status() }));
  handle('note:opened',(_event,id)=>store.recordOpened(id));
  handle('note:typography', (event, id, value) => { const result = store.setTypography(id, value); notify(event); return result; });
  handle('note:goal', (event, id, target) => { store.setGoal(id, target); notify(event); });
  handle('history:list', (_event, id) => store.listHistory(id));
  handle('history:read', (_event, id, revision) => store.readSnapshot(id,revision).document);
  handle('history:create', (_event, id) => store.snapshotDocument(id, true));
  handle('history:restore', (event, id, revision) => { const result = store.restoreSnapshot(id, revision); notify(event); return result; });
  handle('security:status', () => security.status());
  handle('security:unlock', async (_event, password) => { await security.unlock(password); store = security.store();store.savePreferences({language:appearanceCache.language});setLanguage(appearancePreferences().resolvedLanguage);refreshLockBackground(); lastActivity = Date.now(); library.webContents.reload(); quick.webContents.reload(); return true; });
  handle('security:enable', async (_event, password) => {
    if(locking || security.header.enabled)throw new Error(t('Защита уже включена или выполняется операция с базой.'));
    locking=true;for(const window of [library,quick])window.webContents.send('security-cover');
    try { await Promise.all([flushWindow(library), flushWindow(quick), ...exportJobs]); await security.enablePin(password); store = security.store(); library.webContents.reload(); quick.webContents.reload(); return true; }
    catch (error) { if (security.header.enabled) { store = null; security.lock(); library.webContents.reload(); quick.webContents.reload(); } else for(const window of [library,quick])window.webContents.send('security-uncover',error.message);throw error; }
    finally{locking=false;}
  });
  handle('security:password', async(_event, oldPassword, newPassword) => {await security.changePin(oldPassword,newPassword);for(const window of [library,quick])window.webContents.send('store-changed');return security.status();});
  handle('security:lock', () => lockVault());
  handle('security:configure', (_event, patch) => { security.configure(patch); return security.status(); });
  handle('security:backup-folder', async event => { const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { title: t('Папка резервных копий'), properties: ['openDirectory', 'createDirectory'] }); if (!choice.canceled) security.setBackupFolder(choice.filePaths[0]); return security.status(); });
  handle('security:backup', () => { if (!store) throw new Error(t('Сначала разблокируйте базу.')); return security.backup(); });
  handle('security:backup-inspect',async event=>{const choice=await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender),{title:t('Открыть резервную копию'),properties:['openFile'],filters:[{name:t('Копия WWW Note'),extensions:['fnbak']}]});if(choice.canceled)return null;const filename=choice.filePaths[0],summary=await inspectBackup(filename),ticket=crypto.randomUUID();backupTickets.clear();backupTickets.set(ticket,filename);return {...summary,ticket};});
  handle('security:backup-restore',async(event,ticket,password)=>{
    const filename=backupTickets.get(ticket);if(!filename)throw new Error(t('Выберите резервную копию заново.'));if(locking)throw new Error(t('Дождитесь завершения операции с базой.'));
    const choice=await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender),{title:t('Пустая папка для восстановленной базы'),properties:['openDirectory','createDirectory']});if(choice.canceled)return false;
    const target=fs.realpathSync(choice.filePaths[0]),current=fs.realpathSync(security.folder),relative=path.relative(current,target);if(!relative||(!relative.startsWith('..')&&!path.isAbsolute(relative)))throw new Error(t('Выберите пустую папку вне текущей базы.'));
    locking=true;for(const window of [library,quick])window.webContents.send('security-cover');
    let restored;
    try{await Promise.all([flushWindow(library),flushWindow(quick),...exportJobs]);if(security.backupJob)await security.backupJob;restored=await restoreBackup(filename,target,password);const settings=vaultLocation(),temp=settings+'.tmp';fs.mkdirSync(path.dirname(settings),{recursive:true});fs.writeFileSync(temp,JSON.stringify({folder:target}));fs.renameSync(temp,settings);security.lock();security=restored;store=security.store();setLanguage(appearancePreferences().resolvedLanguage);saveAppearanceCache({language:appearancePreferences().language});updateTrayMenu();refreshLockBackground();lastActivity=Date.now();backupTickets.clear();library.webContents.reload();quick.webContents.reload();return true;}
    catch(error){restored?.lock();for(const window of [library,quick])window.webContents.send('security-uncover',t('Восстановление отменено: ')+error.message);throw error;}finally{locking=false;}
  });
  ipcMain.on('user-activity', event => { if (trusted(event)) lastActivity = Date.now(); });
  handle('preferences:save', (event, patch) => { const result = store.savePreferences(patch);saveAppearanceCache(patch);if('backgroundImage' in patch)refreshLockBackground(); notify(event); return {...result,...appearancePreferences()}; });
  handle('note:save', (event, note) => { const result = store.saveNote(note); notify(event); return result; });
  handle('note:read', (_event, id) => store.getNote(id));
  handle('folder:create', (event, title, parentId) => { const result = store.createFolder(title, parentId); notify(event); return result; });
  handle('folder:rename', (event, id, title) => { store.renameFolder(id, title); notify(event); });
  handle('folder:remove', (event, id) => { store.removeFolder(id); notify(event); });
  handle('folder:restore', (event, id) => { store.restoreFolder(id); notify(event); });
  handle('tree:move', (event, kind, id, parentId, beforeId) => { store.moveNode(kind, id, parentId, beforeId); notify(event); });
  handle('note:flag', (event, id, flag) => { const result = store.setFlag(id, flag); notify(event); return result; });
  handle('draft:save', (_event, draft) => { store.saveDraft(draft); return true; });
  handle('document:export', (event, request) => {
    const job = exportDocument(BrowserWindow.fromWebContents(event.sender), request);
    exportJobs.add(job); job.then(() => exportJobs.delete(job), () => exportJobs.delete(job)); return job;
  });
  handle('window:action', async (event, action) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (action === 'hide') window.hide();
    else if (action === 'minimize') window.minimize();
    else if (action === 'maximize') window.isMaximized() ? window.unmaximize() : window.maximize();
    else if (action === 'quick') showQuick();
    else if (action === 'global-capture') invokeGlobalEditor();
    else if (action === 'library') showLibrary();
    else if (action === 'folder') await shell.openPath(store.folder);
    else if (action === 'quit') setImmediate(quitSafely);
  });
  handle('background:pick', async event => {
    const result=await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender),{title:t('Фон приложения'),properties:['openFile'],filters:[{name:t('Изображения'),extensions:['png','jpg','jpeg','webp','bmp']}]});
    if(result.canceled||!result.filePaths.length)return null;
    if(!store||locking)throw new Error(t('Сначала разблокируйте базу.'));
    const file=result.filePaths[0];if((await fs.promises.stat(file)).size>25*1024*1024)throw new Error(t('Изображение слишком большое. Максимум - 25 МБ.'));
    let image=nativeImage.createFromPath(file);if(image.isEmpty())throw new Error(t('Не удалось открыть изображение. Выберите PNG, JPEG или WebP.'));
    const size=image.getSize(),scale=Math.min(1,2048/Math.max(size.width,size.height));
    if(scale<1)image=image.resize({width:Math.max(1,Math.round(size.width*scale)),height:Math.max(1,Math.round(size.height*scale)),quality:'best'});
    let src=image.toDataURL();
    while(src.length>8*1024*1024){const size=image.getSize();image=image.resize({width:Math.max(1,Math.round(size.width*.75)),height:Math.max(1,Math.round(size.height*.75)),quality:'best'});src=image.toDataURL();}
    return {src,name:path.basename(file).slice(0,255)};
  });
  handle('image:pick', async event => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { title: t('Вставить изображение'), properties: ['openFile', 'multiSelections'], filters: [{ name: t('Изображения'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
    if (result.canceled) return [];
    return result.filePaths.map(file => {
      if (fs.statSync(file).size > 25 * 1024 * 1024) throw new Error(t('Изображение слишком большое. Максимум - 25 МБ.'));
      let image = nativeImage.createFromPath(file); if (image.isEmpty()) throw new Error(t('Не удалось открыть изображение.'));
      if (image.getSize().width > 1800) image = image.resize({ width: 1800 });
      return { src: image.toDataURL(), alt: path.basename(file) };
    });
  });
  ipcMain.on('flush-result', (event, id, error) => {
    const pending = waiting.get(id); if (!trusted(event) || !pending || pending.sender !== event.sender) return;
    waiting.delete(id); if (error) pending.reject(String(error)); else pending.resolve();
  });
}
async function lockVault() {
  if (!security?.header.enabled) throw new Error(t('Сначала установите мастер-пароль в настройках защиты.'));
  if (!store || locking) return; locking = true;
  for (const window of [library, quick]) window.webContents.send('security-cover');
  try { await Promise.all([flushWindow(library), flushWindow(quick), ...exportJobs]); store = null; security.lock(); quick.hide(); library.webContents.reload(); quick.webContents.reload(); }
  catch(error){for(const window of [library,quick])if(!window.isDestroyed())window.webContents.send('security-uncover',t('Блокировка отменена: ')+error.message);throw error;}
  finally { locking = false; }
}
async function exportDocument(owner, request) {
  if (!['md', 'txt', 'pdf'].includes(request?.format)) throw new Error(t('Неизвестный формат экспорта.'));
  const book = collectExport(store, request), format = request.format;
  const filename = book.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0, 100) || t('Документ');
  const result = await dialog.showSaveDialog(owner, { title: request.scope === 'folder' ? t('Экспорт книги') : t('Экспорт документа'), defaultPath: path.join(app.getPath('documents'), filename + '.' + format), filters: [{ name: { md: 'Markdown', txt: t('Текстовый файл'), pdf: 'PDF' }[format], extensions: [format] }] });
  if (result.canceled || !result.filePath) return { canceled: true };
  const file = result.filePath.toLowerCase().endsWith('.' + format) ? result.filePath : result.filePath + '.' + format;
  let content;
  if (format === 'txt') content = toPlainText(book);
  if (format === 'md') {
    const directoryName = path.basename(file, path.extname(file)) + '.assets', directory = path.join(path.dirname(file), directoryName), assets = new Map();
    content = toMarkdown(book, source => { const image = imageAsset(source); assets.set(image.name, image.data); return './' + encodeURIComponent(directoryName) + '/' + image.name; });
    if (assets.size) fs.mkdirSync(directory, { recursive: true });
    for (const [name, data] of assets) {
      const assetPath = path.join(directory, name);
      if (!fs.existsSync(assetPath)) fs.writeFileSync(assetPath, data, { flag: 'wx' });
      else if (!fs.readFileSync(assetPath).equals(data)) throw new Error(t('Не удалось записать изображение: конфликт имени файла.'));
    }
  }
  if (format === 'pdf') {
    const printWindow = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
    try {
      await printWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(toPrintHtml(book)));
      await printWindow.webContents.executeJavaScript('Promise.all(Array.from(document.images, image => image.decode().catch(() => {}))).then(() => document.fonts.ready).then(() => true)');
      content = await printWindow.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:9px;color:#777;text-align:center;width:100%;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
    } finally { printWindow.destroy(); }
  }
  const temp = file + '.fiesta-' + crypto.randomUUID() + '.tmp';
  try { const fd = fs.openSync(temp, 'wx'); try { fs.writeFileSync(fd, content); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } fs.renameSync(temp, file); }
  finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  return { canceled: false, path: file, documents: book.entries.filter(entry => entry.kind === 'document').length };
}

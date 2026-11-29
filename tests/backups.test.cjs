const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {zipSync}=require('fflate'),{Security}=require('../electron/security.cjs'),{inspectBackup,restoreBackup}=require('../electron/backups.cjs'),{plainDoc}=require('../electron/document.cjs');
const temp=t=>{const folder=fs.mkdtempSync(path.join(os.tmpdir(),'fiesta-restore-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));return folder;};
test('backup restore validates password and every document, preserves original vault and opens a separate encrypted vault',async t=>{
  const source=temp(t),copies=temp(t),destination=temp(t),vault=new Security(source),store=vault.store();const note=store.saveNote({title:'Рукопись',text:'Сохранённая глава',doc:plainDoc('Сохранённая глава')});const revision=store.snapshotDocument(note.id);store.setTypography(note.id,{font:'serif',fontSize:19,lineHeight:1.8});await vault.enable('mountain-password-123');vault.setBackupFolder(copies);const backup=await vault.backup(),summary=await inspectBackup(backup);assert.equal(summary.documents,1);assert.equal(summary.encrypted,true);
  const original=fs.readFileSync(path.join(source,'data-v3.json'));await assert.rejects(restoreBackup(backup,destination,'wrong-password'));assert.equal(fs.readdirSync(destination).length,0);
  const restored=await restoreBackup(backup,destination,'mountain-password-123');assert.equal(restored.store().getNote(note.id).text,'Сохранённая глава');assert.equal(restored.store().readSnapshot(note.id,revision).document.text,'Сохранённая глава');assert.equal(restored.store().getNote(note.id).typography.lineHeight,1.8);assert.equal(restored.status().backupFolder,'');assert.deepEqual(fs.readFileSync(path.join(source,'data-v3.json')),original);restored.lock();vault.lock();
});
test('restore rejects nonempty destination and unsafe archive paths before writing any vault files',async t=>{
  const folder=temp(t),destination=temp(t),archive=path.join(folder,'unsafe.fnbak');fs.writeFileSync(archive,zipSync({'../outside.txt':Buffer.from('unsafe')}));await assert.rejects(inspectBackup(archive),/путь/);assert.equal(fs.readdirSync(destination).length,0);
  fs.writeFileSync(path.join(destination,'keep.txt'),'keep');await assert.rejects(restoreBackup(archive,destination),/пустую/);assert.equal(fs.readFileSync(path.join(destination,'keep.txt'),'utf8'),'keep');
});
test('legacy history becomes individual revision files and the old history remains readable',t=>{
  const vault=new Security(temp(t)),store=vault.store(),note=store.saveNote({title:'Глава',text:'Первая версия',doc:plainDoc('Первая версия')});
  const legacy={revision:'legacy-version',created:new Date().toISOString(),manual:true,document:store.getNote(note.id)};fs.mkdirSync(path.dirname(store.historyPath(note.id)),{recursive:true});fs.writeFileSync(store.historyPath(note.id),JSON.stringify([legacy]));const revision=store.snapshotDocument(note.id);
  assert.ok(fs.existsSync(store.revisionPath(note.id,revision)));assert.equal(store.listHistory(note.id).length,2);assert.equal(store.readSnapshot(note.id,'legacy-version').document.text,'Первая версия');assert.equal(store.listHistory(note.id)[0].document,undefined);
});
test('leading rejects invalid values without changing preferences or document settings',t=>{
  const store=new Security(temp(t)).store(),note=store.saveNote({title:'Глава',text:'Текст',doc:plainDoc('Текст')});assert.throws(()=>store.savePreferences({lineHeight:8}));assert.throws(()=>store.setTypography(note.id,{font:'sans',fontSize:17,lineHeight:NaN}));assert.equal(store.getPreferences().lineHeight,undefined);assert.equal(store.getNote(note.id).typography,undefined);
});

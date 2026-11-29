const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Security,seal,open}=require('../electron/security.cjs');
const {Store}=require('../electron/storage.cjs');
const {plainDoc}=require('../electron/document.cjs');
const {unzipSync}=require('fflate');
const temporary=()=>fs.mkdtempSync(path.join(os.tmpdir(),'fiesta-vault-'));
const input=text=>({title:'Секретная глава',text,doc:plainDoc(text)});

test('AES-GCM rejects tampering and moving ciphertext to a different document',()=>{
  const key=require('node:crypto').randomBytes(32),encoded=seal(key,Buffer.from('private'),'documents/a');
  assert.equal(open(key,encoded,'documents/a').toString(),'private');assert.throws(()=>open(key,encoded,'documents/b'));
  encoded[encoded.length-1]^=1;assert.throws(()=>open(key,encoded,'documents/a'));
});
test('snapshots preserve current state on restore; document typography and writing goals survive saves',()=>{
  const folder=temporary();try{const store=new Store(folder),note=store.saveNote(input('Первая версия'));
    store.setTypography(note.id,{font:'serif',fontSize:21});store.setGoal(note.id,5000);
    store.saveNote({...input('Вторая версия текста'),id:note.id,trackWriting:true});
    const snapshots=store.history(note.id);assert.equal(snapshots.length,1);assert.equal(snapshots[0].document.text,'Первая версия');
    const second=store.snapshotDocument(note.id,true);store.restoreSnapshot(note.id,snapshots[0].revision);
    assert.equal(store.getNote(note.id).text,'Первая версия');assert.equal(store.getNote(note.id).typography.font,'serif');assert.equal(store.getNote(note.id).wordGoal,5000);
    assert.ok(store.history(note.id).some(item=>item.revision===second));assert.equal(store.history(note.id)[0].document.text,'Вторая версия текста');
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
});
test('password encryption covers working copies and snapshots, survives restart, password change and backup',async()=>{
  const folder=temporary(),dest=temporary();try{
    let vault=new Security(folder),store=vault.store();const project=store.createFolder('Книга');const note=store.saveNote({...input('Секретный текст рукописи'),parentId:project.id});
    store.saveNote({...input('Изменённый секретный текст'),id:note.id});store.savePreferences({font:'serif',fontSize:20});store.saveNote({...input('Длинный текст '.repeat(22000)),title:'Большая глава'});
    await vault.enable('mountain-password-123');assert.equal(vault.status().enabled,true);
    for(const file of vault.dataFiles()){const bytes=fs.readFileSync(path.join(folder,file));assert.equal(bytes.subarray(0,6).toString(),'FNVLT1',file);assert.ok(!bytes.includes(Buffer.from('Секрет')));}
    vault.lock();assert.throws(()=>vault.store());vault=new Security(folder);await assert.rejects(vault.unlock('wrong-password'));await vault.unlock('mountain-password-123');
    store=vault.store();assert.equal(store.getNote(note.id).text,'Изменённый секретный текст');assert.equal(store.history(note.id)[0].document.text,'Секретный текст рукописи');
    assert.equal(store.getPreferences().font,'serif');store.saveNote({...input('Текст после разблокировки'),id:note.id});
    assert.throws(()=>vault.setBackupFolder(folder));assert.throws(()=>vault.setBackupFolder(path.join(folder,'documents')));vault.setBackupFolder(dest);
    const file=await vault.backup(),archive=unzipSync(fs.readFileSync(file));assert.ok(archive['security.json']);assert.equal(Buffer.from(archive['documents/'+note.id+'.json']).subarray(0,6).toString(),'FNVLT1');
    const restored=temporary();try{for(const [name,bytes]of Object.entries(archive)){const file=path.join(restored,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes);}const backupVault=new Security(restored);await backupVault.unlock('mountain-password-123');assert.equal(backupVault.store().getNote(note.id).text,'Текст после разблокировки');backupVault.lock();}finally{fs.rmSync(restored,{recursive:true,force:true});}
    await vault.changePassword('mountain-password-123','new-mountain-password');vault.lock();await assert.rejects(vault.unlock('mountain-password-123'));await vault.unlock('new-mountain-password');assert.equal(vault.store().getNote(note.id).text,'Текст после разблокировки');vault.lock();
  }finally{fs.rmSync(folder,{recursive:true,force:true});fs.rmSync(dest,{recursive:true,force:true});}
});
test('interrupted encryption resumes from journal without double encryption or plaintext copies',async()=>{
  const folder=temporary();try{let vault=new Security(folder);const store=vault.store(),note=store.saveNote(input('Не потерять текст'));store.savePreferences({fontSize:19});const finish=vault.finishEncryption.bind(vault);vault.finishEncryption=()=>{throw new Error('simulated interruption');};await assert.rejects(vault.enable('mountain-password-123'));const journal=JSON.parse(fs.readFileSync(vault.journal));const file=path.join(folder,journal.files[0]);fs.writeFileSync(file,seal(vault.key,fs.readFileSync(file),vault.context(file)));vault.lock();vault=new Security(folder);assert.equal(vault.status().locked,true);await vault.unlock('mountain-password-123');assert.equal(vault.store().getNote(note.id).text,'Не потерять текст');assert.equal(fs.existsSync(vault.journal),false);vault.lock();}finally{fs.rmSync(folder,{recursive:true,force:true});}
});

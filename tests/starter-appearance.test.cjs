const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Store}=require('../electron/storage.cjs'),{Security}=require('../electron/security.cjs'),{plainDoc}=require('../electron/document.cjs'),{extractAppearance,readStarterAppearance,seedFreshAppearance}=require('../electron/starter-appearance.cjs');
const assets=path.resolve(__dirname,'../assets');
function temporary(t){const folder=fs.mkdtempSync(path.join(os.tmpdir(),'fiesta-starter-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));return folder;}
test('appearance capture drops credentials, content, identity, progress and local paths',()=>{
  const extracted=extractAppearance({font:'sans',fontSize:17,backgroundBlur:1,backgroundDim:60,sidebarTransparency:40,sidebarBlur:30,sidebarColor:'#0B0B0C',password:'private',pinLength:4,security:{secret:'private'},documents:['private'],folders:['private'],draft:'private',dailyGoal:500,dailyProgress:{words:999},backupFolder:'C:\\Private',lastOpenedId:'private'});
  for(const value of Object.values(extracted))assert.notEqual(value,'private');for(const key of ['password','pinLength','security','documents','folders','draft','dailyGoal','dailyProgress','backupFolder','lastOpenedId'])assert.equal(key in extracted,false);
});
test('fresh database receives only the sealed appearance and stays empty and unprotected',t=>{
  const root=temporary(t),vault=new Security(root),store=vault.store(),preset=readStarterAppearance(assets);assert.equal(seedFreshAppearance(store,assets),true);assert.deepEqual(store.getPreferences(),preset);assert.equal(store.state.notes.length,0);assert.equal(store.state.folders.length,0);assert.equal(store.state.draft.text,'');assert.equal(vault.status().enabled,false);store.persist(store.snapshot());assert.deepEqual(new Store(root).getPreferences(),preset);assert.equal(seedFreshAppearance(store,assets),false);
});
test('existing appearance, explicit cleared background and existing content are preserved',t=>{
  const store=new Store(temporary(t));store.savePreferences({backgroundImage:null,backgroundDim:12,sidebarBlur:2});const before=fs.readFileSync(store.preferencesFile);assert.equal(seedFreshAppearance(store,assets),false);assert.deepEqual(fs.readFileSync(store.preferencesFile),before);
  const old=new Store(temporary(t)),note=old.saveNote({title:'Существующая глава',text:'Сохранить',doc:plainDoc('Сохранить')});assert.equal(fs.existsSync(old.preferencesFile),false);assert.equal(seedFreshAppearance(old,assets),false);assert.equal(old.getPreferences().backgroundImage,undefined);assert.equal(old.getNote(note.id).text,'Сохранить');
});
test('extra manifest fields and modified or external background files are rejected',t=>{
  const folder=temporary(t),source=JSON.parse(fs.readFileSync(path.join(assets,'default-appearance.json')));fs.copyFileSync(path.join(assets,'default-background.png'),path.join(folder,'default-background.png'));const file=path.join(folder,'default-appearance.json');
  for(const value of [{...source,security:{password:'private'}},{...source,preferences:{...source.preferences,documents:[]}},{...source,background:'C:\\Private\\photo.png'},{...source,preferences:{...source.preferences,backgroundDim:200}}]){fs.writeFileSync(file,JSON.stringify(value));assert.throws(()=>readStarterAppearance(folder));}fs.writeFileSync(file,JSON.stringify(source));fs.appendFileSync(path.join(folder,'default-background.png'),'tamper');assert.throws(()=>readStarterAppearance(folder));
});

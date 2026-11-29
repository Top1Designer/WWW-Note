const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {t,lt,setLanguage,resolveLanguage}=require('../electron/localization.cjs');
const {Store}=require('../electron/storage.cjs');
const {plainDoc}=require('../electron/document.cjs');
const {toPrintHtml}=require('../electron/export.cjs');

test('English templates translate app labels while interpolated document titles remain untouched',()=>{
  try{setLanguage('en');assert.equal(t('Новый документ'),'New document');assert.equal(lt(['Продолжить: ',''],'Новый документ'),'Continue: Новый документ');assert.equal(t('<button title="О приложении">О приложении</button>'),'<button title="About">About</button>');setLanguage('ru');assert.equal(t('Новый документ'),'Новый документ');assert.equal(resolveLanguage('auto','ru-RU'),'ru');assert.equal(resolveLanguage('auto','en-GB'),'en');assert.equal(resolveLanguage('auto','de-DE'),'en');}finally{setLanguage('ru');}
});
test('language settings persist without rewriting documents; English errors and exports preserve user text',()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'www-note-language-'));
  try{const store=new Store(home),note=store.saveNote({title:'Документы',text:'Внешний вид',doc:plainDoc('Внешний вид')});const before=fs.readFileSync(store.documentPath(note.id));store.savePreferences({language:'en'});assert.equal(new Store(home).getPreferences().language,'en');setLanguage('en');assert.throws(()=>store.savePreferences({language:'xx'}),/Unknown language/);assert.equal(new Store(home).getPreferences().language,'en');assert.deepEqual(fs.readFileSync(store.documentPath(note.id)),before);const html=toPrintHtml({title:note.title,scope:'document',entries:[{...store.getNote(note.id),depth:0}]});assert.ok(html.includes('lang="en"'));assert.ok(html.includes('Внешний вид'));assert.ok(html.includes('Документы'));}finally{setLanguage('ru');fs.rmSync(home,{recursive:true,force:true});}
});

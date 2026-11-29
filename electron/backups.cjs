const {t,lt,locale}=require('./localization.cjs');
const fs=require('node:fs');
const path=require('node:path');
const {unzip}=require('fflate');
const {Security}=require('./security.cjs');
const {validateDocument}=require('./storage.cjs');

const allowed=name=>['security.json','backup-format.json'].includes(name)||/^(data-v3|preferences)\.json(?:\.(?:bak|tmp)|\.damaged-[\w.-]+|\.crypto-[\w-]+)?$/.test(name)||/^documents\/[\w-]{1,100}\.json(?:\.(?:bak|tmp)|\.damaged-[\w.-]+|\.crypto-[\w-]+)?$/.test(name)||/^history\/(?:[\w-]{1,100}\/)?[\w-]{1,100}\.json(?:\.(?:bak|tmp)|\.damaged-[\w.-]+|\.crypto-[\w-]+)?$/.test(name);
async function readBackup(filename){
  const stat=await fs.promises.stat(filename);if(stat.size>512*1024*1024)throw new Error(t('Копия превышает допустимый размер 512 МБ.'));
  const bytes=await fs.promises.readFile(filename);let total=0,count=0;
  const entries=await new Promise((resolve,reject)=>{
    try{unzip(bytes,{filter:file=>{if(file.name.endsWith('/')&&['documents/','history/'].includes(file.name))return false;if(!allowed(file.name)||file.name.includes('..'))throw new Error(t('Недопустимый путь в резервной копии.'));if(++count>100000||file.originalSize>256*1024*1024||(total+=file.originalSize)>1024*1024*1024)throw new Error(t('Слишком большой объём распакованных данных.'));return true;}},(error,result)=>error?reject(error):resolve(result));}catch(error){reject(error);}
  });
  if(!entries['backup-format.json']||!entries['data-v3.json'])throw new Error(t('Это не резервная копия WWW Note.'));
  const format=JSON.parse(Buffer.from(entries['backup-format.json']).toString('utf8'));
  if(format.format!==1||typeof format.encrypted!=='boolean')throw new Error(t('Неподдерживаемый формат резервной копии.'));
  const header=entries['security.json']?JSON.parse(Buffer.from(entries['security.json']).toString('utf8')):{enabled:false,idleMinutes:15};
  if(!!header.enabled!==format.encrypted)throw new Error(t('Повреждены параметры защиты копии.'));
  return {entries,format,header};
}
async function inspectBackup(filename){const {entries,format,header}=await readBackup(filename);return {encrypted:format.encrypted,pinLength:Number.isInteger(header.pinLength)&&header.pinLength>=4&&header.pinLength<=8?header.pinLength:null,created:format.created,documents:Object.keys(entries).filter(name=>/^documents\/[\w-]+\.json$/.test(name)).length};}
async function restoreBackup(filename,destination,password=''){
  const target=fs.realpathSync(destination);if(path.dirname(target)===target||fs.readdirSync(target).length)throw new Error(t('Выберите пустую папку для восстановленной базы.'));
  const {entries,format,header}=await readBackup(filename),stage=fs.mkdtempSync(path.join(path.dirname(target),'.fiesta-restore-'));
  let vault,committed=false;
  try{
    for(const [name,data]of Object.entries(entries)){if(name==='backup-format.json'||name==='security.json')continue;const file=path.join(stage,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data,{flag:'wx'});}
    // Local paths in a copied header never become active configuration implicitly.
    const cleanHeader={...header,backupFolder:'',backupOnClose:false,lastBackup:null};fs.writeFileSync(path.join(stage,'security.json'),JSON.stringify(cleanHeader),{flag:'wx'});
    vault=new Security(stage);if(format.encrypted)await vault.unlock(password);const store=vault.store();
    for(const note of store.state.notes){store.getNote(note.id);for(const entry of store.history(note.id)){if(entry.document?.id!==note.id)throw new Error(t('Повреждена история документа.'));validateDocument(entry.document.doc);}}
    vault.lock();fs.rmdirSync(target);try{fs.renameSync(stage,target);}catch(error){fs.mkdirSync(target,{recursive:true});throw error;}committed=true;
    const result=new Security(target);if(format.encrypted)await result.unlock(password);return result;
  }finally{
    vault?.lock();if(!committed){const resolved=path.resolve(stage),parent=path.resolve(path.dirname(target));if(path.dirname(resolved)===parent&&path.basename(resolved).startsWith('.fiesta-restore-'))fs.rmSync(resolved,{recursive:true,force:true});}
  }
}
module.exports={inspectBackup,restoreBackup,readBackup};

const {t,lt,locale}=require('./localization.cjs');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { zip } = require('fflate');
const { Store } = require('./storage.cjs');
const scrypt = promisify(crypto.scrypt), magic = Buffer.from('FNVLT1');
function atomic(file, data) { const temp = file + '.crypto-' + crypto.randomUUID(); const fd = fs.openSync(temp, 'wx'); try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } fs.renameSync(temp, file); }
function seal(key, bytes, context = '') { const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(Buffer.concat([magic, Buffer.from(context)])); const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]); return Buffer.concat([magic, iv, cipher.getAuthTag(), encrypted]); }
function open(key, bytes, context = '') { if (!bytes.subarray(0, 6).equals(magic) || bytes.length < 34) throw new Error(t('Некорректный зашифрованный файл.')); const decipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(6, 18)); decipher.setAAD(Buffer.concat([magic, Buffer.from(context)])); decipher.setAuthTag(bytes.subarray(18, 34)); return Buffer.concat([decipher.update(bytes.subarray(34)), decipher.final()]); }
async function derive(password, salt) { return scrypt(password, Buffer.from(salt, 'base64'), 32, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }); }
const pinLength=header=>Number.isInteger(header.pinLength)&&header.pinLength>=4&&header.pinLength<=8?header.pinLength:null;
const keyContext=header=>pinLength(header)?'pin:'+header.pinLength:'';
function validatePin(pin){if(typeof pin!=='string'||pin.length<4||pin.length>8||/\D/.test(pin))throw new Error(t('PIN должен содержать от 4 до 8 цифр.'));}
class Security {
  constructor(folder) { this.folder = folder; fs.mkdirSync(folder, { recursive: true }); this.file = path.join(folder, 'security.json'); this.journal = path.join(folder, 'encryption-journal.json'); this.header = fs.existsSync(this.journal) ? JSON.parse(fs.readFileSync(this.journal, 'utf8')).header : fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : { enabled: false, idleMinutes: 15 }; this.key = null; this.failures = 0; this.backupError = null; }
  status() { return { enabled: !!this.header.enabled, locked: !!this.header.enabled && !this.key, pinLength:pinLength(this.header), idleMinutes: this.header.idleMinutes || 15, backupFolder: this.header.backupFolder || '', backupOnClose: !!this.header.backupOnClose, lastBackup: this.header.lastBackup || null, backupError: this.backupError }; }
  context(file) { return path.relative(this.folder, file).replace(/\\/g, '/').replace(/\.(bak|tmp)$|\.damaged-.*$/g, ''); }
  codec() { if (!this.key) { if (this.header.enabled) throw new Error(t('База заблокирована.')); return null; } const key = this.key; return { encrypt: (bytes, file) => seal(key, bytes, this.context(file)), decrypt: (bytes, file) => open(key, bytes, this.context(file)) }; }
  store() { return new Store(this.folder, this.codec()); }
  saveHeader() { atomic(this.file, JSON.stringify(this.header)); }
  unlock(password){const attempt=(this.unlockQueue||Promise.resolve()).catch(()=>{}).then(()=>this.attemptUnlock(password));this.unlockQueue=attempt.catch(()=>{});return attempt;}
  async attemptUnlock(password) {
    if (!this.header.enabled) return;
    if (typeof password !== 'string' || password.length > 1024) throw new Error(t('Некорректный пароль.'));
    if(pinLength(this.header)&&(/\D/.test(password)||password.length!==this.header.pinLength))throw new Error(t('Неверный PIN-код.'));
    const kek = await derive(password, this.header.salt);
    try { this.key = open(kek, Buffer.from(this.header.wrappedKey, 'base64'),keyContext(this.header)); this.failures = 0; }
    catch { this.failures++; await new Promise(resolve => setTimeout(resolve, Math.min(5000, this.failures * 350))); throw new Error(pinLength(this.header)?t('Неверный PIN-код.'):t('Неверный пароль или повреждён ключ базы.')); }
    finally { kek.fill(0); }
    if (fs.existsSync(this.journal)) this.finishEncryption();
    try { this.store(); } catch (error) { this.lock(); throw error; }
  }
  lock() { if (this.key) this.key.fill(0); this.key = null; }
  dataFiles() {
    const files = [];
    for (const prefix of ['data-v3.json', 'preferences.json']) for (const name of fs.readdirSync(this.folder)) if (name === prefix || name.startsWith(prefix + '.')) files.push(name);
    const walk=relative=>{const dir=path.join(this.folder,relative);if(!fs.existsSync(dir))return;for(const name of fs.readdirSync(dir)){const child=relative+'/'+name,stat=fs.lstatSync(path.join(this.folder,child));if(stat.isSymbolicLink())throw new Error(t('Ссылки внутри базы не поддерживаются.'));if(stat.isDirectory())walk(child);else if(stat.isFile())files.push(child);}};
    for(const directory of ['documents','history'])walk(directory);
    return files;
  }
  enablePin(pin){validatePin(pin);return this.enable(pin,{pin:true});}
  async enable(password,{pin=false}={}) {
    if (this.header.enabled) throw new Error(t('Защита уже включена.'));
    if(pin)validatePin(password);else if (typeof password !== 'string' || password.length < 10 || password.length > 1024) throw new Error(t('Используйте пароль от 10 символов.'));
    if(this.backupJob)await this.backupJob;
    const salt = crypto.randomBytes(16).toString('base64'), kek = await derive(password, salt); this.key = crypto.randomBytes(32);
    const nextHeader={...this.header,pinLength:pin?password.length:undefined};
    this.header = { ...nextHeader, enabled: true, version: 1, cipher: 'AES-256-GCM', kdf: { name: 'scrypt', N: 131072, r: 8, p: 1 }, salt, wrappedKey: seal(kek, this.key,keyContext(nextHeader)).toString('base64') }; kek.fill(0);
    atomic(this.journal, JSON.stringify({ header: this.header, files: this.dataFiles() }));
    this.finishEncryption();
  }
  finishEncryption() {
    const journal = JSON.parse(fs.readFileSync(this.journal, 'utf8'));
    for (const relative of journal.files) {
      const file = path.resolve(this.folder, relative); if (!file.startsWith(path.resolve(this.folder) + path.sep)) throw new Error(t('Некорректный путь миграции.'));
      if (!fs.existsSync(file)) continue; const bytes = fs.readFileSync(file);
      if (bytes.subarray(0, 6).equals(magic)) { open(this.key, bytes, this.context(file)); continue; }
      atomic(file, seal(this.key, bytes, this.context(file)));
    }
    this.store(); this.saveHeader(); fs.unlinkSync(this.journal);
  }
  changePin(current,pin){validatePin(pin);return this.changePassword(current,pin,{pin:true});}
  async changePassword(oldPassword, password,{pin=false}={}) {
    if (!this.header.enabled) throw new Error(t('Сначала включите защиту.'));
    if(pin)validatePin(password);else if (typeof password !== 'string' || password.length < 10 || password.length > 1024) throw new Error(t('Используйте пароль от 10 символов.'));
    const old = await derive(oldPassword, this.header.salt); let key;
    try { key = open(old, Buffer.from(this.header.wrappedKey, 'base64'),keyContext(this.header)); } catch { throw new Error(pinLength(this.header)?t('Неверный текущий PIN-код.'):t('Неверный текущий пароль.')); } finally { old.fill(0); }
    const salt = crypto.randomBytes(16).toString('base64'), next = await derive(password, salt);
    const header = { ...this.header, salt,pinLength:pin?password.length:undefined };header.wrappedKey=seal(next,key,keyContext(header)).toString('base64'); next.fill(0); key.fill(0); atomic(this.file, JSON.stringify(header)); this.header = header;
  }
  configure(patch) {
    if ('idleMinutes' in patch && ![1,5,15,30,60].includes(patch.idleMinutes)) throw new Error(t('Некорректное время блокировки.'));
    if ('backupOnClose' in patch && typeof patch.backupOnClose !== 'boolean') throw new Error(t('Некорректная настройка.'));
    this.header = { ...this.header, idleMinutes: patch.idleMinutes ?? this.header.idleMinutes, backupOnClose: patch.backupOnClose ?? this.header.backupOnClose }; this.saveHeader();
  }
  setBackupFolder(folder) {
    const dest = fs.realpathSync(folder), source = fs.realpathSync(this.folder), relative = path.relative(source, dest);
    if (!relative || !relative.startsWith('..') && !path.isAbsolute(relative)) throw new Error(t('Папка копий должна находиться вне базы.'));
    this.header.backupFolder = dest; this.saveHeader();
  }
  backup() {
    if(this.backupJob)return this.backupJob;
    this.backupJob=this.performBackup().finally(()=>{this.backupJob=null;});return this.backupJob;
  }
  async performBackup() {
    if (!this.header.backupFolder) throw new Error(t('Выберите папку резервных копий.'));
    if (fs.existsSync(this.journal)) throw new Error(t('Дождитесь завершения шифрования.'));
    this.setBackupFolder(this.header.backupFolder);
    const entries = {}, files = this.dataFiles(); if (fs.existsSync(this.file)) files.push('security.json');
    for (const file of files) entries[file] = fs.readFileSync(path.join(this.folder, file));
    entries['backup-format.json'] = Buffer.from(JSON.stringify({ format: 1, created: new Date().toISOString(), encrypted: !!this.header.enabled }));
    const filename = path.join(this.header.backupFolder, 'Fiesta-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomUUID().slice(0,8) + '.fnbak');
    const archive=await new Promise((resolve,reject)=>zip(entries,{level:1},(error,result)=>error?reject(error):resolve(result)));
    atomic(filename, archive); this.header.lastBackup = new Date().toISOString(); this.backupError = null; this.saveHeader(); return filename;
  }
}
module.exports = { Security, seal, open };

const {_electron:electron}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Store}=require('../electron/storage.cjs'),{Security}=require('../electron/security.cjs'),{plainDoc}=require('../electron/document.cjs');
const {action,choose}=require('./ui-helpers.cjs');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'www-note-localization-')),store=new Store(home),userText='Документы Внешний вид Новый документ';
const note=store.saveNote({title:'Русская глава',text:userText,doc:plainDoc(userText)});store.savePreferences({language:'en'});
let app,page;const errors=[];
async function launch(){const env={...process.env,FIESTA_TEST:'1',FIESTA_NOTES_HOME:home};delete env.ELECTRON_RUN_AS_NODE;app=await electron.launch({...process.env.FIESTA_EXECUTABLE?{executablePath:path.resolve(process.env.FIESTA_EXECUTABLE),args:[]}:{args:['.']},env});await app.firstWindow();for(let i=0;i<60;i++){page=app.windows().find(w=>w.url().includes('mode=library'));if(page)break;await new Promise(r=>setTimeout(r,50));}page.on('pageerror',e=>errors.push(e.message));await page.waitForSelector('body[data-ready]');}
async function ready(language,locked=false){await page.waitForFunction(({language,locked})=>document.documentElement.lang===language&&document.body.dataset.ready===(locked?'locked':'true'),{language,locked},{timeout:15000});}
async function appearance(){await action(page,'#appearance-toggle');await page.locator('#appearance-dialog').waitFor({state:'visible'});}
async function close(){await app.close();app=null;}
(async()=>{
  await launch();await ready('en');
  console.log('English editor ready.');
  assert.equal(await page.locator('#note-title').inputValue(),'Русская глава');assert.equal(await page.locator('#library-editor .tiptap').textContent(),userText);
  assert.equal(await page.locator('#search').getAttribute('placeholder'),'Search...');
  await page.waitForFunction(()=>document.querySelector('#word-count').textContent==='5 words',null,{timeout:10000});
  assert.ok((await page.locator('#document-meta').textContent()).startsWith('CREATED '));
  await page.keyboard.press('Control+k');await page.locator('#command-query').fill('Appearance');assert.ok((await page.locator('#command-results').textContent()).includes('Appearance'));await page.keyboard.press('Escape');
  await appearance();assert.equal(await page.locator('#appearance-heading').textContent(),'Appearance');assert.equal(await page.locator('#language-select').evaluate(n=>n.value),'en');assert.equal(await page.locator('#theme-select').getAttribute('aria-label'),'App theme');
  const visible=await page.locator('#appearance-dialog').innerText();assert.ok(!/[\u0400-\u04ff]/.test(visible),visible);
  await page.locator('#appearance-dialog .dialog-dismiss').click();
  await page.locator('#library-editor .tiptap').click();await page.keyboard.press('Control+End');await page.keyboard.insertText(' Несохранённый текст');
  await appearance();await choose(page,'#language-select','ru');await ready('ru');
  console.log('Language switch saved document edits.');
  assert.equal(new Store(home).getNote(note.id).text,userText+' Несохранённый текст');
  assert.equal(await page.locator('#search').getAttribute('placeholder'),'Поиск...');
  await appearance();await choose(page,'#language-select','en');await ready('en');await close();
  await launch();await ready('en');assert.equal(new Store(home).getPreferences().language,'en');await close();
  const security=new Security(home);await security.enablePin('0042');security.lock();
  await launch();await ready('en',true);assert.equal(await page.locator('#locked-heading').textContent(),'Your personal space');assert.equal(await page.locator('#lock-description').textContent(),'Enter your PIN');
  console.log('English lock screen ready.');
  await choose(page,'#lock-language','ru');await ready('ru',true);assert.equal(await page.locator('#locked-heading').textContent(),'Личное пространство');
  await choose(page,'#lock-language','en');await ready('en',true);await page.keyboard.type('9999');await page.waitForFunction(()=>document.querySelector('#unlock-error').textContent.includes('Incorrect PIN'));
  await page.waitForFunction(()=>!document.querySelector('#vault-lock .pin-field')?.classList.contains('pin-error'));await page.waitForTimeout(650);await page.keyboard.type('0042');await ready('en');assert.equal(await page.locator('#note-title').inputValue(),'Русская глава');assert.equal(await page.locator('#library-editor .tiptap').textContent(),userText+' Несохранённый текст');
  assert.deepEqual(errors,[]);await close();console.log('PASS: English and Russian UI, translated dynamic commands/settings/native errors, saved edits on language change, restart persistence, English lock screen and locked-language switch; user content untouched.');
})().catch(async error=>{console.error(error,errors);process.exitCode=1;if(page){fs.mkdirSync('test-artifacts',{recursive:true});await page.screenshot({path:'test-artifacts/localization-failure.png'}).catch(()=>{});}}).finally(async()=>{if(app)await app.close().catch(()=>{});fs.rmSync(home,{recursive:true,force:true,maxRetries:5,retryDelay:300});});

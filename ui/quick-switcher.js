import {t,lt,locale} from './localization.js';
import {icon} from './icons.js';

export function setupQuickSwitcher(api,editor,{getState,getSelected,selectDocument,createQuickDocument,closePanels,notify,quick=false}){
  if(quick)return {flush:()=>Promise.resolve()};
  const overlay=document.createElement('dialog');overlay.id='quick-switcher';overlay.className='feature-dialog spotlight';overlay.setAttribute('aria-label',t('Быстрый выбор документа'));
  overlay.innerHTML=lt`<div class="spotlight-search">${icon('search',18)}<input id="quick-switcher-query" aria-label="Поиск документов" placeholder="Найти документ…" autocomplete="off"><kbd>/</kbd></div><div id="quick-switcher-results" role="listbox" aria-label="Последние документы"></div><div class="spotlight-hint"><span>Начните писать - текст попадёт в документ</span><span><kbd>↑ ↓</kbd> выбор · <kbd>Enter / Esc</kbd> продолжить</span></div><input id="quick-type-buffer" class="capture-buffer" aria-label="Быстрый ввод в текущий документ" autocomplete="off">`;
  document.body.append(overlay);const query=overlay.querySelector('#quick-switcher-query'),buffer=overlay.querySelector('#quick-type-buffer'),list=overlay.querySelector('#quick-switcher-results');
  const direct=document.createElement('textarea');direct.className='capture-buffer';direct.id='quick-direct-buffer';direct.setAttribute('aria-label',t('Подготовка документа для ввода'));document.querySelector('.app-shell').append(direct);
  const recovery=document.createElement('dialog');recovery.id='quick-input-recovery';recovery.className='feature-dialog';recovery.innerHTML=t('<header><h2>Текст ещё не записан</h2></header><p>Не удалось открыть документ. Текст остаётся здесь до успешного сохранения; его можно скопировать.</p><textarea aria-label="Несохранённый текст"></textarea><button class="primary">Повторить</button>');document.body.append(recovery);
  let results=[],active=0,target=null,routing=Promise.resolve(),routeBusy=false,pendingText='',composing=false,compositionDone,errorState=false,epoch=0;
  const notes=()=>getState()?.notes?.filter(note=>!note.deleted)||[];
  function currentDocument(){return notes().find(note=>note.id===getSelected())||notes().find(note=>note.id===getState()?.lastOpenedId)||recent()[0]||notes()[0];}
  function recent(){const state=getState();return (state?.recentDocuments||[]).map(id=>notes().find(note=>note.id===id)).filter(Boolean).slice(0,5);}
  function path(id){const parts=[];while(id){const folder=getState()?.folders?.find(folder=>folder.id===id);if(!folder)break;parts.unshift(folder.title);id=folder.parentId;}return parts.join(' / ')||t('Вне папок');}
  function syncActive(){for(const [index,button]of [...list.querySelectorAll('button')].entries()){button.classList.toggle('active',index===active);button.setAttribute('aria-selected',String(index===active));}const button=list.querySelectorAll('button')[active];for(const input of [buffer,query])if(button)input.setAttribute('aria-activedescendant',button.id);button?.scrollIntoView({block:'nearest'});}
  function render(){
    const value=query.value.trim().toLocaleLowerCase(locale()),current=currentDocument();target=current?.id||null;
    const continueItem={kind:'continue',id:target,title:t('Продолжить: ')+(current?.title||t('новая заметка')),hint:current?path(current.parentId):t('Начать писать'),glyph:'note'};
    const createItem={kind:'create',title:t('Создать новую быструю заметку'),hint:t('С текущей датой и временем'),glyph:'plus'};
    const choices=value?notes().filter(note=>value.split(/\s+/).every(term=>(note.title+' '+path(note.parentId)).toLocaleLowerCase(locale()).includes(term))).sort((a,b)=>{const score=note=>note.title.toLocaleLowerCase(locale())===value?0:note.title.toLocaleLowerCase(locale()).startsWith(value)?1:2;return score(a)-score(b);}).slice(0,30):recent().filter(note=>note.id!==target);
    // The current document already has a dedicated first row.
    results=value?[...choices.map(note=>({kind:'document',id:note.id,title:note.title||t('Без названия'),hint:path(note.parentId),glyph:'note'})),createItem]:[continueItem,createItem,...choices.map(note=>({kind:'document',id:note.id,title:note.title||t('Без названия'),hint:path(note.parentId),glyph:'note'}))];
    active=0;list.replaceChildren();for(const [index,item]of results.entries()){const button=document.createElement('button');button.id='quick-result-'+index;button.dataset.kind=item.kind;button.dataset.documentId=item.id||'';button.setAttribute('role','option');button.innerHTML=icon(item.glyph,16);const text=document.createElement('span'),title=document.createElement('span'),hint=document.createElement('small');text.className='spotlight-item-text';title.textContent=item.title;hint.textContent=item.hint;text.append(title,hint);button.append(text);if(index===0&&!value){const key=document.createElement('kbd');key.textContent='Enter';button.append(key);}button.onmousedown=event=>event.preventDefault();button.onclick=()=>choose(index);list.append(button);}syncActive();
  }
  function close(){if(overlay.open)overlay.close();query.value='';buffer.value='';}
  async function ensureDocument(id=target){const note=notes().find(note=>note.id===id);if(note){if(getSelected()!==note.id)await selectDocument(note.id);}else await createQuickDocument();}
  function route(text='',{id=target,create=false}={}){
    if(routeBusy){pendingText+=text;return routing;}pendingText+=text+direct.value;
    routeBusy=true;const generation=epoch;direct.value='';close();direct.focus({preventScroll:true});
    routing=(async()=>{try{if(create)await createQuickDocument();else await ensureDocument(id);if(composing)await new Promise(resolve=>{compositionDone=resolve;});if(generation!==epoch)return;const typed=pendingText+direct.value;if(typed&&!editor.commands.insertContent({type:'text',text:typed}))throw new Error(t('Не удалось вставить текст.'));pendingText='';direct.value='';errorState=false;if(!document.body.classList.contains('vault-locked'))editor.view.focus();}catch(error){errorState=true;notify(error.message);pendingText+=direct.value;direct.value='';recovery.querySelector('textarea').value=pendingText;if(!document.body.classList.contains('vault-locked')&&!recovery.open)recovery.showModal();}finally{routeBusy=false;}})();return routing;
  }
  async function choose(index){const item=results[index];if(!item)return;return route('',{id:item.kind==='document'?item.id:target,create:item.kind==='create'});}
  function search(){query.focus();query.select();}
  function show(){
    if(document.body.classList.contains('vault-locked'))return;
    if(document.querySelector('dialog[open]:not(#quick-switcher)'))return;
    if(composing)return;closePanels();close();target=currentDocument()?.id||null;
    if(getState()?.preferences?.quickSwitcher===false){if(target===getSelected()&&editor.isEditable&&!pendingText&&!direct.value){editor.view.focus();return;}route();return;}
    query.value='';buffer.value='';render();overlay.showModal();buffer.focus({preventScroll:true});
  }
  query.oninput=render;
  overlay.addEventListener('keydown',event=>{
    if(event.isComposing||composing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();route();}
    else if(event.key==='Enter'){event.preventDefault();event.stopImmediatePropagation();choose(active);}
    else if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();event.stopImmediatePropagation();active=(active+(event.key==='ArrowDown'?1:-1)+results.length)%results.length;syncActive();}
    else if(event.target===buffer&&event.key==='/'){event.preventDefault();search();}
    else if((event.ctrlKey||event.metaKey)&&event.code==='KeyF'){event.preventDefault();event.stopImmediatePropagation();search();}
  },true);
  overlay.addEventListener('cancel',event=>{event.preventDefault();route();});
  buffer.addEventListener('beforeinput',event=>{if(!event.isComposing&&!composing&&event.inputType==='insertText'&&event.data){event.preventDefault();route(event.data);}});
  buffer.addEventListener('input',()=>{if(!composing&&buffer.value)route(buffer.value);});
  buffer.addEventListener('compositionstart',()=>{composing=true;});buffer.addEventListener('compositionend',event=>{composing=false;const text=event.data||buffer.value;if(text)route(text);});
  buffer.addEventListener('paste',event=>{event.preventDefault();const text=event.clipboardData?.getData('text/plain')||'';if(text)route(text);});
  direct.addEventListener('compositionstart',()=>{composing=true;});direct.addEventListener('compositionend',()=>{composing=false;compositionDone?.();compositionDone=null;});
  recovery.querySelector('textarea').oninput=event=>{pendingText=event.target.value;};recovery.querySelector('button').onclick=()=>{recovery.close();route();};recovery.addEventListener('cancel',event=>event.preventDefault());
  api.onGlobalCapture(show);
  api.onSecurityUncover(()=>{if(errorState&&pendingText&&!recovery.open)recovery.showModal();});
  document.addEventListener('security-covering',()=>{close();if(!routeBusy)epoch++;if(composing){composing=false;compositionDone?.();compositionDone=null;}});
  return {show,flush:async()=>{await routing;if(errorState&&pendingText)throw new Error(t('Сначала сохраните текст из быстрого ввода.'));}};
}

import {t,lt,locale} from './localization.js';
import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { icon } from './icons.js';
import { countStatistics } from '../electron/statistics.cjs';
import {setupSecurityPanel} from './security-panel.js';

export const ParagraphFocus = Extension.create({
  name:'paragraphFocus',
  addProseMirrorPlugins(){return [new Plugin({props:{decorations(state){
    if(!document.body.classList.contains('zen')||!document.body.classList.contains('paragraph-focus'))return DecorationSet.empty;
    const decorations=[], position=state.selection.head;
    state.doc.descendants((node,pos)=>{if(node.isTextblock && !(position>pos&&position<=pos+node.nodeSize))decorations.push(Decoration.node(pos,pos+node.nodeSize,{class:'unfocused-paragraph'}));});
    return DecorationSet.create(state.doc,decorations);
  }}})];},
});
function dialog(id,title,markup){const element=document.createElement('dialog');element.id=id;element.className='feature-dialog';element.innerHTML=lt`<header><h2>${title}</h2><button class="dialog-dismiss" type="button" aria-label="Закрыть">${icon('close')}</button></header>${markup}`;element.querySelector('.dialog-dismiss').onclick=()=>element.close();document.body.append(element);return element;}
export function setupExperience(api,editor,options){
  const {getState,getSelected,flush,reload,select,createDocument,createFolder,showFolder,notify,exitFocus}=options;
  const quick=document.body.classList.contains('quick-mode');
  const documentNow=()=>getState()?.notes?.find(n=>n.id===getSelected());
  const header=document.querySelector('.writing-controls');
  const controls=document.createElement('details');controls.id='writer-modes';controls.innerHTML=lt`<summary aria-label="Режимы письма" title="Режимы письма">${icon('note')}</summary><div class="modes-menu"><label><input type="checkbox" id="typewriter-enabled">Пишущая машинка</label><label><input type="checkbox" id="paragraph-focus-enabled">Фокус на абзаце в Zen</label><button id="open-goals" type="button">Цели по словам</button><button id="open-history" type="button">История версий</button></div>`;header.prepend(controls);
  const securityButton=document.createElement('button');securityButton.id='security-toggle';securityButton.className='header-tool';securityButton.innerHTML=icon('settings');securityButton.title=t('Защита и резервные копии · Ctrl+L');securityButton.setAttribute('aria-label',t('Защита и резервные копии'));header.append(securityButton);
  let preferenceQueue=Promise.resolve(),centerFrame,activityAt=0;
  function savePreferences(patch){preferenceQueue=preferenceQueue.catch(()=>{}).then(()=>api.savePreferences(patch)).then(value=>{if(getState())getState().preferences=value;sync();}).catch(error=>notify(error.message));return preferenceQueue;}
  const scroll=editor.view.dom.closest('.editor-scroll');
  function center(){if(!document.body.classList.contains('typewriter')||!editor.isFocused||editor.view.composing)return;cancelAnimationFrame(centerFrame);centerFrame=requestAnimationFrame(()=>{const coordinates=editor.view.coordsAtPos(editor.state.selection.head),rect=scroll.getBoundingClientRect(),target=scroll.scrollTop+coordinates.top-rect.top-rect.height/2;scroll.scrollTo({top:Math.max(0,target),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});}
  document.querySelector('#typewriter-enabled').onchange=e=>savePreferences({typewriter:e.target.checked});
  document.querySelector('#paragraph-focus-enabled').onchange=e=>savePreferences({paragraphFocus:e.target.checked});
  editor.on('update',center);editor.on('selectionUpdate',center);
  document.addEventListener('pointerdown',e=>{if(!controls.contains(e.target))controls.open=false;});
  for(const event of ['pointerdown','keydown','wheel'])document.addEventListener(event,()=>{if(Date.now()-activityAt>1000){activityAt=Date.now();api.activity();}},{passive:true});

  const goals=dialog('goals-dialog',t('Цель по словам'),t('<label>Цель для главы<input id="chapter-goal" type="number" min="0" max="1000000" step="100"></label><label>Дневная цель<input id="daily-goal" type="number" min="0" max="1000000" step="100"></label><p>0 - отключить. Дневная цель учитывает чистый прирост слов; отмена уменьшает результат.</p><button class="primary" id="save-goals">Сохранить</button>'));
  const goalButton=document.createElement('button');goalButton.id='goal-progress';goalButton.innerHTML=t('<span class="goal-label">Цель</span><span class="goal-track"><span></span></span>');document.querySelector('.document-footer').append(goalButton);
  function openGoals(){if(!documentNow())return;controls.open=false;document.querySelector('#chapter-goal').value=documentNow().wordGoal||0;document.querySelector('#daily-goal').value=getState().preferences.dailyGoal||0;goals.showModal();}
  goalButton.onclick=openGoals;document.querySelector('#open-goals').onclick=openGoals;
  document.querySelector('#save-goals').onclick=async()=>{try{await flush();await api.setGoal(getSelected(),Number(document.querySelector('#chapter-goal').value));await savePreferences({dailyGoal:Number(document.querySelector('#daily-goal').value)});await reload(false);goals.close();sync();}catch(error){notify(error.message);}};
  function updateGoal(){const note=documentNow();goalButton.disabled=!note;const count=countStatistics(editor.getText()).words,target=note?.wordGoal||getState()?.preferences?.dailyGoal||0,current=note?.wordGoal?count:Math.max(0,getState()?.todayWords||0);goalButton.querySelector('.goal-label').textContent=target?`${current.toLocaleString(locale())} / ${target.toLocaleString(locale())} ${note?.wordGoal?t('в главе'):t('сегодня')}`:t('Цель');goalButton.querySelector('.goal-track').hidden=!target;goalButton.querySelector('.goal-track>span').style.width=(target?Math.min(100,current/target*100):0)+'%';}
  let goalTimer;editor.on('update',()=>{clearTimeout(goalTimer);goalTimer=setTimeout(updateGoal,650);});

  const history=dialog('history-dialog',t('История документа'),t('<div class="history-layout"><div id="history-list"></div><div><p id="history-description"></p><pre id="history-preview"></pre><button class="primary" id="restore-version" disabled>Восстановить эту версию</button></div></div><button class="secondary" id="create-version">Создать снимок сейчас</button>'));
  let revision=null,historyDocument=null;
  async function openHistory(){
    if(!documentNow())return;controls.open=false;await flush();historyDocument=getSelected();revision=null;
    document.querySelector('#history-preview').textContent=t('Выберите версию для просмотра.');document.querySelector('#restore-version').disabled=true;
    const list=document.querySelector('#history-list');list.replaceChildren();const entries=await api.history(historyDocument);
    for(const item of entries){
      const button=document.createElement('button');button.textContent=new Date(item.created).toLocaleString(locale())+(item.manual?t(' · вручную'):t(' · авто'));
      button.onclick=async()=>{const requested=item.revision;revision=requested;document.querySelector('#restore-version').disabled=true;document.querySelector('#history-preview').textContent=t('Загружаем версию…');try{const previous=await api.historyRead(historyDocument,requested);if(revision!==requested)return;document.querySelector('#history-preview').textContent=previous.title+'\n\n'+previous.text;document.querySelector('#restore-version').disabled=false;}catch(error){notify(error.message);}};
      list.append(button);
    }
    if(!entries.length)list.textContent=t('Снимков пока нет.');if(!history.open&&!document.body.classList.contains('vault-locked'))history.showModal();
  }
  document.querySelector('#open-history').onclick=()=>openHistory().catch(error=>notify(error.message));
  document.querySelector('#create-version').onclick=async()=>{try{await flush();await api.historyCreate(historyDocument);await openHistory();}catch(error){notify(error.message);}};
  document.querySelector('#restore-version').onclick=async()=>{try{await flush();await api.historyRestore(historyDocument,revision);history.close();await reload(true);notify(t('Версия восстановлена. Текущее состояние сохранено отдельным снимком.'));}catch(error){notify(error.message);}};

  const {openSecurity,showLock}=setupSecurityPanel(api,{getState,flush,notify,button:securityButton,beforeOpen:()=>{controls.open=false;}});

  const palette=dialog('command-palette',t('Быстрый переход'),t('<input id="command-query" aria-label="Поиск документов и команд" placeholder="Документ, папка или команда…" autocomplete="off"><div id="command-results" role="listbox"></div>'));
  let results=[],active=0;
  const commands=[[t('Новый документ'),()=>createDocument()],[t('Новая папка'),()=>createFolder()],[t('Режим фокуса'),()=>document.querySelector('#focus-toggle').click()],[t('Пишущая машинка'),()=>savePreferences({typewriter:!getState()?.preferences?.typewriter})],[t('Фокус на абзаце'),()=>savePreferences({paragraphFocus:!getState()?.preferences?.paragraphFocus})],[t('История версий'),openHistory],[t('Цель по словам'),openGoals],[t('Защита и резервные копии'),openSecurity],[t('Заблокировать'),()=>api.lock()]];
  const extraCommands=[];
  function registerCommands(items){for(const item of items){const index=extraCommands.findIndex(existing=>existing.label===item.label);if(index<0)extraCommands.push(item);else extraCommands[index]=item;}}
  function renderCommands(){
    const query=document.querySelector('#command-query').value.trim().toLocaleLowerCase(locale()),state=getState(),terms=query.split(/\s+/);
    const documents=(state?.notes||[]).filter(note=>!note.deleted).sort((a,b)=>b.updated.localeCompare(a.updated)).map(note=>({label:note.title||t('Без названия'),kind:t('Документ · ')+folderPath(note.parentId),run:()=>select(note.id)}));
    const folders=(state?.folders||[]).filter(folder=>!folder.deleted).map(folder=>({label:folder.title,kind:t('Папка · ')+folderPath(folder.parentId),run:()=>showFolder(folder.id)}));
    const actions=[...commands.map(([label,run])=>({label,kind:t('Команда'),run})),...extraCommands.filter(item=>!item.when||item.when()).map(item=>({...item,kind:t('Команда')}))];
    const score=item=>{const title=item.label.toLocaleLowerCase(locale());return !query?0:title===query?0:title.startsWith(query)?1:terms.every(term=>title.includes(term))?2:3;};
    results=[...documents,...folders,...actions].filter(item=>terms.every(term=>(item.label+' '+item.kind).toLocaleLowerCase(locale()).includes(term))).sort((a,b)=>score(a)-score(b)).slice(0,40);
    active=0;const list=document.querySelector('#command-results');list.replaceChildren();
    for(const [index,item]of results.entries()){const button=document.createElement('button');button.setAttribute('role','option');const title=document.createElement('span');title.textContent=item.label;const hint=document.createElement('small');hint.textContent=item.kind;button.append(title,hint);button.onclick=()=>runCommand(index);list.append(button);}
    if(!results.length)list.textContent=t('Ничего не найдено');syncCommand();
  }
  function folderPath(id){const parts=[];while(id){const node=getState()?.folders.find(n=>n.id===id);if(!node)break;parts.unshift(node.title);id=node.parentId;}return parts.join(' / ')||t('Корень');}
  function syncCommand(){for(const [i,button]of [...document.querySelectorAll('#command-results button')].entries()){button.classList.toggle('active',i===active);button.setAttribute('aria-selected',String(i===active));}document.querySelectorAll('#command-results button')[active]?.scrollIntoView({block:'nearest'});}
  async function runCommand(index){const item=results[index];if(!item)return;palette.close();try{await item.run();}catch(error){notify(error.message);}}
  function openPalette(){if(quick){api.action('library');return;}if(!getState()?.notes)return;exitFocus();document.querySelector('#command-query').value='';renderCommands();palette.showModal();document.querySelector('#command-query').focus();}
  document.querySelector('#command-query').oninput=renderCommands;document.querySelector('#command-query').onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=(active+(e.key==='ArrowDown'?1:-1)+results.length)%Math.max(1,results.length);syncCommand();}if(e.key==='Enter'){e.preventDefault();runCommand(active);}};
  document.addEventListener('keydown',e=>{if(document.body.classList.contains('vault-locked'))return;const ctrl=e.ctrlKey||e.metaKey;if(ctrl&&e.code==='KeyK'){e.preventDefault();e.stopImmediatePropagation();if(!document.querySelector('dialog[open]'))openPalette();}if(ctrl&&e.code==='KeyL'){e.preventDefault();e.stopImmediatePropagation();api.securityStatus().then(status=>status.enabled?api.lock():openSecurity()).catch(error=>notify(error.message));}},true);
  const commandButton=document.createElement('button');commandButton.id='command-toggle';commandButton.className='header-tool';commandButton.innerHTML=icon('search');commandButton.title=t('Быстрый переход · Ctrl+K');commandButton.setAttribute('aria-label',t('Быстрый переход'));commandButton.onclick=openPalette;header.prepend(commandButton);
  function sync(){const prefs=getState()?.preferences||{};document.querySelector('#typewriter-enabled').checked=!!prefs.typewriter;document.querySelector('#paragraph-focus-enabled').checked=!!prefs.paragraphFocus;document.body.classList.toggle('typewriter',!!prefs.typewriter);document.body.classList.toggle('paragraph-focus',!!prefs.paragraphFocus);editor.view.dispatch(editor.state.tr.setMeta('display-refresh',true));controls.classList.toggle('unavailable',!documentNow()&&!quick);document.querySelector('#open-history').disabled=quick||!documentNow();updateGoal();center();}
  return {sync,showLock,openHistory,openSecurity,openPalette,registerCommands,flush:()=>preferenceQueue};
}

import {t,lt,locale} from './localization.js';
import { icon } from './icons.js';
import {TextSelection} from '@tiptap/pm/state';

export function setupShell(api,editor,{getState,getSelected,onFilter,onFolder,exitFocus,onPreferences,rename}) {
  const $=selector=>document.querySelector(selector),quick=document.body.classList.contains('quick-mode');
  const bar=$('.titlebar'),drawer=$('.notes-panel');
  const leading=document.createElement('div');leading.className='header-leading';
  leading.innerHTML=lt`<span class="wordmark app-logo" role="img" aria-label="WWW Note"></span><button id="drawer-toggle" class="header-tool" aria-label="Папки и главы" title="Папки и главы · Ctrl+Tab" aria-keyshortcuts="Control+Tab Control+Backslash" aria-expanded="false" aria-controls="navigation-drawer">${icon('outline')}</button><nav id="breadcrumbs" aria-label="Путь документа"></nav>`;
  $('.titlebar-brand').replaceWith(leading);
  drawer.id='navigation-drawer';drawer.setAttribute('aria-label',t('Папки и главы'));
  const filter=document.createElement('fiesta-select');filter.id='section-filter';filter.setAttribute('aria-label',t('Раздел документов'));
  for(const [value,label]of [['all',t('Документы')],['starred',t('Избранное')],['archived',t('Архив')],['deleted',t('Корзина')]])filter.add(new Option(label,value));
  const head=document.createElement('div');head.className='drawer-heading';
  const close=document.createElement('button');close.id='drawer-close';close.innerHTML=icon('close');close.setAttribute('aria-label',t('Закрыть навигацию'));head.append(filter,$('#new-folder'),close);drawer.prepend(head);
  const create=document.createElement('div');create.className='drawer-create';create.append($('#new-note'));head.after(create);
  const foot=document.createElement('div');foot.className='drawer-footer';foot.append($('#quick-capture'),$('#settings-button'));drawer.append(foot);
  // Keep the old navigation state hooks out of the accessibility and focus trees.
  $('#navigation').hidden=true;drawer.append($('#navigation'));$('.sidebar').remove();
  const edge=document.createElement('div');edge.id='drawer-edge';edge.setAttribute('aria-hidden','true');
  const backdrop=document.createElement('button');backdrop.id='drawer-backdrop';backdrop.setAttribute('aria-label',t('Закрыть навигацию'));backdrop.tabIndex=-1;backdrop.hidden=true;
  $('.app-shell').append(backdrop,edge);
  const zenEdge=document.createElement('div');zenEdge.id='zen-reveal-edge';zenEdge.setAttribute('aria-hidden','true');$('.app-shell').append(zenEdge);
  let peekTimer;
  zenEdge.onpointerenter=()=>{clearTimeout(peekTimer);document.body.classList.add('zen-peek');};
  bar.addEventListener('pointerleave',()=>{peekTimer=setTimeout(()=>{if(!bar.matches(':hover')&&!bar.querySelector('details[open]'))document.body.classList.remove('zen-peek');},200);});
  let opened=false,pinned=false,hoverTimer,leaveTimer,previousFocus,savedCaret;
  function open({focus=false,pin=true}={}){
    if(quick||document.body.classList.contains('vault-locked')||document.querySelector('dialog[open]'))return;
    if(!opened){
      previousFocus=document.activeElement;savedCaret=null;
      if(previousFocus===editor.view.dom||editor.view.dom.contains(previousFocus)){
        let selection=editor.state.selection;const dom=getSelection();
        if(selection instanceof TextSelection&&dom?.anchorNode&&dom.focusNode&&editor.view.dom.contains(dom.anchorNode)&&editor.view.dom.contains(dom.focusNode)){
          try{selection=TextSelection.create(editor.state.doc,editor.view.posAtDOM(dom.anchorNode,dom.anchorOffset),editor.view.posAtDOM(dom.focusNode,dom.focusOffset));}catch{}
        }
        savedCaret={id:getSelected(),bookmark:selection.getBookmark(),scroll:editor.view.dom.closest('.editor-scroll')?.scrollTop};
      }
    }
    exitFocus();clearTimeout(hoverTimer);clearTimeout(leaveTimer);
    document.dispatchEvent(new Event('dismiss-editor-popovers'));if($('#actions-menu'))$('#actions-menu').open=false;$('#text-settings').open=false;
    opened=true;pinned=pin;drawer.inert=false;drawer.setAttribute('aria-hidden','false');backdrop.hidden=false;
    document.body.classList.add('drawer-open');$('#drawer-toggle').setAttribute('aria-expanded','true');
    if(focus)$('#search').focus();
  }
  function hide({restore=false}={}){
    clearTimeout(hoverTimer);clearTimeout(leaveTimer);opened=false;pinned=false;drawer.inert=true;drawer.setAttribute('aria-hidden','true');backdrop.hidden=true;
    document.body.classList.remove('drawer-open');$('#drawer-toggle').setAttribute('aria-expanded','false');
    if(restore){
      if(savedCaret&&savedCaret.id===getSelected()&&editor.isEditable){
        try{editor.view.dispatch(editor.state.tr.setSelection(savedCaret.bookmark.resolve(editor.state.doc)).setMeta('addToHistory',false));}catch{}
        editor.view.focus();const scroll=editor.view.dom.closest('.editor-scroll');if(scroll&&savedCaret.scroll!==undefined)scroll.scrollTop=savedCaret.scroll;
      }else(previousFocus?.isConnected?previousFocus:$('#drawer-toggle')).focus({preventScroll:true});
    }
    savedCaret=null;
  }
  hide();$('#drawer-toggle').onclick=()=>opened?hide({restore:true}):open({focus:true});close.onclick=()=>hide({restore:true});backdrop.onclick=()=>hide({restore:true});
  edge.onpointerenter=event=>{
    const selection=getSelection();
    if(getState()?.preferences?.edgeNavigation===false||event.pointerType!=='mouse'||event.buttons||!selection?.isCollapsed||document.body.classList.contains('zen'))return;
    hoverTimer=setTimeout(()=>open({pin:false}),300);
  };
  edge.onpointerleave=()=>clearTimeout(hoverTimer);
  drawer.onpointerenter=()=>clearTimeout(leaveTimer);drawer.onpointerleave=()=>{if(!pinned)leaveTimer=setTimeout(()=>hide(),350);};drawer.addEventListener('pointerdown',()=>{pinned=true;});
  document.addEventListener('pointermove',event=>{if(opened&&!pinned&&!drawer.contains(event.target)&&!edge.contains(event.target)){clearTimeout(leaveTimer);leaveTimer=setTimeout(()=>hide(),350);}});
  filter.onchange=()=>onFilter(filter.value);
  document.addEventListener('zen-change',event=>{document.body.classList.remove('zen-peek');if(event.detail)hide();});
  document.addEventListener('open-navigation',()=>open());
  document.addEventListener('close-navigation',()=>hide());
  document.addEventListener('security-covering',()=>hide());
  document.addEventListener('keydown',event=>{
    if(quick||document.body.classList.contains('vault-locked')||document.querySelector('dialog[open]'))return;
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&['Backslash','Tab'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)(opened?hide({restore:true}):open({focus:true}));}
    else if(event.key==='Escape'&&opened&&!document.querySelector('.highlight-palette:not([hidden])')){event.preventDefault();event.stopImmediatePropagation();hide({restore:true});}
  },true);

  const actions=document.createElement('details');actions.id='actions-menu';actions.innerHTML=lt`<summary aria-label="Действия" title="Действия">${icon('more')}</summary><div class="actions-panel"></div>`;
  const panel=actions.querySelector('.actions-panel'),controls=$('.writing-controls');
  const labelButton=(selector,label)=>{const button=$(selector);button.append(document.createTextNode(label));panel.append(button);button.addEventListener('click',()=>{actions.open=false;});};
  labelButton('#command-toggle',t('Быстрый переход'));labelButton('#focus-toggle',t('Режим Zen'));labelButton('#outline-toggle',t('Оглавление'));
  const modes=$('#writer-modes');modes.querySelector('summary').append(document.createTextNode(t('Режимы письма')));panel.append(modes);
  for(const [selector,label]of [['#star-note',t('Избранное')],['#archive-note',t('Архив')],['#trash-note',t('Корзина')]])labelButton(selector,label);
  const exportMenu=$('#export-menu');exportMenu.querySelector('summary').append(document.createTextNode(t('Экспорт')));panel.append(exportMenu);
  labelButton('#security-toggle',t('Защита и резервные копии'));
  for(const selector of ['#star-note','#export-menu']){const separator=document.createElement('div');separator.className='menu-separator';separator.setAttribute('role','separator');panel.insertBefore(separator,panel.querySelector(selector));}
  const edgeOption=document.createElement('label');edgeOption.className='edge-option';edgeOption.innerHTML=t('<input id="edge-navigation-enabled" type="checkbox">Открывать у левого края');panel.append(edgeOption);
  edgeOption.querySelector('input').onchange=async event=>{try{onPreferences(await api.savePreferences({edgeNavigation:event.target.checked}));}catch(error){event.target.checked=!event.target.checked;console.error(error);}};
  const lock=document.createElement('button');lock.id='lock-toggle';lock.className='header-tool';lock.innerHTML=icon('lock');lock.title=t('Заблокировать · Ctrl+L');lock.setAttribute('aria-label',t('Заблокировать'));lock.onclick=async()=>{const status=await api.securityStatus();if(status.enabled)await api.lock();else $('#security-toggle').click();};
  controls.append(lock,actions);
  document.addEventListener('pointerdown',event=>{if(!actions.contains(event.target))actions.open=false;});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&actions.open){event.preventDefault();event.stopImmediatePropagation();actions.open=false;actions.querySelector('summary').focus();}},true);
  actions.addEventListener('toggle',()=>{if(actions.open)hide();});
  function refresh(){
    const state=getState();if(!state?.notes)return;
    $('#edge-navigation-enabled').checked=state.preferences?.edgeNavigation!==false;
    const note=state.notes.find(item=>item.id===getSelected()),crumbs=$('#breadcrumbs');crumbs.replaceChildren();
    if(quick){crumbs.textContent=t('Быстрая запись');return;}
    const ancestors=[];for(let id=note?.parentId;id;){const folder=state.folders.find(item=>item.id===id);if(!folder)break;ancestors.unshift(folder);id=folder.parentId;}
    for(const folder of ancestors){const button=document.createElement('button');button.textContent=folder.title;button.title=folder.title;button.onclick=()=>{open();onFolder(folder.id);};crumbs.append(button);const slash=document.createElement('span');slash.textContent='/';crumbs.append(slash);}
    const title=document.createElement('button');title.className='current-crumb';title.textContent=note?(note.title||t('Без названия')):t('Документы');title.title=note?t('Переименовать документ'):t('Открыть навигацию');title.onclick=()=>note?rename({kind:'document',...note}):open({focus:true});crumbs.append(title);
    lock.title=state.security?.enabled?t('Заблокировать · Ctrl+L'):t('Установить мастер-пароль');lock.setAttribute('aria-label',lock.title);
    const archive=$('#archive-note'),trash=$('#trash-note');archive.replaceChildren();archive.innerHTML=icon(note?.archived?'restore':'archive');archive.append(document.createTextNode(note?.archived?t('Вернуть из архива'):t('Архив')));trash.innerHTML=icon(note?.deleted?'restore':'trash');trash.append(document.createTextNode(note?.deleted?t('Восстановить'):t('Корзина')));
  }
  if(quick){$('#drawer-toggle').hidden=true;edge.hidden=true;}
  return {open,close:hide,refresh,setFilter:value=>{filter.value=value;},isOpen:()=>opened};
}

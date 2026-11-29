import {t,lt,locale} from './localization.js';
import { BubbleMenuPlugin } from '@tiptap/extension-bubble-menu';
import { icon } from './icons.js';

export function setupEditorMenus(editor,api,toolbar,{notify,registerCommands}) {
  const root=document.querySelector('.app-shell'),scroll=editor.view.dom.closest('.editor-scroll');
  const more=document.createElement('details');more.className='bubble-more';more.innerHTML=lt`<summary aria-label="Другие форматы" title="Другие форматы">${icon('more')}</summary><div class="bubble-more-panel"></div>`;
  for(const group of [...toolbar.querySelectorAll('.toolbar-group')].slice(1))if(!group.classList.contains('marker-control'))more.lastElementChild.append(group);
  toolbar.append(more);
  const linkButton=document.createElement('button');linkButton.id='insert-link';linkButton.innerHTML=icon('link');linkButton.title=t('Ссылка');linkButton.setAttribute('aria-label',t('Ссылка'));linkButton.onmousedown=e=>e.preventDefault();toolbar.insertBefore(linkButton,toolbar.querySelector('.marker-control'));
  const link=document.createElement('dialog');link.className='feature-dialog';link.id='link-dialog';link.innerHTML=t('<form id="link-form"><header><h2>Ссылка</h2><button type="button" id="cancel-link" aria-label="Закрыть"></button></header><label>Адрес<input id="link-address" placeholder="https://…" autocomplete="off"></label><p id="link-error" role="alert"></p><div class="image-actions"><button class="primary">Применить</button><button type="button" class="secondary" id="remove-link">Убрать ссылку</button></div></form>');link.querySelector('#cancel-link').innerHTML=icon('close');document.body.append(link);
  function openLink(){if(!editor.isEditable||document.body.classList.contains('vault-locked'))return;link.querySelector('#link-address').value=editor.getAttributes('link').href||'';link.querySelector('#link-error').textContent='';link.showModal();link.querySelector('input').focus();}
  linkButton.onclick=openLink;link.querySelector('#cancel-link').onclick=()=>link.close();link.querySelector('#remove-link').onclick=()=>{editor.chain().focus().extendMarkRange('link').unsetLink().run();link.close();};
  link.querySelector('form').onsubmit=event=>{event.preventDefault();const href=link.querySelector('input').value.trim();if(!/^(https?:\/\/|mailto:)/i.test(href)){link.querySelector('#link-error').textContent=t('Укажите https://, http:// или mailto:.');return;}editor.chain().focus().extendMarkRange('link').setLink({href}).run();link.close();};
  let mouseSelection=false,dragging=false,keyboardMenu=false;
  const allowed=()=>editor.isEditable&&!editor.state.selection.empty&&!editor.isActive('image')&&!document.body.classList.contains('vault-locked')&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('drawer-open');
  const hideBubble=()=>{more.open=false;editor.commands.setMeta('selection-menu','hide');};
  editor.on('selectionUpdate',()=>{more.open=false;});
  editor.registerPlugin(BubbleMenuPlugin({pluginKey:'selection-menu',editor,element:toolbar,appendTo:root,updateDelay:120,shouldShow:()=>allowed()&&!dragging&&(mouseSelection||keyboardMenu),options:{strategy:'fixed',placement:'top',offset:9,shift:{padding:15},flip:{padding:15},scrollTarget:scroll,onHide:()=>{more.open=false;},onShow:()=>{more.open=false;}}}));
  editor.view.dom.addEventListener('pointerdown',()=>{dragging=true;mouseSelection=false;keyboardMenu=false;hideBubble();});
  document.addEventListener('pointerup',()=>{if(!dragging)return;dragging=false;mouseSelection=true;if(allowed())editor.commands.setMeta('selection-menu','show');});
  editor.view.dom.addEventListener('keydown',event=>{if(event.shiftKey&&event.key==='F10'&&allowed()){event.preventDefault();event.stopPropagation();keyboardMenu=true;editor.commands.setMeta('selection-menu','show');toolbar.querySelector('button').focus();return;}mouseSelection=false;keyboardMenu=false;hideBubble();});
  document.addEventListener('pointerdown',event=>{if(!toolbar.contains(event.target)&&!editor.view.dom.contains(event.target)&&!event.target.closest('.highlight-palette'))hideBubble();});
  document.addEventListener('security-covering',hideBubble);

  const slash=document.createElement('div');slash.id='slash-menu';slash.className='slash-menu';slash.hidden=true;slash.setAttribute('role','listbox');slash.setAttribute('aria-label',t('Вставить блок'));root.append(slash);
  const entries=[
    {id:'paragraph',title:t('Обычный текст'),keywords:t('text paragraph абзац'),icon:'note',run:chain=>chain.setParagraph()},
    ...[1,2,3].map(n=>({id:'heading'+n,title:t('Заголовок ')+n,keywords:`h${n} ${'#'.repeat(n)}`,icon:'heading'+n,run:chain=>chain.setHeading({level:n})})),
    {id:'bullet',title:t('Маркированный список'),keywords:'list bullet -',icon:'bullet',run:chain=>chain.toggleBulletList()},
    {id:'ordered',title:t('Нумерованный список'),keywords:'list numbered 1.',icon:'ordered',run:chain=>chain.toggleOrderedList()},
    {id:'task',title:t('Список задач'),keywords:'todo task checklist',icon:'task',run:chain=>chain.toggleTaskList()},
    {id:'quote',title:t('Цитата'),keywords:'quote >',icon:'quote',run:chain=>chain.toggleBlockquote()},
    {id:'rule',title:t('Разделитель'),keywords:'separator hr ---',icon:'minimize',run:chain=>chain.setHorizontalRule()},
    {id:'code',title:t('Блок кода'),keywords:'code ```',icon:'code',run:chain=>chain.toggleCodeBlock()},
    {id:'image',title:t('Изображение'),keywords:t('photo image фото картинка'),icon:'image'},
  ];
  let current=null,dismissed=null,results=[],active=0;
  function trigger(){
    const {selection}=editor.state;
    if(!selection.empty||!editor.isEditable||!editor.isFocused||editor.view.composing||editor.isActive('codeBlock')||editor.isActive('code')||document.querySelector('dialog[open]')||document.body.classList.contains('vault-locked'))return null;
    const before=selection.$from.parent.textBetween(0,selection.$from.parentOffset,undefined,'\ufffc'),match=/(?:^|\s)\/([^\s/]{0,40})$/.exec(before);
    return match?{from:selection.from-match[1].length-1,to:selection.from,query:match[1]}:null;
  }
  function closeSlash(){slash.hidden=true;editor.view.dom.removeAttribute('aria-activedescendant');editor.view.dom.removeAttribute('aria-controls');}
  function selectActive(){for(const [i,button]of [...slash.querySelectorAll('button')].entries()){button.classList.toggle('active',i===active);button.setAttribute('aria-selected',String(i===active));}const button=slash.querySelectorAll('button')[active];if(button){editor.view.dom.setAttribute('aria-activedescendant',button.id);button.scrollIntoView({block:'nearest'});}}
  function updateSlash(){
    const next=trigger();if(!next){current=null;dismissed=null;closeSlash();return;}if(dismissed===next.from){closeSlash();return;}
    const unchanged=current?.from===next.from&&current?.query===next.query;current=next;
    const query=next.query.toLocaleLowerCase(locale());results=entries.filter(item=>(item.title+' '+item.keywords).toLocaleLowerCase(locale()).includes(query));
    if(!results.length){closeSlash();return;}if(!unchanged)active=0;
    slash.replaceChildren();const heading=document.createElement('div');heading.className='slash-heading';heading.textContent=t('ВСТАВИТЬ · ↑ ↓ ENTER');slash.append(heading);
    for(const [index,item]of results.entries()){const button=document.createElement('button');button.id='slash-option-'+item.id;button.setAttribute('role','option');button.innerHTML=icon(item.icon);button.append(document.createTextNode(item.title));button.onmousedown=event=>event.preventDefault();button.onclick=()=>execute(index);slash.append(button);}
    slash.hidden=false;const rect=editor.view.coordsAtPos(next.to);slash.style.left=Math.max(16,Math.min(rect.left,innerWidth-285))+'px';slash.style.top=(rect.bottom+8+slash.offsetHeight<innerHeight-20?rect.bottom+8:Math.max(45,rect.top-slash.offsetHeight-8))+'px';editor.view.dom.setAttribute('aria-controls','slash-menu');selectActive();
  }
  async function insertImage(range){const images=await api.pickImages();if(!images.length||document.body.classList.contains('vault-locked'))return;const chain=editor.chain().focus();if(range)chain.deleteRange(range);chain.insertContent(images.map(attrs=>({type:'image',attrs}))).run();}
  async function execute(index){const item=results[index],range=current&&{from:current.from,to:current.to};if(!item||!range)return;dismissed=range.from;closeSlash();hideBubble();try{if(item.id==='image')await insertImage(range);else item.run(editor.chain().focus().deleteRange(range)).run();}catch(error){notify(error.message);}}
  editor.on('update',updateSlash);editor.on('selectionUpdate',updateSlash);
  editor.view.dom.addEventListener('keydown',event=>{if(slash.hidden||event.isComposing)return;if(['ArrowDown','ArrowUp','Enter','Escape'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();if(event.key==='Escape'){dismissed=current.from;closeSlash();}else if(event.key==='Enter')execute(active);else{active=(active+(event.key==='ArrowDown'?1:-1)+results.length)%results.length;selectActive();}}},true);
  scroll.addEventListener('scroll',()=>{if(!slash.hidden)updateSlash();},{passive:true});
  document.addEventListener('pointerdown',event=>{if(!slash.contains(event.target)&&!editor.view.dom.contains(event.target)){if(current)dismissed=current.from;closeSlash();}});
  document.addEventListener('security-covering',closeSlash);
  registerCommands(entries.map(item=>({label:item.title,run:()=>item.id==='image'?insertImage():item.run(editor.chain().focus()).run(),when:()=>editor.isEditable})));
  registerCommands([{label:t('Ссылка'),run:openLink,when:()=>editor.isEditable},{label:t('Жирный'),run:()=>editor.chain().focus().toggleBold().run(),when:()=>editor.isEditable},{label:t('Курсив'),run:()=>editor.chain().focus().toggleItalic().run(),when:()=>editor.isEditable},{label:t('Подчёркнутый'),run:()=>editor.chain().focus().toggleUnderline().run(),when:()=>editor.isEditable}]);
  return {hide:()=>{hideBubble();closeSlash();},insertImage:()=>insertImage()};
}

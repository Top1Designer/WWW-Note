import {t,lt,locale} from './localization.js';
import {version} from '../package.json';

const shortcuts=[
  [t('Папки и главы'),[['Ctrl','Tab']]],
  [t('Быстрый вызов из любого окна'),[['Ctrl','Shift','Space']]],
  [t('Сохранить быструю запись'),[['Ctrl','Enter']]],
  [t('Поиск в документе'),[['Ctrl','F']]],
  [t('Поиск по проектам'),[['Ctrl','Shift','F']]],
  [t('Режим Zen'),[['Ctrl','Shift','\\']]],
  [t('Жирный / курсив / подчёркивание'),[['Ctrl','B'],['Ctrl','I'],['Ctrl','U']]],
  [t('Вставить изображение'),[['Ctrl','V']]],
  [t('Вставить без форматирования'),[['Ctrl','Shift','V']]],
];

export function setupAbout(api,{getState,notify}){
  document.querySelector('#about-version').textContent='v'+version;
  const list=document.querySelector('#about-shortcuts');
  for(const [label,combinations]of shortcuts){
    const row=document.createElement('div');row.className='shortcut-row';const title=document.createElement('span');title.textContent=label;
    const keys=document.createElement('span');keys.className='shortcut-combinations';
    combinations.forEach((combination,i)=>{if(i){const separator=document.createElement('span');separator.className='shortcut-or';separator.textContent='/';keys.append(separator);}const group=document.createElement('span');group.className='shortcut-chord';combination.forEach((key,index)=>{if(index){const plus=document.createElement('span');plus.className='shortcut-plus';plus.textContent='+';plus.setAttribute('aria-hidden','true');group.append(plus);}const kbd=document.createElement('kbd');kbd.textContent=key;group.append(kbd);});keys.append(group);});
    row.append(title,keys);list.append(row);
  }
  const dialog=document.querySelector('#settings');
  document.querySelector('#settings-button').onclick=()=>{
    const active=!!getState()?.hotkeyAvailable,status=document.querySelector('#hotkey-state');status.dataset.active=String(active);status.querySelector('.hotkey-copy').textContent=active?t('Глобальное сочетание активно'):t('Глобальное сочетание занято');status.title=active?'Ctrl + Shift + Space':t('Ctrl + Shift + Space занято другим приложением. Быстрый вызов доступен через трей.');dialog.showModal();
  };
  document.querySelector('#settings-close').onclick=()=>dialog.close();
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  for(const [id,action]of [['open-folder','folder'],['quit-app','quit']])document.querySelector('#'+id).onclick=()=>api.action(action).catch(error=>notify(error.message));
}

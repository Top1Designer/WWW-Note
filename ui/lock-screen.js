import {t,lt,locale} from './localization.js';
import {PinField} from './pin-field.js';
import {icon} from './icons.js';

export function setupLockScreen(api,{getState,notify}){
  const root=document.createElement('section');root.id='vault-lock';root.hidden=true;
  root.innerHTML=lt`<div class="lock-wallpaper" hidden aria-hidden="true"><img alt="" draggable="false"><div class="lock-wallpaper-shade"></div></div><header class="lock-titlebar"><div class="window-actions"><button data-window="minimize" aria-label="Свернуть" title="Свернуть">${icon('minimize',14)}</button><button id="lock-maximize" data-window="maximize" aria-label="Развернуть" title="Развернуть">${icon('maximize',14)}</button><button data-window="hide" class="window-close" aria-label="Закрыть" title="Свернуть в трей">${icon('close',14)}</button></div></header><div class="lock-content" aria-labelledby="locked-heading"><div class="lock-brandline">${icon('lockSimple',22)}<span>WWW Note</span></div><h1 id="locked-heading">Личное пространство</h1><p id="lock-description">Введите PIN-код</p><div id="lock-pin-slot"></div><form id="legacy-unlock-form" hidden><p class="pin-help">Эта база защищена мастер-паролем старого формата. Войдите им, затем задайте цифровой PIN в настройках защиты.</p><input id="unlock-password" type="password" aria-label="Текущий мастер-пароль" placeholder="Текущий мастер-пароль" autocomplete="current-password" required><button class="primary">Открыть базу</button></form><p id="unlock-error" role="status" aria-live="polite"></p></div><button id="locked-quit" class="text-button">${icon('logOut',14)}<span>Выйти</span></button>`;
  const language=document.createElement('fiesta-select');language.id='lock-language';language.className='lock-language';language.setAttribute('aria-label',t('Язык приложения'));language.innerHTML=lt`<option value="auto">Как в системе</option><option value="ru">Русский</option><option value="en">English</option>`;language.value=api.bootAppearance.language||'auto';root.append(language);language.onchange=async()=>{language.disabled=true;try{await api.changeLanguage(language.value);}catch(error){language.disabled=false;$('#unlock-error').textContent=error.message;}};
  document.body.append(root);const $=selector=>root.querySelector(selector),legacy=$('#legacy-unlock-form');let transition=false,checking=false,generation=0,pinMode=false;
  $('.lock-wallpaper img').onerror=()=>{$('.lock-wallpaper').hidden=true;$('.lock-wallpaper img').removeAttribute('src');};
  const pin=new PinField({id:'lock-pin',inputId:'unlock-pin',label:t('PIN-код для разблокировки'),onComplete:value=>attempt(value)});pin.element.classList.add('pin-orbs');$('#lock-pin-slot').append(pin.element);
  function applyBackground(){const source=getState()?.preferences?.backgroundImage||api.bootLockBackground,layer=$('.lock-wallpaper'),img=layer.querySelector('img');layer.hidden=!source;if(source){if(img.getAttribute('src')!==source)img.src=source;}else img.removeAttribute('src');}
  const message=error=>error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  async function attempt(value){
    if(checking||transition||root.hidden)return;checking=true;pin.setBusy(true);$('#unlock-error').textContent=t('Открываем базу…');const button=legacy.querySelector('button');button.disabled=true;
    try{await api.unlock(value);}catch(error){if(root.hidden)return;$('#unlock-error').textContent=message(error);if(pinMode)await pin.error();else $('#unlock-password').focus();}
    finally{checking=false;button.disabled=false;$('#unlock-password').value='';}
  }
  function showLock(message='',busy=false){
    generation++;document.dispatchEvent(new Event('security-covering'));for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();document.body.classList.add('vault-locked');document.querySelector('.app-shell').inert=true;root.hidden=false;transition=busy;checking=false;pin.clear();pin.setBusy(busy);$('#locked-quit').disabled=busy;$('#unlock-error').textContent=message;
    const status=getState()?.security;pinMode=!!status?.pinLength;pin.element.hidden=busy||!pinMode;legacy.hidden=busy||pinMode;
    applyBackground();$('#lock-description').textContent=busy?t('Сохраняем изменения…'):pinMode?t('Введите PIN-код'):t('Введите мастер-пароль');
    if(pinMode){pin.setLength(status.pinLength);if(!busy)pin.focus();}else if(!busy)$('#unlock-password').focus();
    const current=generation;api.securityStatus().then(value=>{if(current!==generation||root.hidden||busy||checking)return;const changed=pinMode!==!!value.pinLength;pinMode=!!value.pinLength;pin.element.hidden=!pinMode;legacy.hidden=pinMode;if(pinMode){if(changed||pin.length!==value.pinLength)pin.setLength(value.pinLength);pin.setBusy(false);pin.focus();}}).catch(error=>{$('#unlock-error').textContent=error.message;});
  }
  legacy.onsubmit=event=>{event.preventDefault();attempt($('#unlock-password').value);};$('#locked-quit').onclick=()=>api.action('quit');
  api.onWindowState(maximized=>{const button=$('#lock-maximize');button.title=button.ariaLabel=maximized?t('Восстановить размер'):t('Развернуть');button.innerHTML=icon(maximized?'restoreWindow':'maximize',14);});
  document.addEventListener('keydown',event=>{if(root.hidden||!pinMode||transition||checking||event.target===pin.input||event.ctrlKey||event.metaKey||event.altKey)return;if(/^\d$/.test(event.key)){event.preventDefault();pin.focus();pin.value+=event.key;}else if(event.key==='Backspace'){event.preventDefault();pin.focus();pin.value=pin.value.slice(0,-1);}},true);
  api.onSecurityCover(()=>showLock(t('Сохраняем изменения…'),true));
  api.onSecurityUncover(message=>{generation++;root.hidden=true;$('.lock-wallpaper img').removeAttribute('src');transition=false;checking=false;pin.clear();pin.setBusy(false);document.body.classList.remove('vault-locked');document.querySelector('.app-shell').inert=false;notify(message);});
  return {showLock};
}

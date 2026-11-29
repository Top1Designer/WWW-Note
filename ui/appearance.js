import {t,lt,locale} from './localization.js';
import {icon} from './icons.js';
import {createColorPicker} from './color-picker.js';

export function setupAppearance(api,{getState,onPreferences,registerCommands,notify}){
  const root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
  let preferences={theme:'dark',ambientAnimation:true,quickSwitcher:true,backgroundImage:null,backgroundName:'',backgroundBlur:12,backgroundDim:45,sidebarTransparency:0,sidebarBlur:14,backgroundColor:null,sidebarColor:null,...api.bootAppearance},queue=Promise.resolve(),saveVersion=0,pickerGeneration=0,sliderPatch={};
  const wallpapers=[...document.querySelectorAll('.document-panel,.quick-workspace')].map(panel=>{
    const layer=document.createElement('div');layer.className='app-wallpaper';layer.hidden=true;layer.setAttribute('aria-hidden','true');layer.innerHTML='<img alt="" draggable="false"><div class="wallpaper-shade"></div>';panel.prepend(layer);return layer;
  });
  const dialog=document.createElement('dialog');dialog.id='appearance-dialog';dialog.className='feature-dialog';dialog.setAttribute('aria-labelledby','appearance-heading');
  dialog.innerHTML=lt`<header><h2 id="appearance-heading">Внешний вид</h2><button class="dialog-dismiss" aria-label="Закрыть">${icon('close')}</button></header><label>Тема<fiesta-select id="theme-select" aria-label="Тема приложения"><option value="dark">Тёмная</option><option value="light">Светлая</option><option value="auto">Как в системе</option></fiesta-select></label><label class="check-label"><input type="checkbox" id="ambient-enabled">Фоновая анимация</label><p>Плавное движение света под текстом. Системная настройка уменьшения движения учитывается автоматически.</p><hr><h3>Быстрый вызов</h3><label class="check-label"><input type="checkbox" id="quick-switcher-enabled">Показывать быстрый выбор при вызове по горячей клавише</label><p>Ctrl + Shift + Space · Enter или Esc - продолжить, / - поиск. Можно сразу начать писать.</p><p id="appearance-status" role="status" aria-live="polite"></p>`;
  document.body.append(dialog);const $=selector=>dialog.querySelector(selector);$('.dialog-dismiss').onclick=()=>dialog.close();
  const languageLabel=document.createElement('label');languageLabel.innerHTML=lt`Язык приложения<fiesta-select id="language-select" aria-label="Язык приложения"><option value="auto">Как в системе</option><option value="ru">Русский</option><option value="en">English</option></fiesta-select>`;dialog.querySelector('header').after(languageLabel);
  $('#language-select').onchange=async event=>{const control=event.target;control.disabled=true;try{await commitSliders();await queue;await api.changeLanguage(control.value);}catch(error){control.disabled=false;notify(errorMessage(error));}};
  const background=document.createElement('section');background.className='background-settings';background.innerHTML=t('<hr><h3>Фоновое изображение</h3><div class="background-actions"><button id="background-pick" class="secondary">Выбрать изображение</button><button id="background-remove" class="text-button">Убрать фон</button></div><p id="background-name">Изображение не выбрано</p><div id="background-adjustments"><label for="background-blur"><span>Размытие <output id="background-blur-value" for="background-blur"></output></span><input id="background-blur" type="range" min="0" max="40" step="1"></label><label for="background-dim"><span>Затемнение <output id="background-dim-value" for="background-dim"></output></span><input id="background-dim" type="range" min="0" max="90" step="1"></label></div>');$('#ambient-enabled').closest('label').before(background);
  const surface=document.createElement('section');surface.className='surface-settings';surface.innerHTML=t('<p id="background-color-hint" hidden>При выбранном изображении цвет служит его подложкой.</p>');background.before(surface);
  const sidebar=document.createElement('section');sidebar.className='sidebar-settings';sidebar.innerHTML=t('<hr><h3>Левая панель</h3><div class="sidebar-adjustments"><label for="sidebar-transparency"><span>Прозрачность <output id="sidebar-transparency-value" for="sidebar-transparency"></output></span><input id="sidebar-transparency" type="range" min="0" max="100" step="1"></label><label for="sidebar-blur"><span>Размытие под панелью <output id="sidebar-blur-value" for="sidebar-blur"></output></span><input id="sidebar-blur" type="range" min="0" max="40" step="1"></label></div>');background.after(sidebar);
  const colorPickers=new Map();
  for(const [key,id,label,host]of [['backgroundColor','background-color',t('Цвет фона'),surface],['sidebarColor','sidebar-color',t('Цвет панели'),sidebar]]){
    const picker=createColorPicker({id,label,onPreview:color=>{sliderPatch[key]=color;preferences[key]=color;applySurfaces();},onApply:color=>{delete sliderPatch[key];save({[key]:color});},onReset:()=>{delete sliderPatch[key];save({[key]:null});}});colorPickers.set(key,picker);host.append(picker.element);
  }
  for(const input of dialog.querySelectorAll('input[type=range]'))input.classList.add('app-range');
  function applySurfaces(){
    function set(name,value){value?root.style.setProperty(name,value):root.style.removeProperty(name);}
    function rgb(color){return color.slice(1).match(/../g).map(v=>parseInt(v,16)/255);}
    function ink(color){const linear=(Array.isArray(color)?color:rgb(color)).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4),light=linear[0]*.2126+linear[1]*.7152+linear[2]*.0722>.18;return light?['#1F2024','#555650']:['#E2E5E9','#A9B0BA'];}
    for(const [key,prefix]of [['backgroundColor','editor'],['sidebarColor','sidebar']]){const color=preferences[key];set('--custom-'+prefix+'-bg',color);const contrast=color&&(prefix==='sidebar'||!preferences.backgroundImage)?ink(color):null;set('--'+prefix+'-ink',contrast?.[0]);set('--'+prefix+'-muted',contrast?.[1]);colorPickers.get(key).setValue(color,root.dataset.theme==='light'?'#F7F6F2':'#151618');}
    root.style.setProperty('--sidebar-opacity',(100-preferences.sidebarTransparency)+'%');root.style.setProperty('--sidebar-blur',preferences.sidebarBlur+'px');
    const base=getComputedStyle(root),panel=rgb(preferences.sidebarColor||base.getPropertyValue('--panel').trim()),under=rgb(preferences.backgroundColor||base.getPropertyValue('--bg').trim()),alpha=1-preferences.sidebarTransparency/100,sidebarInk=ink(panel.map((v,i)=>v*alpha+under[i]*(1-alpha)));set('--sidebar-ink',sidebarInk[0]);set('--sidebar-muted',sidebarInk[1]);
    for(const [id,key,unit]of [['sidebar-transparency','sidebarTransparency','%'],['sidebar-blur','sidebarBlur',' px']]){$('#'+id).value=preferences[key];$('#'+id+'-value').textContent=preferences[key]+unit;$('#'+id).style.setProperty('--range-progress',Number($('#'+id).value)/Number($('#'+id).max)*100+'%');}
    $('#background-color-hint').hidden=!preferences.backgroundImage;
  }
  const errorMessage=error=>error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  function applyBackground(){
    const image=preferences.backgroundImage&&!document.body.classList.contains('vault-locked')?preferences.backgroundImage:null;
    root.dataset.wallpaper=image?'on':'off';root.style.setProperty('--wallpaper-blur',preferences.backgroundBlur+'px');root.style.setProperty('--wallpaper-dim',String(preferences.backgroundDim/100));
    for(const layer of wallpapers){layer.hidden=!image;const img=layer.querySelector('img');if(image){if(img.getAttribute('src')!==image)img.src=image;}else img.removeAttribute('src');}
    $('#background-name').textContent=image?(preferences.backgroundName||t('Фоновое изображение')):t('Изображение не выбрано');$('#background-pick').textContent=image?t('Заменить изображение'):t('Выбрать изображение');$('#background-remove').disabled=!image;$('#background-adjustments').hidden=!image;
    $('#ambient-enabled').disabled=!!image;$('#ambient-enabled').closest('label').nextElementSibling.textContent=image?t('При выбранном изображении фоновая анимация приостановлена.'):t('Плавное движение света под текстом. Системная настройка уменьшения движения учитывается автоматически.');
    $('#background-blur').value=preferences.backgroundBlur;$('#background-dim').value=preferences.backgroundDim;$('#background-blur-value').textContent=preferences.backgroundBlur+' px';$('#background-dim-value').textContent=preferences.backgroundDim+'%';
    for(const id of ['#background-blur','#background-dim'])$(id).style.setProperty('--range-progress',String(Number($(id).value)/Number($(id).max)*100)+'%');
  }
  function apply(value={}){
    preferences={...preferences,...value};const theme=preferences.theme==='auto'?(system.matches?'dark':'light'):preferences.theme;
    $('#language-select').value=preferences.language||'auto';
    root.dataset.theme=theme;root.dataset.themeMode=preferences.theme;root.style.colorScheme=theme;root.dataset.ambient=preferences.ambientAnimation===false?'off':'on';
    $('#theme-select').value=preferences.theme;$('#ambient-enabled').checked=preferences.ambientAnimation!==false;$('#quick-switcher-enabled').checked=preferences.quickSwitcher!==false;
    applyBackground();
    applySurfaces();
    document.dispatchEvent(new CustomEvent('theme-change',{detail:theme}));
  }
  function save(patch){
    const before={...preferences},version=++saveVersion;apply(patch);$('#appearance-status').textContent=t('Сохраняем…');
    queue=queue.catch(()=>{}).then(()=>api.savePreferences(patch)).then(value=>{onPreferences(value);if(version===saveVersion){apply({...value,...sliderPatch});$('#appearance-status').textContent='';}}).catch(error=>{if(version===saveVersion){apply(before);$('#appearance-status').textContent=errorMessage(error);}notify(errorMessage(error));});return queue;
  }
  function commitSliders(){if(!Object.keys(sliderPatch).length)return queue;const patch=sliderPatch;sliderPatch={};return save(patch);}
  for(const [id,key]of [['#background-blur','backgroundBlur'],['#background-dim','backgroundDim'],['#sidebar-transparency','sidebarTransparency'],['#sidebar-blur','sidebarBlur']]){
    $(id).oninput=event=>{const value=Number(event.target.value);sliderPatch[key]=value;preferences[key]=value;applyBackground();applySurfaces();};$(id).onchange=commitSliders;
  }
  dialog.addEventListener('close',commitSliders);
  $('#background-pick').onclick=async()=>{
    const generation=++pickerGeneration;$('#background-pick').disabled=true;$('#appearance-status').textContent='';
    try{const picked=await api.pickBackground();if(picked&&generation===pickerGeneration&&!document.body.classList.contains('vault-locked'))await save({backgroundImage:picked.src,backgroundName:picked.name});}
    catch(error){if(generation===pickerGeneration){$('#appearance-status').textContent=errorMessage(error);notify(errorMessage(error));}}
    finally{$('#background-pick').disabled=false;}
  };
  $('#background-remove').onclick=()=>save({backgroundImage:null,backgroundName:''});
  document.addEventListener('security-covering',()=>{pickerGeneration++;root.dataset.wallpaper='off';for(const layer of wallpapers){layer.hidden=true;layer.querySelector('img').removeAttribute('src');}});
  api.onSecurityUncover(()=>applyBackground());
  function open(){if(document.body.classList.contains('vault-locked'))return;document.querySelector('#actions-menu').open=false;apply(getState()?.preferences);$('#appearance-status').textContent='';if(!dialog.open)dialog.showModal();}
  $('#theme-select').onchange=event=>save({theme:event.target.value});$('#ambient-enabled').onchange=event=>save({ambientAnimation:event.target.checked});$('#quick-switcher-enabled').onchange=event=>save({quickSwitcher:event.target.checked});
  const button=document.createElement('button');button.id='appearance-toggle';button.innerHTML=icon('appearance')+t(' Внешний вид');button.onclick=open;document.querySelector('#security-toggle').before(button);
  registerCommands([
    {label:t('Внешний вид'),run:open},
    ...[['dark',t('Тёмная')],['light',t('Светлая')],['auto',t('Как в системе')]].map(([theme,label])=>({label:t('Тема: ')+label,run:()=>save({theme})})),
    {label:t('Фоновая анимация: переключить'),run:()=>save({ambientAnimation:preferences.ambientAnimation===false})},
    {label:t('Быстрый выбор: переключить'),run:()=>save({quickSwitcher:preferences.quickSwitcher===false})},
  ]);
  system.addEventListener('change',()=>{if(preferences.theme==='auto')apply();});
  const pause=()=>{root.dataset.motionPaused=String(document.hidden);};document.addEventListener('visibilitychange',pause);pause();apply();
  return {apply,open,flush:async()=>{await commitSliders();await queue;}};
}

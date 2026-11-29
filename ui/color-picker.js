import {t,lt,locale} from './localization.js';
const validHex=value=>/^#[\da-f]{6}$/i.test(value);
const clamp=value=>Math.max(0,Math.min(1,value));
function toHsv(hex){const [r,g,b]=hex.slice(1).match(/../g).map(value=>parseInt(value,16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;let h=0;if(delta)h=(max===r?(g-b)/delta+(g<b?6:0):max===g?(b-r)/delta+2:(r-g)/delta+4)*60;return {h,s:max?delta/max:0,v:max};}
function toHex({h,s,v}){const c=v*s,x=c*(1-Math.abs(h/60%2-1)),m=v-c,parts=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];return '#'+parts.map(value=>Math.round((value+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase();}

export function createColorPicker({id,label,swatches=['#151618','#273139','#34433B','#51444C','#4D7C9A','#C7AC70','#EFECE6','#F7F6F2'],onPreview=()=>{},onApply,onReset}){
  const element=document.createElement('details');element.id=id;element.className='custom-color-picker';
  element.innerHTML=lt`<summary><span class="picker-caption"></span><span class="picker-chip"></span><span class="picker-value"></span></summary><div class="color-picker-panel"><div class="color-spectrum"><canvas width="256" height="112" aria-hidden="true"></canvas><span class="color-cursor"></span></div><label class="hue-label" for="${id}-hue">Оттенок</label><input id="${id}-hue" class="app-range hue-slider" type="range" min="0" max="359" step="1" aria-label="${label}: оттенок"><div class="color-presets"></div><div class="color-hex-row"><label for="${id}-hex">HEX</label><input id="${id}-hex" class="color-hex" type="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${label}: HEX"><button class="secondary color-apply">Применить</button></div><button class="text-button color-reset" ${onReset?'':'hidden'}>Цвет темы</button></div>`;
  const $=selector=>element.querySelector(selector),canvas=$('canvas'),ctx=canvas.getContext('2d');$('.picker-caption').textContent=label;
  let hsv=toHsv('#4D7C9A'),color='#4D7C9A',isDefault=true,initialized=false;
  function render(){
    ctx.fillStyle=`hsl(${hsv.h},100%,50%)`;ctx.fillRect(0,0,256,112);const white=ctx.createLinearGradient(0,0,256,0);white.addColorStop(0,'#FFFFFF');white.addColorStop(1,'#FFFFFF00');ctx.fillStyle=white;ctx.fillRect(0,0,256,112);const black=ctx.createLinearGradient(0,0,0,112);black.addColorStop(0,'#00000000');black.addColorStop(1,'#000000');ctx.fillStyle=black;ctx.fillRect(0,0,256,112);
    $('.color-cursor').style.left=hsv.s*100+'%';$('.color-cursor').style.top=(1-hsv.v)*100+'%';$('#'+id+'-hue').value=Math.round(hsv.h);$('.color-hex').value=color;$('.color-hex').removeAttribute('aria-invalid');$('.color-apply').disabled=false;$('.picker-chip').style.background=color;$('.picker-value').textContent=isDefault?t('Цвет темы'):color;
  }
  function update(){isDefault=false;color=toHex(hsv);render();onPreview(color);}
  const spectrum=event=>{const rect=canvas.getBoundingClientRect();hsv.s=clamp((event.clientX-rect.left)/rect.width);hsv.v=1-clamp((event.clientY-rect.top)/rect.height);update();};
  canvas.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();canvas.setPointerCapture(event.pointerId);spectrum(event);};canvas.onpointermove=event=>{if(canvas.hasPointerCapture(event.pointerId))spectrum(event);};canvas.onpointerup=event=>{if(canvas.hasPointerCapture(event.pointerId)){spectrum(event);canvas.releasePointerCapture(event.pointerId);}};
  $('#'+id+'-hue').oninput=event=>{hsv.h=Number(event.target.value);update();};
  $('.color-hex').oninput=event=>{let value=event.target.value.trim();if(!value.startsWith('#'))value='#'+value;const valid=validHex(value);event.target.setAttribute('aria-invalid',String(!valid));$('.color-apply').disabled=!valid;if(valid){color=value.toUpperCase();hsv=toHsv(color);isDefault=false;render();onPreview(color);}};
  const apply=()=>{if($('.color-hex').getAttribute('aria-invalid')==='true')return;onApply(color);element.open=false;};$('.color-apply').onclick=apply;$('.color-hex').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();apply();}};
  for(const value of swatches){const button=document.createElement('button');button.type='button';button.style.background=value;button.setAttribute('aria-label',label+': '+value);button.title=value;button.dataset.color=value;button.onclick=()=>{color=value;hsv=toHsv(color);isDefault=false;render();onPreview(color);apply();};$('.color-presets').append(button);}
  $('.color-reset').onclick=()=>{onReset?.();element.open=false;};
  function setValue(value,fallback='#4D7C9A'){const next=validHex(value||'')?value.toUpperCase():fallback,defaultColor=!!onReset&&!value;if(initialized&&next===color&&isDefault===defaultColor)return;initialized=true;isDefault=defaultColor;color=next;hsv=toHsv(color);render();}
  setValue(null);return {element,setValue,close:()=>{element.open=false;}};
}

import {t,lt,locale} from './localization.js';
import Image from '@tiptap/extension-image';
import { icon } from './icons.js';

// Originals live inside the document, so editing never creates loose plaintext files.
export const EditableImage = Image.extend({
  addAttributes(){return {...this.parent?.(),originalSrc:{default:null,renderHTML:()=>({})}};},
});

export function setupMediaEditor(editor,toolbar,notify){
  const context=document.createElement('div');context.className='media-context';context.hidden=true;context.setAttribute('aria-label',t('Действия с изображением'));document.querySelector('.app-shell').append(context);
  const button=document.createElement('button');button.id='edit-image';button.innerHTML=icon('image')+t(' Кадрировать');button.title=t('Кадрирование изображения');context.append(button);
  const resize=document.createElement('button');resize.id='resize-image';resize.textContent=t('Размер');context.append(resize);
  const modal=document.createElement('dialog');modal.id='image-editor';modal.className='feature-dialog';modal.innerHTML=lt`<header><h2>Изображение</h2><button id="close-image-editor" aria-label="Закрыть">${icon('close')}</button></header><p>Выделите область на изображении или задайте координаты в пикселях.</p><canvas id="crop-canvas" aria-label="Область кадрирования"></canvas><div class="image-coordinates"><label>X<input id="crop-x" type="number" min="0"></label><label>Y<input id="crop-y" type="number" min="0"></label><label>Ширина<input id="crop-width" type="number" min="1"></label><label>Высота<input id="crop-height" type="number" min="1"></label></div><label>Пропорции<fiesta-select id="crop-ratio"><option value="0">Свободные</option><option value="1">1:1</option><option value="1.7777777778">16:9</option><option value="1.3333333333">4:3</option></fiesta-select></label><div class="image-coordinates"><label>Размер результата, px<input id="output-width" type="number" min="1" max="8192"></label><label>Высота, px<input id="output-height" type="number" min="1" max="8192"></label></div><p id="image-info"></p><div class="image-actions"><button id="reset-crop" class="secondary">Сбросить кадр</button><button id="restore-image" class="secondary">Оригинал</button><button id="apply-crop" class="primary">Применить</button></div><p id="image-error" role="alert"></p>`;document.body.append(modal);
  const $=selector=>modal.querySelector(selector),canvas=$('#crop-canvas'),ctx=canvas.getContext('2d');
  let source,attrs,position,box,drag,output={width:1,height:1},processing=Promise.resolve();
  const load=src=>new Promise((resolve,reject)=>{const image=new window.Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error(t('Не удалось прочитать изображение.')));image.src=src;});
  function outputInputs(){ $('#output-width').value=output.width;$('#output-height').value=output.height;}
  function draw(){ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);const sx=canvas.width/source.width,sy=canvas.height/source.height;ctx.fillStyle='#080A0D99';ctx.beginPath();ctx.rect(0,0,canvas.width,canvas.height);ctx.rect(box.x*sx,box.y*sy,box.w*sx,box.h*sy);ctx.fill('evenodd');ctx.strokeStyle='#9CB8C9';ctx.lineWidth=1.5;ctx.strokeRect(box.x*sx,box.y*sy,box.w*sx,box.h*sy);for(const [id,value]of Object.entries({x:box.x,y:box.y,width:box.w,height:box.h}))$('#crop-'+id).value=value;}
  function reset(){box={x:0,y:0,w:source.width,h:source.height};output={width:source.width,height:source.height};outputInputs();draw();}
  async function open(){if(!editor.isActive('image')||!editor.isEditable)return;attrs={...editor.getAttributes('image')};position=editor.state.selection.from;try{source=await load(attrs.src);const scale=Math.min(900/source.width,500/source.height,1);canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));$('#image-info').textContent=lt`Исходное изображение: ${source.width} × ${source.height} px. Результат - PNG, до 20 Мп.`;$('#crop-ratio').value='0';$('#image-error').textContent='';reset();if(!document.body.classList.contains('vault-locked'))modal.showModal();}catch(error){notify(error.message);}}
  function point(event){const r=canvas.getBoundingClientRect();return {x:Math.round(Math.max(0,Math.min(source.width,(event.clientX-r.left)/r.width*source.width))),y:Math.round(Math.max(0,Math.min(source.height,(event.clientY-r.top)/r.height*source.height)))};}
  canvas.onpointerdown=e=>{drag=point(e);canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!drag)return;const p=point(e),ratio=Number($('#crop-ratio').value);let w=Math.max(1,Math.abs(p.x-drag.x)),h=Math.max(1,Math.abs(p.y-drag.y));if(ratio){w=Math.min(w,h*ratio);h=w/ratio;}box={x:Math.round(p.x<drag.x?drag.x-w:drag.x),y:Math.round(p.y<drag.y?drag.y-h:drag.y),w:Math.round(w),h:Math.round(h)};box.w=Math.max(1,Math.min(box.w,source.width-box.x));box.h=Math.max(1,Math.min(box.h,source.height-box.y));output={width:box.w,height:box.h};outputInputs();draw();};
  canvas.onpointerup=()=>{drag=null;};canvas.onpointercancel=()=>{drag=null;};
  for(const field of ['x','y','width','height'])$('#crop-'+field).onchange=()=>{box={x:Math.max(0,Math.min(source.width-1,Math.round(Number($('#crop-x').value)||0))),y:Math.max(0,Math.min(source.height-1,Math.round(Number($('#crop-y').value)||0))),w:Math.max(1,Math.round(Number($('#crop-width').value)||1)),h:Math.max(1,Math.round(Number($('#crop-height').value)||1))};box.w=Math.min(box.w,source.width-box.x);box.h=Math.min(box.h,source.height-box.y);output={width:box.w,height:box.h};outputInputs();draw();};
  $('#crop-ratio').onchange=()=>{const ratio=Number($('#crop-ratio').value);if(ratio){box.w=Math.round(Math.min(box.w,box.h*ratio));box.h=Math.max(1,Math.round(box.w/ratio));output={width:box.w,height:box.h};outputInputs();draw();}};
  for(const field of ['width','height'])$('#output-'+field).onchange=()=>{const n=Math.max(1,Math.min(8192,Math.round(Number($('#output-'+field).value)||1)));output=field==='width'?{width:n,height:Math.max(1,Math.round(n*box.h/box.w))}:{height:n,width:Math.max(1,Math.round(n*box.w/box.h))};outputInputs();};
  function replace(src,originalSrc,at=position,base=attrs){const current=editor.state.doc.nodeAt(at);if(current?.type.name!=='image')throw new Error(t('Изображение больше не выбрано.'));editor.view.dispatch(editor.state.tr.setNodeMarkup(at,undefined,{...base,src,originalSrc,width:null,height:null}));modal.close();editor.commands.focus();}
  $('#apply-crop').onclick=()=>{processing=(async()=>{
    const editingDocument=editor.state.doc,editingPosition=position,editingAttrs={...attrs},crop={...box},size={...output},apply=$('#apply-crop');apply.disabled=true;let worker;
    try{
      if(output.width>8192||output.height>8192||output.width*output.height>20000000)throw new Error(t('Уменьшите результат до 8192 px по стороне и 20 Мп.'));
      const image=await createImageBitmap(source);worker=new Worker(new URL('./media-worker.js',import.meta.url),{type:'module'});
      const blob=await new Promise((resolve,reject)=>{worker.onmessage=({data})=>data.error?reject(new Error(data.error)):resolve(data.blob);worker.onerror=()=>reject(new Error(t('Не удалось обработать изображение.')));worker.postMessage({image,box:crop,width:size.width,height:size.height},[image]);});
      const src=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error(t('Не удалось прочитать результат.')));reader.readAsDataURL(blob);});
      if(editor.state.doc===editingDocument)replace(src,editingAttrs.originalSrc||editingAttrs.src,editingPosition,editingAttrs);
    }catch(error){$('#image-error').textContent=error.message;}finally{worker?.terminate();apply.disabled=false;}
  })();return processing;};
  $('#restore-image').onclick=()=>{try{replace(attrs.originalSrc||attrs.src,null);}catch(error){$('#image-error').textContent=error.message;}};
  $('#reset-crop').onclick=reset;$('#close-image-editor').onclick=()=>modal.close();button.onclick=open;
  resize.onclick=async()=>{await open();if(modal.open)$('#output-width').focus();};
  for(const control of context.querySelectorAll('button'))control.onmousedown=event=>event.preventDefault();
  function sync(){const node=editor.isActive('image')&&editor.isEditable?editor.view.nodeDOM(editor.state.selection.from):null,image=node?.tagName==='IMG'?node:node?.querySelector?.('img');if(!image||document.body.classList.contains('vault-locked')||document.querySelector('dialog[open]')){context.hidden=true;return;}const rect=image.getBoundingClientRect(),viewport=editor.view.dom.closest('.editor-scroll').getBoundingClientRect();context.hidden=rect.bottom<viewport.top||rect.top>viewport.bottom;if(!context.hidden){context.style.left=Math.max(18,Math.min(rect.left,innerWidth-250))+'px';context.style.top=Math.max(viewport.top+4,Math.min(rect.top-43,viewport.bottom-40))+'px';}}
  editor.on('selectionUpdate',sync);editor.on('update',sync);editor.view.dom.closest('.editor-scroll').addEventListener('scroll',sync,{passive:true});document.addEventListener('security-covering',()=>{context.hidden=true;});
  editor.view.dom.addEventListener('dblclick',event=>{if(event.target.tagName==='IMG'){event.preventDefault();editor.commands.setNodeSelection(editor.view.posAtDOM(event.target,0));open();}},true);
  return {context,flush:()=>processing};
}

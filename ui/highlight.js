import {t,lt,locale} from './localization.js';
import Highlight from '@tiptap/extension-highlight';
import { colors,lightColors } from '../electron/style-options.cjs';
import { icon } from './icons.js';
import {createColorPicker} from './color-picker.js';
export const PastelHighlight = Highlight.configure({ multicolor: true }).extend({
  inclusive: false,
  addKeyboardShortcuts(){return {'Mod-Shift-h':()=>this.editor.state.selection.empty?true:this.editor.commands.toggleHighlight()};},
  renderHTML({ HTMLAttributes }) { const value=HTMLAttributes['data-color'],color=/^#[0-9a-f]{6}$/i.test(value||'')?value.toUpperCase():colors[0][1],index=colors.findIndex(item=>item[1]===color),background=index>=0?`var(--highlight-${index},${color}42)`:`color-mix(in srgb,${color} var(--custom-highlight-strength,26%),transparent)`;return ['mark', { ...HTMLAttributes, 'data-color': color, style: `background-color:${background};color:inherit` }, 0]; },
});
export function setupHighlight(editor, api, toolbar, getPreferences) {
  const group = document.createElement('div'); group.className = 'marker-control toolbar-group'; group.setAttribute('role','group'); group.setAttribute('aria-label',t('Маркер'));
  const main = document.createElement('button'); main.id = 'highlight-apply'; main.innerHTML = icon('highlight'); main.title = t('Маркер: последний цвет'); main.setAttribute('aria-label',t('Выделить маркером'));
  const arrow = document.createElement('button'); arrow.id = 'highlight-colors'; arrow.innerHTML = icon('chevronDown',14); arrow.title = t('Выбрать цвет маркера'); arrow.setAttribute('aria-label',arrow.title); arrow.setAttribute('aria-expanded','false'); group.append(main,arrow); toolbar.append(group);
  const palette = document.createElement('div'); palette.className = 'highlight-palette'; palette.hidden = true; palette.setAttribute('role','dialog'); palette.setAttribute('aria-label',t('Цвет маркера')); document.body.append(palette);
  let last;
  const showColor=color=>{const index=colors.findIndex(item=>item[1]===color);main.style.setProperty('--marker-color',index>=0?`var(--swatch-${index},${color})`:color);};
  const hide = () => { palette.hidden = true; arrow.setAttribute('aria-expanded','false'); customPicker.close(); };
  document.addEventListener('dismiss-editor-popovers',hide);document.addEventListener('security-covering',hide);
  const show = () => { if (!editor.isEditable) return; const rect = group.getBoundingClientRect(); palette.hidden = false; palette.style.left = Math.min(rect.left,innerWidth-225)+'px'; palette.style.top = rect.bottom+5+'px'; arrow.setAttribute('aria-expanded','true'); };
  function applyHighlight(color){if(editor.state.selection.empty)return;editor.chain().focus().setHighlight({color}).command(({tr})=>{tr.removeStoredMark(editor.schema.marks.highlight);return true;}).run();}
  const customPicker=createColorPicker({id:'custom-highlight-color',label:t('Свой цвет'),swatches:['#C7AC70','#88A38D','#7FADC1','#AB9AC7','#C595A4','#C49A7D'],onApply:async color=>{last=color;showColor(color);applyHighlight(color);hide();try{await api.savePreferences({lastHighlight:color});}catch(error){palette.title=error.message;}}});
  customPicker.element.addEventListener('toggle',()=>{if(!customPicker.element.open)return;const rect=palette.getBoundingClientRect();palette.style.left=Math.max(8,Math.min(rect.left,innerWidth-rect.width-8))+'px';palette.style.top=Math.max(8,Math.min(rect.top,innerHeight-rect.height-8))+'px';});
  for (const [index,[name,color]] of colors.entries()) { const button = document.createElement('button'); button.title = name; button.setAttribute('aria-label',name); button.className='color-swatch'; button.style.setProperty('--swatch',`var(--swatch-${index},${color})`);button.style.setProperty('--light-swatch',lightColors[index]); button.dataset.color=color; button.addEventListener('mousedown',e=>e.preventDefault()); button.addEventListener('click',async()=>{ last=color; showColor(color); applyHighlight(color); hide(); try { await api.savePreferences({lastHighlight:color}); } catch(error){ palette.title=error.message; } }); palette.append(button); }
  const remove = document.createElement('button'); remove.textContent=t('Убрать выделение'); remove.className='text-button'; remove.addEventListener('mousedown',e=>e.preventDefault()); remove.addEventListener('click',()=>{editor.chain().focus().unsetHighlight().run();hide();}); palette.append(remove);
  palette.append(customPicker.element);
  main.addEventListener('mousedown',e=>e.preventDefault()); arrow.addEventListener('mousedown',e=>e.preventDefault()); main.addEventListener('click',()=>{const color=last||getPreferences()?.lastHighlight;if(color){last=color;showColor(color);applyHighlight(color);}else show();}); arrow.addEventListener('click',()=>palette.hidden?show():hide());
  document.addEventListener('pointerdown',e=>{if(!palette.contains(e.target)&&!group.contains(e.target))hide();}); document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!palette.hidden){e.preventDefault();e.stopImmediatePropagation();hide();editor.view.focus();}},true);
  return { sync(){main.disabled=arrow.disabled=!editor.isEditable||editor.state.selection.empty;const color=last||getPreferences()?.lastHighlight;if(color){showColor(color);customPicker.setValue(color);}} };
}

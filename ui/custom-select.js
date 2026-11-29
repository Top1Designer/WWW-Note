import {t,lt,locale} from './localization.js';
import { icon } from './icons.js';

let sequence=0;
export class CustomSelect extends HTMLElement {
  static opened=null;
  static get observedAttributes(){return ['disabled','aria-label'];}
  connectedCallback(){
    if(this.trigger){this.observer.observe(this.source,{childList:true,subtree:true,attributes:true,characterData:true});this.refresh();return;}
    const children=[...this.childNodes];
    this.source=document.createElement('div');this.source.hidden=true;this.source.className='custom-select-source';this.source.append(...children);
    this.trigger=document.createElement('button');this.trigger.type='button';this.trigger.className='custom-select-trigger';this.trigger.setAttribute('role','combobox');this.trigger.setAttribute('aria-haspopup','listbox');this.trigger.setAttribute('aria-expanded','false');
    this.caption=document.createElement('span');this.caption.className='custom-select-caption';this.trigger.append(this.caption);this.trigger.insertAdjacentHTML('beforeend',icon('chevronDown',14));
    this.list=document.createElement('div');this.list.className='custom-select-popover';this.list.id='custom-options-'+(++sequence);this.list.setAttribute('role','listbox');this.list.setAttribute('popover','manual');this.list.hidden=true;
    this.trigger.setAttribute('aria-controls',this.list.id);super.replaceChildren(this.source,this.trigger);
    this.observer=new MutationObserver(()=>this.refresh());this.observer.observe(this.source,{childList:true,subtree:true,attributes:true,characterData:true});
    this.trigger.onclick=()=>this.list.hidden?this.open():this.close();
    this.trigger.onkeydown=event=>this.onKey(event);
    this.list.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();});
    this.list.addEventListener('click',event=>event.stopPropagation());this.refresh();
  }
  disconnectedCallback(){this.close(false);this.list?.remove();this.observer?.disconnect();}
  attributeChangedCallback(){if(this.trigger)this.refresh();}
  get options(){return [...(this.source||this).querySelectorAll('option')];}
  get selectedOptions(){return this.options.filter(option=>option.value===this.value);}
  get value(){const options=this.options;if(!options.some(option=>option.value===this.currentValue))this.currentValue=(options.find(option=>option.selected)||options[0])?.value||'';return this.currentValue;}
  set value(value){const string=String(value);this.currentValue=this.options.some(option=>option.value===string)?string:'';this.refresh();}
  get disabled(){return this.hasAttribute('disabled');}
  set disabled(value){this.toggleAttribute('disabled',!!value);}
  add(option){this.append(option);}
  append(...nodes){if(this.source)this.source.append(...nodes);else super.append(...nodes);}
  replaceChildren(...nodes){if(this.source){this.source.replaceChildren(...nodes);this.currentValue=undefined;this.refresh();}else super.replaceChildren(...nodes);}
  focus(options){this.trigger?.focus(options);}
  refresh(){
    if(!this.trigger)return;
    const selected=this.options.find(option=>option.value===this.value);this.caption.textContent=selected?.textContent||t('Выбрать');
    this.trigger.disabled=this.disabled;this.trigger.setAttribute('aria-label',this.getAttribute('aria-label')||[...(this.closest('label')?.childNodes||[])].filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent.trim()).join(' ')||t('Выбрать значение'));
    if(this.disabled)this.close(false);else if(!this.list.hidden)this.render();
  }
  render(){
    const previous=this.activeValue;this.list.replaceChildren();
    for(const child of this.source.children){
      if(child.tagName==='OPTGROUP'){const group=document.createElement('div');group.className='custom-select-group';group.textContent=child.label;this.list.append(group);for(const option of child.children)this.renderOption(option,child.disabled);}
      else if(child.tagName==='OPTION')this.renderOption(child);
    }
    this.activeValue=this.options.some(option=>option.value===previous&&!option.disabled)?previous:this.value;this.highlight();
  }
  renderOption(option,parentDisabled=false){
    const button=document.createElement('button');button.type='button';button.id=this.list.id+'-'+this.options.indexOf(option);button.setAttribute('role','option');button.dataset.value=option.value;button.textContent=option.textContent;button.disabled=option.disabled||parentDisabled;button.setAttribute('aria-selected',String(option.value===this.value));button.tabIndex=-1;
    if(option.value===this.value)button.insertAdjacentHTML('beforeend',icon('check',14));
    button.onpointermove=()=>{if(!button.disabled){this.activeValue=option.value;this.highlight();}};button.onclick=()=>{if(!button.disabled)this.choose(option.value);};this.list.append(button);
  }
  highlight(){for(const button of this.list.querySelectorAll('button')){const active=button.dataset.value===this.activeValue;button.classList.toggle('active',active);if(active)this.trigger.setAttribute('aria-activedescendant',button.id);}}
  revealActive(){const active=this.list.querySelector('.active');if(!active)return;const row=active.getBoundingClientRect(),box=this.list.getBoundingClientRect();if(row.top<box.top+6)this.list.scrollTop+=row.top-box.top-6;else if(row.bottom>box.bottom-6)this.list.scrollTop+=row.bottom-box.bottom+6;}
  position(){
    if(this.list.hidden)return;const rect=this.trigger.getBoundingClientRect(),roomBelow=innerHeight-rect.bottom-12,roomAbove=rect.top-12;
    this.list.style.width=Math.min(innerWidth-24,Math.max(rect.width,190))+'px';this.list.style.maxHeight=Math.max(100,Math.min(320,Math.max(roomAbove,roomBelow)))+'px';
    const height=this.list.getBoundingClientRect().height;this.list.style.left=Math.max(12,Math.min(rect.left,innerWidth-this.list.offsetWidth-12))+'px';this.list.style.top=(roomBelow>=height||roomBelow>=roomAbove?rect.bottom+6:Math.max(12,rect.top-height-6))+'px';
  }
  open(){
    if(this.disabled||!this.options.length)return;CustomSelect.opened?.close(false);CustomSelect.opened=this;
    (this.closest('dialog,#vault-lock')||document.querySelector('.app-shell')||document.body).append(this.list);this.list.hidden=false;this.activeValue=this.value;this.render();this.list.showPopover();this.trigger.setAttribute('aria-expanded','true');this.position();
    this.revealActive();
  }
  close(restore=false){if(!this.list)return;try{if(this.list.matches(':popover-open'))this.list.hidePopover();}catch{}this.list.hidden=true;this.trigger.setAttribute('aria-expanded','false');this.trigger.removeAttribute('aria-activedescendant');if(CustomSelect.opened===this)CustomSelect.opened=null;if(restore)this.focus();}
  choose(value){const changed=this.value!==value;this.value=value;this.close(true);if(changed)this.dispatchEvent(new Event('change',{bubbles:true}));}
  onKey(event){
    if(event.ctrlKey||event.metaKey||event.altKey)return;
    const keys=['ArrowDown','ArrowUp','Home','End','Enter',' ','Escape','Tab'];
    if(event.key==='Tab'){this.close();return;}
    if(keys.includes(event.key)){event.preventDefault();event.stopPropagation();
      if(event.key==='Escape'){this.close(true);return;}
      if(this.list.hidden){this.open();if(event.key==='Enter'||event.key===' ')return;}
      else if(event.key==='Enter'||event.key===' '){this.choose(this.activeValue);return;}
      const buttons=[...this.list.querySelectorAll('button:not(:disabled)')],index=buttons.findIndex(button=>button.dataset.value===this.activeValue);
      const at=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+(event.key==='ArrowUp'?-1:1)));
      if(buttons[at]){this.activeValue=buttons[at].dataset.value;this.highlight();this.revealActive();}
    }else if(event.key.length===1){event.preventDefault();if(this.list.hidden)this.open();clearTimeout(this.typeTimer);this.query=(this.query||'')+event.key.toLocaleLowerCase();this.typeTimer=setTimeout(()=>{this.query='';},700);const match=[...this.list.querySelectorAll('button:not(:disabled)')].find(button=>button.textContent.toLocaleLowerCase().startsWith(this.query));if(match){this.activeValue=match.dataset.value;this.highlight();this.revealActive();}}
  }
}
customElements.define('fiesta-select',CustomSelect);
document.addEventListener('pointerdown',event=>{const active=CustomSelect.opened;if(active&&!active.contains(event.target)&&!active.list.contains(event.target))active.close();},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&CustomSelect.opened){event.preventDefault();event.stopImmediatePropagation();CustomSelect.opened.close(true);}},true);
document.addEventListener('focusin',event=>{const active=CustomSelect.opened;if(active&&!active.contains(event.target)&&!active.list.contains(event.target))active.close();});
document.addEventListener('security-covering',()=>CustomSelect.opened?.close());
document.addEventListener('dismiss-editor-popovers',()=>CustomSelect.opened?.close());
document.addEventListener('scroll',()=>CustomSelect.opened?.position(),true);window.addEventListener('resize',()=>CustomSelect.opened?.position());

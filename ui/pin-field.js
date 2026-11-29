import {t,lt,locale} from './localization.js';
export class PinField {
  constructor({id,inputId=id+'-input',length=4,label=t('PIN-код'),onComplete,autocomplete='off'}){
    this.length=length;this.onComplete=onComplete;this.lastValue='';
    this.element=document.createElement('div');this.element.id=id;this.element.className='pin-entry';this.element.setAttribute('role','group');this.element.setAttribute('aria-label',label);
    this.dots=document.createElement('div');this.dots.className='pin-dots';this.dots.setAttribute('aria-hidden','true');
    this.input=document.createElement('input');this.input.id=inputId;this.input.type='password';this.input.inputMode='numeric';this.input.autocomplete=autocomplete;this.input.className='pin-input';this.input.setAttribute('aria-label',label);this.input.spellcheck=false;
    this.element.append(this.dots,this.input);this.setLength(length);
    this.element.onclick=()=>this.focus();
    this.input.addEventListener('beforeinput',event=>{if(event.data&&/\D/.test(event.data)&&!event.inputType.startsWith('delete'))event.preventDefault();});
    this.input.addEventListener('input',()=>this.update());
    this.input.addEventListener('paste',event=>{event.preventDefault();const text=event.clipboardData?.getData('text')||'';if(/^\d+$/.test(text)){const start=this.input.selectionStart??this.value.length,end=this.input.selectionEnd??start;this.value=(this.value.slice(0,start)+text+this.value.slice(end)).slice(0,this.length);}});
  }
  setLength(length){if(!Number.isInteger(length)||length<4||length>8)throw new Error(t('Длина PIN - от 4 до 8.'));this.length=length;this.element.dataset.length=String(length);this.element.style.setProperty('--pin-length',String(length));this.input.minLength=0;this.input.maxLength=length;this.input.minLength=length;this.input.pattern='[0-9]{'+length+'}';this.dots.replaceChildren(...Array.from({length},()=>{const dot=document.createElement('span');dot.className='pin-dot';return dot;}));this.clear();}
  get value(){return this.input.value;}
  set value(value){this.input.value=String(value).replace(/\D/g,'').slice(0,this.length);this.update();}
  get complete(){return this.value.length===this.length&&/^\d+$/.test(this.value);}
  update(){const value=this.input.value.replace(/\D/g,'').slice(0,this.length);this.input.value=value;for(const [i,dot]of [...this.dots.children].entries()){dot.classList.toggle('filled',i<value.length);dot.classList.toggle('active',i===value.length&&!this.input.disabled);}const completed=this.complete&&value!==this.lastValue;this.lastValue=value;this.input.setAttribute('aria-description',lt`Введено ${value.length} из ${this.length} цифр`);if(completed&&!this.input.disabled)this.onComplete?.(value);}
  clear(){this.input.value='';this.lastValue='';this.element.classList.remove('error');this.input.removeAttribute('aria-invalid');this.update();}
  focus(){if(!this.input.disabled)this.input.focus({preventScroll:true});}
  setBusy(busy){this.input.disabled=busy;this.element.setAttribute('aria-busy',String(busy));this.update();}
  async error(){this.setBusy(true);this.input.setAttribute('aria-invalid','true');this.element.classList.remove('error');void this.element.offsetWidth;this.element.classList.add('error');await new Promise(resolve=>setTimeout(resolve,500));this.clear();this.setBusy(false);this.focus();}
}

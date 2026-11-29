// Keep a dialog's header outside its scrolling content. Moving nodes preserves
// their form associations and the event listeners installed by each feature.
export function prepareDialogs(){
  for(const dialog of document.querySelectorAll('dialog.feature-dialog,dialog#settings')){
    if(dialog.matches('#command-palette,#quick-switcher')||dialog.classList.contains('structured-dialog'))continue;
    let host=dialog,header=dialog.querySelector(':scope > header,:scope > .dialog-heading');
    if(!header){const form=dialog.querySelector(':scope > form'),formHeader=form?.querySelector(':scope > header');if(formHeader){host=form;header=formHeader;}}
    if(!header)continue;
    const body=document.createElement('div');body.className='dialog-body';
    for(const child of [...host.childNodes])if(child!==header)body.append(child);
    header.classList.add('dialog-header');host.replaceChildren(header,body);dialog.classList.add('structured-dialog');
    if(host!==dialog)host.classList.add('dialog-form');
    const heading=dialog.querySelector('h2');if(heading&&!dialog.hasAttribute('aria-labelledby')&&!dialog.hasAttribute('aria-label')){heading.id||=(dialog.id||'feature')+'-title';dialog.setAttribute('aria-labelledby',heading.id);}
    dialog.addEventListener('close',()=>{body.scrollTop=0;});
  }
}

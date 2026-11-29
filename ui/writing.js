import {t,lt,locale} from './localization.js';
import { createIcon } from './icons.js';
import { fonts } from '../electron/style-options.cjs';

// Display preferences never modify a document or enter its undo history.
export function setupWriting(api, editor, { getDocument, setDocumentTypography, onPreferences } = {}) {
  const button = document.querySelector('#focus-toggle');
  const menu = document.querySelector('#text-settings');
  const font = document.querySelector('#writing-font');
  const size = document.querySelector('#writing-size');
  const status = document.querySelector('#preferences-status');
  const leading=document.createElement('fiesta-select');leading.id='writing-leading';leading.setAttribute('aria-label',t('Межстрочный интервал'));for(const n of [1.4,1.5,1.6,1.65,1.7,1.8,2])leading.add(new Option(String(n),String(n)));const leadingLabel=document.createElement('label');leadingLabel.textContent=t('Межстрочный интервал');leadingLabel.append(leading);menu.querySelector('.text-settings-menu').append(leadingLabel);
  const scope = document.createElement('fiesta-select'); scope.id = 'writing-scope'; scope.setAttribute('aria-label', t('Применить настройки к')); scope.innerHTML = t('<option value="global">По умолчанию</option><option value="document">Этот документ</option><option value="selection">Выделенный текст</option>');
  const scopeLabel = document.createElement('label'); scopeLabel.textContent = t('Применить к'); scopeLabel.append(scope); menu.querySelector('.text-settings-menu').prepend(scopeLabel);
  font.replaceChildren(); for (const group of [t('Гротески'),t('Книжные'),t('Моноширинные')]) { const optgroup = document.createElement('optgroup'); optgroup.label = group; for (const [id, item] of Object.entries(fonts)) if (item.group === group) { const option = document.createElement('option'); option.value = id; option.textContent = item.label; optgroup.append(option); } font.append(optgroup); }
  const reset = document.createElement('button'); reset.id = 'reset-document-typography'; reset.textContent = t('Использовать общие настройки'); reset.className = 'text-button'; menu.querySelector('.text-settings-menu').append(reset);
  const quick = document.body.classList.contains('quick-mode');
  let preferences = { font: 'sans', fontSize: 17 }, queue = Promise.resolve(), change = 0, zen = false, available = false, pending = false;
  let restoreTimer, transitionHandler;
  const workspace = document.querySelector('.workspace');

  function apply(value) {
    preferences = { ...value, font: value?.font in fonts ? value.font : 'sans', fontSize: Number.isInteger(value?.fontSize) ? value.fontSize : 17 };
    const effective = {...preferences,...getDocument?.()?.typography};
    document.documentElement.style.setProperty('--writing-font', fonts[effective.font]?.family || fonts.sans.family);
    document.documentElement.style.setProperty('--writing-size', effective.fontSize + 'px');
    document.documentElement.style.setProperty('--writing-leading',String(effective.lineHeight||1.65));
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d');context.font=`${effective.fontSize}px ${fonts[effective.font]?.family||fonts.sans.family}`;document.documentElement.style.setProperty('--writing-column',Math.min(740,context.measureText('0').width*68)+'px');
    const shown = scope.value === 'document' ? effective : preferences; font.value = shown.font; size.value = String(shown.fontSize); reset.hidden = scope.value !== 'document';
    leading.value=String(shown.lineHeight||1.65);leading.disabled=scope.value==='selection';
  }
  function save(patch) {
    if (scope.value === 'selection') { if (patch.font) editor.chain().focus().setFontFamily(fonts[patch.font].family).run(); if (patch.fontSize) editor.chain().focus().setFontSize(patch.fontSize + 'px').run(); return; }
    if (scope.value === 'document') { const target=getDocument?.();if(!target || target.deleted)return; status.textContent = t('Сохраняем…'); queue = queue.catch(() => {}).then(() => setDocumentTypography({...(getDocument(target.id)?.typography||preferences),...patch},target.id)).then(() => { apply(preferences); status.textContent = ''; }).catch(error => { status.textContent = error.message; }); return; }
    const version = ++change; pending = true;
    apply({ ...preferences, ...patch }); status.textContent = t('Сохраняем…');
    queue = queue.catch(() => {}).then(() => api.savePreferences(patch)).then(value => {
      onPreferences?.(value);
      if (version === change) { pending = false; status.textContent = ''; }
    }).catch(error => { if (version === change) { pending = false; status.textContent = t('Не сохранено. Измените настройку, чтобы повторить.'); } console.error('Display preferences:', error.message); });
  }
  font.addEventListener('change', () => save({ font: font.value }));
  size.addEventListener('change', () => save({ fontSize: Number(size.value) }));
  leading.addEventListener('change',()=>save({lineHeight:Number(leading.value)}));
  scope.addEventListener('change', () => apply(preferences));
  reset.addEventListener('click', () => { const id=getDocument?.()?.id; queue = queue.catch(() => {}).then(() => setDocumentTypography(null,id)).then(() => apply(preferences)).catch(error => { status.textContent = error.message; }); });
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) menu.open = false; });

  function setZen(enabled) {
    if (quick || enabled && !available) return;
    clearTimeout(restoreTimer); if (transitionHandler) workspace.removeEventListener('transitionend', transitionHandler);
    const scroll = document.querySelector('#library-editor-scroll');
    const selection = editor.state.selection.head;
    let anchor;
    try { anchor = editor.view.coordsAtPos(selection).top - scroll.getBoundingClientRect().top; } catch {}
    zen = enabled; menu.open = false;
    document.body.classList.toggle('zen', zen);
    editor.view.dispatch(editor.state.tr.setMeta('display-refresh',true));
    document.dispatchEvent(new CustomEvent('zen-change',{detail:zen}));
    button.setAttribute('aria-pressed', String(zen));
    button.title = (zen ? t('Выйти из режима фокуса') : t('Режим фокуса')) + ' · Ctrl+Shift+\\';
    button.setAttribute('aria-label', zen ? t('Выйти из режима фокуса') : t('Режим фокуса'));
    button.replaceChildren(createIcon(zen ? 'focusExit' : 'focus'));
    if(button.closest('#actions-menu'))button.append(document.createTextNode(zen?t('Выйти из Zen'):t('Режим Zen')));
    const restore = () => {
      clearTimeout(restoreTimer); workspace.removeEventListener('transitionend', transitionHandler);
      if (anchor !== undefined && editor.state.selection.head === selection) {
        const next = editor.view.coordsAtPos(selection).top - scroll.getBoundingClientRect().top;
        scroll.scrollTop += next - anchor;
      }
    };
    transitionHandler = event => { if (event.target === workspace && event.propertyName === 'grid-template-columns') restore(); };
    workspace.addEventListener('transitionend', transitionHandler);
    restoreTimer = setTimeout(restore, 280);
    if (available) editor.view.focus();
  }
  button.addEventListener('mousedown', event => event.preventDefault());
  button.addEventListener('click', () => setZen(!zen));
  document.addEventListener('keydown', event => {
    if(document.body.classList.contains('vault-locked') || document.querySelector('dialog[open]'))return;
    if (document.querySelector('dialog[open]')) return;
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.code === 'Backslash' || event.key === '\\') && !quick) {
      event.preventDefault(); event.stopImmediatePropagation(); setZen(!zen);
    } else if (event.key === 'Escape' && menu.open) {
      event.preventDefault(); event.stopImmediatePropagation(); menu.open = false; editor.view.focus();
    } else if (event.key === 'Escape' && zen && document.querySelector('#document-find').hidden) {
      event.preventDefault(); event.stopImmediatePropagation(); setZen(false);
    }
  }, true);
  button.disabled = true;
  if (!quick) { menu.inert = true; menu.classList.add('unavailable'); menu.setAttribute('aria-disabled', 'true'); }
  return {
    apply: value => { if (!pending) apply(value); },
    setDocumentAvailable: value => { available = value; button.disabled = !value; menu.inert = !value; menu.classList.toggle('unavailable', !value); menu.setAttribute('aria-disabled', String(!value)); if (!value) menu.open = false; if (!value && zen) setZen(false); },
    flush: () => queue,
    exitFocus: () => { if (zen) setZen(false); },
    refreshDocument: () => apply(preferences),
  };
}

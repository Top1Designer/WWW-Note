import {t,lt,locale} from './localization.js';
export function setupExport(api, { getState, getSelected, flush, report }) {
  const menu = document.querySelector('#export-menu'), scope = document.querySelector('#export-scope'), folder = document.querySelector('#export-folder'), status = document.querySelector('#export-status');
  let busy = false;
  function refresh() {
    const state = getState(); if (!state) return;
    const previous = folder.value, selected = state.notes.find(note => note.id === getSelected());
    const available = !!selected && !selected.deleted;
    menu.inert = !available; menu.classList.toggle('unavailable', !available); menu.setAttribute('aria-disabled', String(!available));
    if (!available) menu.open = false;
    folder.replaceChildren();
    const visit = (parentId, depth) => { for (const node of state.folders.filter(node => node.parentId === parentId && !node.deleted).sort((a, b) => a.order - b.order)) { const option = document.createElement('option'); option.value = node.id; option.textContent = '　'.repeat(depth) + node.title; folder.append(option); visit(node.id, depth + 1); } };
    visit(null, 0); folder.value = [...folder.options].some(option => option.value === previous) ? previous : selected?.parentId || folder.options[0]?.value || '';
    scope.querySelector('[value=document]').disabled = !selected || selected.deleted;
    scope.querySelector('[value=folder]').disabled = !folder.options.length;
    if (scope.selectedOptions[0]?.disabled) scope.value = folder.options.length ? 'folder' : 'document';
    document.querySelector('#export-folder-label').hidden = scope.value !== 'folder';
    const unavailable = scope.value === 'document' ? !selected || selected.deleted : !folder.value;
    for (const button of menu.querySelectorAll('[data-export-format]')) button.disabled = busy || unavailable;
  }
  scope.addEventListener('change', refresh);
  menu.addEventListener('toggle', () => { if (menu.open) { refresh(); status.textContent = ''; } });
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target) && !busy) menu.open = false; });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu.open) { event.preventDefault(); event.stopImmediatePropagation(); if (!busy) menu.open = false; } }, true);
  for (const button of menu.querySelectorAll('[data-export-format]')) button.addEventListener('click', async () => {
    if (busy) return; busy = true; status.textContent = t('Подготовка файла…'); refresh();
    try {
      await flush();
      const result = await api.exportDocument({ scope: scope.value, id: scope.value === 'document' ? getSelected() : folder.value, format: button.dataset.exportFormat });
      status.textContent = result.canceled ? '' : t('Сохранено'); if (!result.canceled) report(t('Экспорт сохранён: ') + result.path);
    } catch (error) { status.textContent = t('Не удалось экспортировать: ') + error.message; }
    finally { busy = false; refresh(); }
  });
  return { refresh };
}

import {t,lt,locale} from './localization.js';
import { createIcon } from './icons.js';
// Project navigation is independent from the document editor and its save queue.
export class ProjectTree {
  constructor(element, callbacks) {
    this.element = element; this.callbacks = callbacks; this.collapsed = new Set(JSON.parse(localStorage.getItem('collapsed-folders') || '[]'));
    this.menu = document.createElement('div'); this.menu.className = 'tree-menu'; this.menu.hidden = true; this.menu.setAttribute('role', 'menu'); document.body.append(this.menu);
    document.addEventListener('click', event => { if (!this.menu.contains(event.target)) this.menu.hidden = true; });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') this.menu.hidden = true; });
    this.dragging = false;
    for(const event of ['dismiss-editor-popovers','security-covering'])document.addEventListener(event,()=>{this.menu.hidden=true;});
    this.element.addEventListener('dragend', () => { this.dragging = false; this.element.classList.remove('is-dragging'); this.clearDrop(); if (this.pendingRender) { const pending = this.pendingRender; this.pendingRender = null; this.render(pending); } });
    this.element.addEventListener('keydown', event => {
      if (event.target.closest('button')) return;
      const items = [...this.element.querySelectorAll('[role=treeitem]')], at = items.indexOf(document.activeElement);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))); items[next]?.focus(); }
    });
  }
  clearDrop() { for (const row of this.element.querySelectorAll('[data-drop]')) delete row.dataset.drop; }
  toggle(id) { this.collapsed.has(id) ? this.collapsed.delete(id) : this.collapsed.add(id); localStorage.setItem('collapsed-folders', JSON.stringify([...this.collapsed])); this.render(this.options); }
  render(options) {
    if (this.dragging) { this.pendingRender = options; return this.lastResult; }
    this.options = options; const { state, selected, activeFolder, filter, query } = options;
    const normalized = query.trim().toLocaleLowerCase(locale());
    const matching = note => (filter === 'deleted' ? note.deleted : !note.deleted && (normalized || (filter === 'archived' ? note.archived : !note.archived && (filter !== 'starred' || note.starred)))) && (!normalized || (note.title + '\n' + note.text).toLocaleLowerCase(locale()).includes(normalized));
    const notes = state.notes.filter(matching), needed = new Set();
    const foldersById = new Map(state.folders.map(folder => [folder.id, folder]));
    const addAncestors = id => { for (let parent = id; parent && !needed.has(parent); parent = foldersById.get(parent)?.parentId) needed.add(parent); };
    for (const note of notes) addAncestors(note.parentId);
    for (const folder of state.folders) if ((filter === 'deleted' ? folder.deleted : filter === 'all' && !folder.deleted) && (!normalized || folder.title.toLocaleLowerCase(locale()).includes(normalized))) addAncestors(folder.id);
    const folders = state.folders.filter(folder => needed.has(folder.id));
    const nodes = [...folders.map(node => ({ ...node, kind: 'folder' })), ...notes.map(node => ({ ...node, kind: 'document' }))];
    this.element.replaceChildren(); this.element.setAttribute('role', 'tree'); this.element.setAttribute('aria-label', t('Папки и документы'));
    const root = document.createElement('div'); root.className = 'tree-root'; root.textContent = t('Вне папок'); root.title = t('Перетащите сюда, чтобы переместить в корень'); root.dataset.rootDrop = 'true';
    root.addEventListener('click', () => { this.callbacks.onFolder(null); });
    this.dropTarget(root, { parentId: null, beforeId: null });
    if (!notes.some(note=>note.parentId===null)) root.classList.add('root-drop-placeholder'); this.element.append(root);
    const append = (parentId, depth) => {
      for (const node of nodes.filter(node => node.parentId === parentId).sort((a, b) => a.order - b.order)) {
        const folder = node.kind === 'folder', expanded = !this.collapsed.has(node.id) || !!normalized;
        const row = document.createElement('div'); row.className = 'tree-row' + (selected === node.id ? ' selected' : '') + (activeFolder === node.id ? ' current-folder' : ''); row.dataset.id = node.id; row.dataset.kind = node.kind; row.style.setProperty('--depth', depth); row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', depth + 1); row.setAttribute('aria-label', node.title || t('Без названия')); row.setAttribute('aria-selected', String(selected === node.id || activeFolder === node.id)); row.tabIndex = 0;
        if (folder) row.setAttribute('aria-expanded', String(expanded));
        const arrow = document.createElement('button'); arrow.className = 'tree-chevron'; arrow.tabIndex = -1; arrow.setAttribute('aria-label', expanded ? t('Свернуть папку') : t('Развернуть папку')); if (folder) arrow.append(createIcon(expanded ? 'chevronDown' : 'chevronRight', 14)); arrow.disabled = !folder;
        arrow.addEventListener('click', event => { event.stopPropagation(); this.toggle(node.id); });
        const glyph = document.createElement('span'); glyph.className = 'tree-glyph'; glyph.append(createIcon(folder ? (expanded ? 'folderOpen' : 'folder') : 'note', 16));
        const label = document.createElement('span'); label.className = 'tree-title'; label.textContent = node.title || t('Без названия'); label.title=label.textContent;
        const more = document.createElement('button'); more.className = 'tree-more'; more.append(createIcon('more', 16)); more.setAttribute('aria-label', t('Действия: ') + (node.title || t('Без названия')));
        more.addEventListener('click', event => { event.stopPropagation(); this.openMenu(node, more); });
        row.append(arrow, glyph, label);
        if (!folder && node.starred) { const favorite = createIcon('star', 14); favorite.classList.add('tree-favorite'); row.append(favorite); }
        row.append(more);
        const select = () => folder ? (this.callbacks.onFolder(node.id), this.collapsed.has(node.id) && this.toggle(node.id)) : this.callbacks.onSelect(node.id);
        row.addEventListener('click', select);
        row.addEventListener('dblclick', event => { if (!event.target.closest('button') && !node.deleted) this.callbacks.onRename(node); });
        row.addEventListener('keydown', event => {
          if (event.target !== row) return;
          if (event.key === 'Enter') { event.preventDefault(); select(); }
          if (event.key === 'ArrowRight' && folder && !expanded || event.key === 'ArrowLeft' && folder && expanded) { event.preventDefault(); this.toggle(node.id); this.element.querySelector(`[data-id="${node.id}"]`)?.focus(); }
          if (event.key === 'F2' && !node.deleted) { event.preventDefault(); this.callbacks.onRename(node); }
          if (event.key === 'Delete') { event.preventDefault(); this.callbacks.onDelete(node); }
        });
        if (!node.deleted && filter !== 'deleted') {
          row.draggable = true;
          row.addEventListener('dragstart', event => { this.dragging = true; this.element.classList.add('is-dragging'); event.dataTransfer.setData('application/x-fiesta-node', JSON.stringify({ kind: node.kind, id: node.id })); event.dataTransfer.effectAllowed = 'move'; });
          this.dropTarget(row, null, node, nodes);
        }
        row.addEventListener('contextmenu', event => { event.preventDefault(); this.openMenu(node, more); });
        this.element.append(row); if (folder && expanded) append(node.id, depth + 1);
      }
    };
    append(null, 0);
    if (!nodes.length) { const empty = document.createElement('p'); empty.className = 'tree-empty'; empty.textContent = normalized ? t('Ничего не найдено') : t('Пусто'); this.element.append(empty); }
    this.lastResult = { count: notes.length, itemCount: nodes.length, empty: nodes.length === 0 }; return this.lastResult;
  }
  dropTarget(element, destination, node, nodes) {
    const locate = event => {
      if (destination) return destination;
      const rect = element.getBoundingClientRect(), offset = (event.clientY - rect.top) / rect.height;
      if (node.kind === 'folder' && offset > .25 && offset < .75) return { parentId: node.id, beforeId: null, zone: 'inside' };
      if (offset < .5) return { parentId: node.parentId, beforeId: node.id, zone: 'before' };
      const siblings = nodes.filter(other => other.parentId === node.parentId).sort((a, b) => a.order - b.order), index = siblings.findIndex(other => other.id === node.id);
      return { parentId: node.parentId, beforeId: siblings[index + 1]?.id || null, zone: 'after' };
    };
    element.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('application/x-fiesta-node')) { event.preventDefault(); event.stopPropagation(); this.clearDrop(); element.dataset.drop = locate(event).zone || 'inside'; event.dataTransfer.dropEffect = 'move'; } });
    element.addEventListener('dragleave', () => { delete element.dataset.drop; });
    element.addEventListener('drop', event => {
      const data = event.dataTransfer.getData('application/x-fiesta-node'); if (!data) return;
      event.preventDefault(); event.stopPropagation(); this.clearDrop();
      try { const source = JSON.parse(data), target = locate(event); this.callbacks.onMove(source.kind, source.id, target.parentId, target.beforeId); } catch (error) { this.callbacks.onError(error); }
    });
  }
  openMenu(node, anchor) {
    this.menu.replaceChildren();
    const action = (label, callback, glyph) => { const button = document.createElement('button'); button.append(createIcon(glyph), document.createTextNode(label)); button.setAttribute('role', 'menuitem'); button.addEventListener('click', event => { event.stopPropagation(); this.menu.hidden = true; callback(); }); this.menu.append(button); };
    if (node.deleted) action(t('Восстановить'), () => this.callbacks.onRestore(node), 'restore');
    else {
      if (node.kind === 'folder') { action(t('Новый документ'), () => this.callbacks.onCreateDocument(node.id), 'newDocument'); action(t('Вложенная папка'), () => this.callbacks.onCreateFolder(node.id), 'folderPlus'); }
      action(t('Переименовать'), () => this.callbacks.onRename(node), 'rename'); action(t('В корзину'), () => this.callbacks.onDelete(node), 'trash');
    }
    this.menu.hidden = false; const rect = anchor.getBoundingClientRect(); this.menu.style.left = Math.min(rect.left, innerWidth - 200) + 'px'; this.menu.style.top = Math.min(rect.bottom + 4, innerHeight - this.menu.offsetHeight - 12) + 'px'; this.menu.querySelector('button')?.focus();
  }
}

import {t,lt,locale} from './localization.js';
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const searchKey = new PluginKey('document-search');
function findMatches(doc, query) {
  if (!query) return [];
  const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), matches = [];
  doc.descendants((block, blockPosition) => {
    if (!block.isTextblock) return;
    let text = ''; const positions = [];
    block.descendants((node, offset) => {
      if (node.isText) { for (let i = 0; i < node.text.length; i++) positions.push(blockPosition + 1 + offset + i); text += node.text; }
      else if (node.isLeaf) { positions.push(blockPosition + 1 + offset); text += '\ufffc'; }
    });
    regex.lastIndex = 0;
    for (const match of text.matchAll(regex)) matches.push({ from: positions[match.index], to: positions[match.index + match[0].length - 1] + 1 });
    return false;
  });
  return matches;
}
function decorated(doc, query, matches, active) {
  return { query, matches, active, decorations: DecorationSet.create(doc, matches.map((match, index) => Decoration.inline(match.from, match.to, { class: 'search-match' + (index === active ? ' current' : '') }))) };
}
export const DocumentSearch = Extension.create({
  name: 'documentSearch',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: searchKey,
      state: {
        init: (_, state) => decorated(state.doc, '', [], -1),
        apply(transaction, previous) {
          const request = transaction.getMeta(searchKey);
          if (!transaction.docChanged && !request) return previous;
          const query = request?.query ?? previous.query;
          const matches = transaction.docChanged || query !== previous.query ? findMatches(transaction.doc, query) : previous.matches;
          let active = request?.active ?? previous.active;
          if (query !== previous.query || transaction.docChanged) { active = matches.findIndex(match => match.from >= transaction.selection.from); if (active < 0 && matches.length) active = 0; }
          active = matches.length ? Math.max(0, Math.min(active, matches.length - 1)) : -1;
          return decorated(transaction.doc, query, matches, active);
        },
      },
      props: { decorations: state => searchKey.getState(state).decorations },
    })];
  },
});

export function setupDocumentNavigation(editor, { quick, showProjects, exitFocus }) {
  const findBar = document.querySelector('#document-find');
  const input = document.querySelector('#document-find-input');
  const count = document.querySelector('#document-find-count');
  const outline = document.querySelector('#outline-panel');
  const outlineList = document.querySelector('#outline-list');
  let outlineOpen = false, available = false, outlineTimer;
  const getSearch = () => searchKey.getState(editor.state);
  function syncSearch() {
    const state = getSearch(); if (!state) return;
    count.textContent = state.matches.length ? `${state.active + 1} / ${state.matches.length}` : input.value ? t('Не найдено') : '0 / 0';
    for (const button of findBar.querySelectorAll('[data-find-direction]')) button.disabled = !state.matches.length;
  }
  function setQuery() { editor.view.dispatch(editor.state.tr.setMeta(searchKey, { query: input.value })); syncSearch(); }
  function go(direction = 0) {
    const state = getSearch(); if (!state?.matches.length) return;
    const active = (state.active + direction + state.matches.length) % state.matches.length, match = state.matches[active];
    editor.view.dispatch(editor.state.tr.setMeta(searchKey, { active }).setSelection(TextSelection.create(editor.state.doc, match.from, match.to)).scrollIntoView()); syncSearch();
  }
  function openFind() {
    if (!available) return;
    document.dispatchEvent(new Event('close-navigation'));
    const selection = editor.state.selection;
    if (!selection.empty) { const selected = editor.state.doc.textBetween(selection.from, selection.to, ' '); if (selected.length <= 200) input.value = selected; }
    findBar.hidden = false; setQuery(); go(); input.focus(); input.select();
  }
  function closeFind() { findBar.hidden = true; editor.view.dispatch(editor.state.tr.setMeta(searchKey, { query: '' })); editor.view.focus(); }
  input.addEventListener('input', () => { setQuery(); go(); });
  input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); go(event.shiftKey ? -1 : 1); } });
  for (const button of findBar.querySelectorAll('[data-find-direction]')) button.addEventListener('click', () => go(Number(button.dataset.findDirection)));
  document.querySelector('#document-find-close').addEventListener('click', closeFind);
  function syncActiveHeading() {
    let active = null;
    for (const button of outlineList.querySelectorAll('[data-heading-position]')) if (Number(button.dataset.headingPosition) <= editor.state.selection.head) active = button;
    for (const button of outlineList.querySelectorAll('button')) { button.classList.toggle('active', button === active); if (button === active) button.setAttribute('aria-current', 'location'); else button.removeAttribute('aria-current'); }
  }
  function renderOutline() {
    clearTimeout(outlineTimer); if (!outlineOpen) return;
    const headings = [];
    if (available) editor.state.doc.descendants((node, position) => { if (node.type.name === 'heading' && node.attrs.level <= 3) headings.push({ text: node.textContent || t('Без названия'), level: node.attrs.level, position }); });
    outlineList.replaceChildren();
    document.querySelector('#outline-empty').hidden = headings.length > 0;
    for (const heading of headings) {
      const button = document.createElement('button'); button.textContent = heading.text; button.dataset.headingPosition = heading.position + 1; button.style.setProperty('--heading-level', heading.level); button.title = `H${heading.level} · ${heading.text}`;
      button.addEventListener('click', () => { editor.commands.setTextSelection(heading.position + 1); editor.view.focus(); const dom = editor.view.nodeDOM(heading.position); dom?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); syncActiveHeading(); });
      outlineList.append(button);
    }
    syncActiveHeading();
  }
  function setOutline(enabled) {
    if (quick) return;
    outlineOpen = enabled;
    if (enabled) exitFocus();
    outline.hidden = !enabled; document.querySelector('#project-navigation').hidden = enabled;
    for (const [id, selected] of [['projects-tab', !enabled], ['outline-tab', enabled]]) { const tab = document.querySelector('#' + id); tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1; }
    document.querySelector('#outline-toggle').setAttribute('aria-pressed', String(enabled)); renderOutline();
  }
  document.querySelector('#outline-toggle').addEventListener('click', () => setOutline(!outlineOpen));
  document.querySelector('#outline-toggle').addEventListener('click',()=>document.dispatchEvent(new Event('open-navigation')));
  document.querySelector('#outline-tab').addEventListener('click', () => setOutline(true));
  document.querySelector('#projects-tab').addEventListener('click', () => setOutline(false));
  document.querySelector('.navigator-tabs').addEventListener('keydown', event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); setOutline(!outlineOpen); document.querySelector(outlineOpen ? '#outline-tab' : '#projects-tab').focus(); } });
  editor.on('transaction', ({ transaction }) => { syncSearch(); if (transaction.docChanged && outlineOpen) { clearTimeout(outlineTimer); outlineTimer = setTimeout(renderOutline, 140); } });
  editor.on('selectionUpdate', syncActiveHeading);
  document.addEventListener('keydown', event => {
    if(document.body.classList.contains('vault-locked') || document.querySelector('dialog[open]'))return;
    if (document.querySelector('dialog[open]')) return;
    const ctrl = event.ctrlKey || event.metaKey;
    if (ctrl && (event.code === 'KeyF' || event.key.toLowerCase() === 'f')) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.shiftKey && !quick) { exitFocus(); setOutline(false); showProjects(); } else openFind();
    } else if (event.key === 'Escape' && !findBar.hidden) { event.preventDefault(); event.stopImmediatePropagation(); closeFind(); }
    else if (event.key === 'F3' && available) { event.preventDefault(); event.stopImmediatePropagation(); if (findBar.hidden) openFind(); else go(event.shiftKey ? -1 : 1); }
  }, true);
  return {
    documentChanged(value) { available = value; document.querySelector('#outline-toggle').disabled = quick || !value; if (!value) { setOutline(false); findBar.hidden = true; input.value = ''; } if (!findBar.hidden) setQuery(); renderOutline(); },
    showProjects: () => setOutline(false),
    searchIsOpen: () => !findBar.hidden,
    openFind,
    closeFind,
  };
}

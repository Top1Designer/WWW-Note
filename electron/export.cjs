const {t,lt,locale}=require('./localization.cjs');
const crypto = require('node:crypto');
const {fonts}=require('./style-options.cjs');
function textStyle(attributes){const rules=[];if(Object.values(fonts).some(font=>font.family===attributes?.fontFamily))rules.push('font-family:'+attributes.fontFamily);if(/^(1[4-9]|2[0-6])px$/.test(attributes?.fontSize||''))rules.push('font-size:'+attributes.fontSize);return rules.join(';');}
function highlightStyle(attributes){return /^#[0-9a-f]{6}$/i.test(attributes?.color||'')?` style="background-color:${attributes.color}66;color:inherit"`:'';}
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const escapeMd = value => String(value ?? '').replace(/[\\`*_[\]<>#]/g, '\\$&');
const safeLink = value => /^(https?:|mailto:)/i.test(value || '') ? value : null;
const level = value => Math.max(1, Math.min(6, Number(value) || 1));

function collectExport(store, request) {
  if (!request || !['document', 'folder'].includes(request.scope)) throw new Error(t('Выберите документ или папку.'));
  if (request.scope === 'document') {
    const document = store.getNote(request.id); if (document.deleted) throw new Error(t('Сначала восстановите документ из корзины.'));
    return { title: document.title || t('Без названия'), scope: 'document', entries: [{ kind: 'document', depth: 0, ...document }] };
  }
  const state = store.snapshot(), root = state.folders.find(folder => folder.id === request.id && !folder.deleted);
  if (!root) throw new Error(t('Папка не найдена.'));
  function walk(parentId, depth) {
    const entries = [];
    const children = [...state.folders.map(node => ({ ...node, kind: 'folder' })), ...state.notes.map(node => ({ ...node, kind: 'document' }))].filter(node => node.parentId === parentId && !node.deleted).sort((a, b) => a.order - b.order);
    for (const node of children) {
      if (node.kind === 'folder') { const nested = walk(node.id, depth + 1); if (nested.length) entries.push({ kind: 'folder', title: node.title, depth }, ...nested); }
      else entries.push({ kind: 'document', depth, ...store.getNote(node.id) });
    }
    return entries;
  }
  const entries = walk(root.id, 0); if (!entries.some(entry => entry.kind === 'document')) throw new Error(t('В папке нет документов для экспорта.'));
  return { title: root.title, scope: 'folder', entries };
}
function imageAsset(source) {
  const match = /^data:image\/(png|jpeg|gif|webp|bmp);base64,([A-Za-z0-9+/=]+)$/.exec(source || ''); if (!match) throw new Error(t('Не удалось прочитать изображение документа.'));
  const data = Buffer.from(match[2], 'base64'), extension = match[1] === 'jpeg' ? 'jpg' : match[1];
  return { name: 'image-' + crypto.createHash('sha256').update(data).digest('hex').slice(0, 16) + '.' + extension, data };
}
function textContent(node) { if (node.type === 'text') return node.text; if (node.type === 'hardBreak') return '\n'; return (node.content || []).map(textContent).join(''); }
function inlineMarkdown(node) {
  if (node.type === 'hardBreak') return '  \n';
  if (node.type !== 'text') return (node.content || []).map(inlineMarkdown).join('');
  const marks = node.marks || [];
  const leading = node.text.match(/^\s*/)[0], trailing = node.text.match(/\s*$/)[0];
  if (!node.text.trim()) return node.text;
  const core = node.text.slice(leading.length, node.text.length - trailing.length);
  const codeFence = '`'.repeat(Math.max(0, ...(core.match(/`+/g) || []).map(run => run.length)) + 1);
  const codePadding = core.startsWith('`') || core.endsWith('`') ? ' ' : '';
  let text = marks.some(mark => mark.type === 'code') ? codeFence + codePadding + core + codePadding + codeFence : escapeMd(core);
  for (const mark of marks) {
    if (mark.type === 'bold') text = '**' + text + '**';
    if (mark.type === 'italic') text = '*' + text + '*';
    if (mark.type === 'strike') text = '~~' + text + '~~';
    if (mark.type === 'underline') text = '<u>' + text + '</u>';
    if (mark.type === 'highlight') text = '<mark'+highlightStyle(mark.attrs)+'>' + text + '</mark>';
    if (mark.type === 'textStyle' && textStyle(mark.attrs)) text = '<span style="'+escapeHtml(textStyle(mark.attrs))+'">'+text+'</span>';
    if (mark.type === 'link' && safeLink(mark.attrs?.href)) text = '[' + text + '](' + mark.attrs.href.replace(/[()\s]/g, character => character === '(' ? '%28' : character === ')' ? '%29' : encodeURIComponent(character)) + ')';
  }
  return leading + text + trailing;
}
function markdownNode(node, offset, asset) {
  const children = () => (node.content || []).map(child => markdownNode(child, offset, asset)).join('');
  if (node.type === 'doc') return children();
  if (node.type === 'paragraph') return (node.content || []).map(inlineMarkdown).join('') + '\n\n';
  if (node.type === 'heading') return '#'.repeat(level(node.attrs?.level + offset)) + ' ' + (node.content || []).map(inlineMarkdown).join('') + '\n\n';
  if (node.type === 'horizontalRule') return '---\n\n';
  if (node.type === 'blockquote') return children().trimEnd().split('\n').map(line => '> ' + line).join('\n') + '\n\n';
  if (node.type === 'codeBlock') {
    const text = textContent(node), longest = Math.max(2, ...(text.match(/`+/g) || []).map(run => run.length)), fence = '`'.repeat(longest + 1);
    const language = /^[\w+-]{1,40}$/.test(node.attrs?.language || '') ? node.attrs.language : '';
    return fence + language + '\n' + text + '\n' + fence + '\n\n';
  }
  if (['bulletList', 'orderedList', 'taskList'].includes(node.type)) {
    return (node.content || []).map((item, index) => {
      const prefix = node.type === 'orderedList' ? `${(node.attrs?.start || 1) + index}. ` : node.type === 'taskList' ? `- [${item.attrs?.checked ? 'x' : ' '}] ` : '- ';
      return (item.content || []).map(child => markdownNode(child, offset, asset)).join('').trimEnd().split('\n').map((line, index) => (index ? ' '.repeat(prefix.length) : prefix) + line).join('\n');
    }).join('\n') + '\n\n';
  }
  if (node.type === 'image') return '![' + escapeMd(node.attrs?.alt || t('Изображение')) + '](' + asset(node.attrs.src) + ')\n\n';
  return children();
}
function toMarkdown(book, asset = source => source) {
  const entries = book.entries.map(entry => {
    const heading = book.scope === 'document' ? 1 : Math.min(6, entry.depth + 2);
    const title = '#'.repeat(heading) + ' ' + escapeMd(entry.title || t('Без названия')) + '\n\n';
    return title + (entry.kind === 'document' ? markdownNode(entry.doc, heading, asset) : '');
  });
  return (book.scope === 'folder' ? '# ' + escapeMd(book.title) + '\n\n' : '') + entries.join('\n').trimEnd() + '\n';
}
function plainNode(node, indent = '') {
  if (node.type === 'paragraph' || node.type === 'heading') return textContent(node) + '\n\n';
  if (node.type === 'codeBlock') return textContent(node) + '\n\n';
  if (node.type === 'horizontalRule') return '────────\n\n';
  if (node.type === 'image') return t('[Изображение') + (node.attrs?.alt ? ': ' + node.attrs.alt : '') + ']\n\n';
  if (['bulletList', 'orderedList', 'taskList'].includes(node.type)) return (node.content || []).map((item, index) => {
    const prefix = node.type === 'orderedList' ? `${(node.attrs?.start || 1) + index}. ` : node.type === 'taskList' ? `[${item.attrs?.checked ? 'x' : ' '}] ` : '• ';
    return indent + prefix + (item.content || []).map(child => plainNode(child, indent + '  ')).join('').trimEnd();
  }).join('\n') + '\n\n';
  return (node.content || []).map(child => plainNode(child, indent)).join('');
}
function toPlainText(book) { return (book.scope === 'folder' ? book.title + '\n\n' : '') + book.entries.map(entry => entry.title + '\n\n' + (entry.kind === 'document' ? plainNode(entry.doc) : '')).join('\n').trimEnd() + '\n'; }
function htmlNode(node, offset = 1) {
  const children = () => (node.content || []).map(child => htmlNode(child, offset)).join('');
  if (node.type === 'text') {
    let text = escapeHtml(node.text);
    for (const mark of node.marks || []) {
      const tag = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', code: 'code', highlight: 'mark' }[mark.type];
      if (tag) text = `<${tag}${mark.type==='highlight'?highlightStyle(mark.attrs):''}>${text}</${tag}>`;
      else if(mark.type==='textStyle'&&textStyle(mark.attrs))text=`<span style="${escapeHtml(textStyle(mark.attrs))}">${text}</span>`;
      else if (mark.type === 'link' && safeLink(mark.attrs?.href)) text = `<a href="${escapeHtml(mark.attrs.href)}">${text}</a>`;
    }
    return text;
  }
  if (node.type === 'paragraph') return '<p>' + (children() || '<br>') + '</p>';
  if (node.type === 'heading') { const h = level(Number(node.attrs?.level) + offset); return `<h${h}>${children()}</h${h}>`; }
  if (node.type === 'hardBreak') return '<br>';
  if (node.type === 'horizontalRule') return '<hr>';
  if (node.type === 'blockquote') return '<blockquote>' + children() + '</blockquote>';
  if (node.type === 'codeBlock') return '<pre><code>' + escapeHtml(textContent(node)) + '</code></pre>';
  if (node.type === 'image') { imageAsset(node.attrs?.src); return `<img src="${escapeHtml(node.attrs.src)}" alt="${escapeHtml(node.attrs.alt || '')}">`; }
  if (node.type === 'bulletList') return '<ul>' + children() + '</ul>';
  if (node.type === 'orderedList') return `<ol start="${Number(node.attrs?.start) || 1}">${children()}</ol>`;
  if (node.type === 'taskList') return '<ul class="tasks">' + children() + '</ul>';
  if (node.type === 'taskItem') return '<li>' + (node.attrs?.checked ? '☑ ' : '☐ ') + children() + '</li>';
  if (node.type === 'listItem') return '<li>' + children() + '</li>';
  return children();
}
function toPrintHtml(book) {
  let chapter = 0; const parts = [];
  const content = book.entries.map(entry => {
    if (entry.kind === 'folder') { parts.length = entry.depth; parts[entry.depth] = entry.title; return ''; }
    const breadcrumb = parts.slice(0, entry.depth).filter(Boolean).join(' / ');
    const typography=entry.typography,style=typography&&fonts[typography.font]&&Number.isInteger(typography.fontSize)&&typography.fontSize>=14&&typography.fontSize<=26?` style="${escapeHtml(textStyle({fontFamily:fonts[typography.font].family,fontSize:typography.fontSize+'px'}))}"`:'';
    return `<section class="chapter${chapter++ ? ' next-chapter' : ''}"${style}>${breadcrumb ? `<p class="chapter-path">${escapeHtml(breadcrumb)}</p>` : ''}<h1>${escapeHtml(entry.title || t('Без названия'))}</h1>${htmlNode(entry.doc)}</section>`;
  }).join('');
  return `<!doctype html><html lang="${locale().slice(0,2)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${escapeHtml(book.title)}</title><style>
@page{size:A4;margin:20mm 20mm 22mm}*{box-sizing:border-box}html{color-scheme:light}body{margin:0;color:#222;background:#fff;font:11.5pt/1.6 Georgia,'Times New Roman',serif;overflow-wrap:anywhere}h1,h2,h3,h4,h5,h6{line-height:1.3;break-after:avoid;page-break-after:avoid;font-weight:600}h1{font-size:23pt;margin:0 0 8mm}h2{font-size:17pt;margin:7mm 0 3mm}h3{font-size:14pt}p{margin:0 0 2mm;orphans:3;widows:3}img{display:block;max-width:100%;height:auto;max-height:225mm;object-fit:contain;margin:5mm auto;break-inside:avoid}blockquote{border-left:2px solid #888;margin:4mm 0;padding-left:5mm;color:#444}pre{font:9pt/1.5 Consolas,monospace;white-space:pre-wrap;background:#f3f3f3;padding:4mm;break-inside:auto}code{font-family:Consolas,monospace}ul,ol{padding-left:7mm;margin:2mm 0 4mm}li p{display:inline}a{color:inherit}hr{border:0;border-top:1px solid #aaa;margin:7mm 0}mark{background:#eee;color:inherit}.tasks{list-style:none;padding-left:2mm}.book-heading h1{font-size:29pt;margin:0 0 14mm}.part{margin-top:10mm}.next-chapter{break-before:page}.part{break-after:avoid}</style></head><body>${book.scope === 'folder' ? `<header class="book-heading"><h1>${escapeHtml(book.title)}</h1></header>` : ''}${content}</body></html>`;
}
module.exports = { collectExport, toMarkdown, toPlainText, toPrintHtml, imageAsset };

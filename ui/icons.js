import {t,lt,locale} from './localization.js';
import {
  createElement, FileText, Star, Archive, RotateCcw, Trash2, Search, Settings,
  Image as ImageIcon, List, ListOrdered, ListTodo, Quote, Undo2, Redo2, Code,
  Highlighter, Bold, Italic, Underline, Heading1, Heading2, Heading3,
  ChevronRight, ChevronDown, Folder, FolderOpen, FolderPlus, Ellipsis,
  Plus, Minus, Square, X, Maximize2, Minimize2, ListTree, Download,
  ALargeSmall, ArrowUp, ArrowDown, ExternalLink, Pencil, FilePlus, LockKeyhole, Lock, HardDrive, Power, LogOut, Copy, Link, Check, SunMoon,
} from 'lucide';

// Import only the icons used by the app; every surface shares these defaults.
const icons = {
  note: FileText, star: Star, archive: Archive, restore: RotateCcw, trash: Trash2,
  search: Search, settings: Settings, image: ImageIcon, bullet: List,
  ordered: ListOrdered, task: ListTodo, quote: Quote, undo: Undo2, redo: Redo2,
  code: Code, highlight: Highlighter, bold: Bold, italic: Italic, underline: Underline,
  heading1: Heading1, heading2: Heading2, heading3: Heading3,
  chevronRight: ChevronRight, chevronDown: ChevronDown, folder: Folder,
  folderOpen: FolderOpen, folderPlus: FolderPlus, more: Ellipsis, plus: Plus,
  minimize: Minus, maximize: Square, close: X, focus: Maximize2, focusExit: Minimize2,
  outline: ListTree, export: Download, typography: ALargeSmall,
  arrowUp: ArrowUp, arrowDown: ArrowDown, external: ExternalLink,
  rename: Pencil, newDocument: FilePlus, lock: LockKeyhole, lockSimple: Lock, hardDrive: HardDrive, power: Power, logOut: LogOut, restoreWindow: Copy, link: Link, check: Check, appearance: SunMoon,
};
export function createIcon(name, size = 16) {
  if (!icons[name]) throw new Error(t('Неизвестная иконка: ') + name);
  return createElement(icons[name], { width: size, height: size, 'stroke-width': 1.5, class: 'lucide-icon', 'data-icon': name, 'aria-hidden': 'true', focusable: 'false' });
}
export const icon = (name, size = 16) => createIcon(name, size).outerHTML;
export function mountStaticIcons(root = document) {
  for (const element of root.querySelectorAll('[data-ui-icon]')) element.replaceChildren(createIcon(element.dataset.uiIcon, Number(element.dataset.iconSize) || 16));
}

import localization from '../electron/localization.cjs';
export const { t, lt, locale } = localization;
const boot = window.fiesta.bootAppearance;
localization.setLanguage(boot.resolvedLanguage || localization.resolveLanguage(boot.language, navigator.language));
document.documentElement.lang = locale().slice(0, 2);

// Run once, before the editor loads any user documents. Dynamic app strings use t/lt.
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
const nodes = [];
while (walker.nextNode()) nodes.push(walker.currentNode);
for (const node of nodes) {
  if (!node.parentElement.closest('script,style')) node.nodeValue = t(node.nodeValue);
}
for (const node of document.querySelectorAll('[title],[aria-label],[placeholder],[label]')) {
  for (const name of ['title', 'aria-label', 'placeholder', 'label']) {
    if (node.hasAttribute(name)) node.setAttribute(name, t(node.getAttribute(name)));
  }
}

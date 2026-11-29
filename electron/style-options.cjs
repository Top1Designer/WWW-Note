const {t,lt,locale}=require('./localization.cjs');
const fonts = {
  sans: { label: 'Segoe UI', family: '"Segoe UI", sans-serif', group: t('Гротески') },
  arial: { label: 'Arial', family: 'Arial, sans-serif', group: t('Гротески') },
  tahoma: { label: 'Tahoma', family: 'Tahoma, sans-serif', group: t('Гротески') },
  serif: { label: 'Georgia', family: 'Georgia, serif', group: t('Книжные') },
  cambria: { label: 'Cambria', family: 'Cambria, Georgia, serif', group: t('Книжные') },
  constantia: { label: 'Constantia', family: 'Constantia, Georgia, serif', group: t('Книжные') },
  mono: { label: 'Consolas', family: 'Consolas, monospace', group: t('Моноширинные') },
  cascadia: { label: 'Cascadia Code', family: '"Cascadia Code", Consolas, monospace', group: t('Моноширинные') },
  courier: { label: 'Courier New', family: '"Courier New", monospace', group: t('Моноширинные') },
};
const colors = [ [t('Мёд'),'#C7AC70'], [t('Шалфей'),'#88A38D'], [t('Лёд'),'#7FADC1'], [t('Лаванда'),'#AB9AC7'], [t('Роза'),'#C595A4'], [t('Персик'),'#C49A7D'] ];
const lightColors=['#F5DB8A','#BBDCC6','#BEDDEB','#D9CEEB','#ECCDD5','#F1CFB8'];
function validateTypography(value) {
  if (value === null) return null;
  if (!value || !fonts[value.font] || !Number.isInteger(value.fontSize) || value.fontSize < 14 || value.fontSize > 26) throw new Error(t('Некорректные настройки текста.'));
  if(value.lineHeight!==undefined && (!Number.isFinite(value.lineHeight)||value.lineHeight<1.4||value.lineHeight>2))throw new Error(t('Межстрочный интервал должен быть от 1.4 до 2.'));
  return { font: value.font, fontSize: value.fontSize,...value.lineHeight!==undefined?{lineHeight:value.lineHeight}:{} };
}
module.exports = { fonts, colors, lightColors, validateTypography };

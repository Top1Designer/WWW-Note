const fonts = {
  sans: { label: 'Segoe UI', family: '"Segoe UI", sans-serif', group: 'Гротески' },
  arial: { label: 'Arial', family: 'Arial, sans-serif', group: 'Гротески' },
  tahoma: { label: 'Tahoma', family: 'Tahoma, sans-serif', group: 'Гротески' },
  serif: { label: 'Georgia', family: 'Georgia, serif', group: 'Книжные' },
  cambria: { label: 'Cambria', family: 'Cambria, Georgia, serif', group: 'Книжные' },
  constantia: { label: 'Constantia', family: 'Constantia, Georgia, serif', group: 'Книжные' },
  mono: { label: 'Consolas', family: 'Consolas, monospace', group: 'Моноширинные' },
  cascadia: { label: 'Cascadia Code', family: '"Cascadia Code", Consolas, monospace', group: 'Моноширинные' },
  courier: { label: 'Courier New', family: '"Courier New", monospace', group: 'Моноширинные' },
};
const colors = [ ['Мёд','#C7AC70'], ['Шалфей','#88A38D'], ['Лёд','#7FADC1'], ['Лаванда','#AB9AC7'], ['Роза','#C595A4'], ['Персик','#C49A7D'] ];
const lightColors=['#F5DB8A','#BBDCC6','#BEDDEB','#D9CEEB','#ECCDD5','#F1CFB8'];
function validateTypography(value) {
  if (value === null) return null;
  if (!value || !fonts[value.font] || !Number.isInteger(value.fontSize) || value.fontSize < 14 || value.fontSize > 26) throw new Error('Некорректные настройки текста.');
  if(value.lineHeight!==undefined && (!Number.isFinite(value.lineHeight)||value.lineHeight<1.4||value.lineHeight>2))throw new Error('Межстрочный интервал должен быть от 1.4 до 2.');
  return { font: value.font, fontSize: value.fontSize,...value.lineHeight!==undefined?{lineHeight:value.lineHeight}:{} };
}
module.exports = { fonts, colors, lightColors, validateTypography };

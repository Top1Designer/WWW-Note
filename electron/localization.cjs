const english = require('../locales/en.json');
let language = 'ru';
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const phrases = new RegExp(Object.keys(english).sort((a, b) => b.length - a.length).map(escape).join('|'), 'g');

function resolveLanguage(preference = 'auto', system = 'en') {
  if (preference === 'en' || preference === 'ru') return preference;
  return String(system).toLowerCase().startsWith('ru') ? 'ru' : 'en';
}
function setLanguage(value) { language = resolveLanguage(value); return language; }
function locale() { return language === 'en' ? 'en-US' : 'ru-RU'; }

// Translate only static application strings. Never pass document content or user input here.
function t(source) {
  if (language !== 'en') return source;
  return Object.hasOwn(english, source) ? english[source] : source.replace(phrases, phrase => english[phrase]);
}
// Translate static template segments; interpolate user values unchanged.
function lt(strings, ...values) {
  return strings.map((part, i) => t(part) + (i < values.length ? String(values[i]) : '')).join('');
}
module.exports = { t, lt, locale, setLanguage, resolveLanguage };

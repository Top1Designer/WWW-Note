const words = new Intl.Segmenter('ru', { granularity: 'word' });
const characters = new Intl.Segmenter('ru', { granularity: 'grapheme' });
function countStatistics(text = '') {
  let wordCount = 0, characterCount = 0;
  for (const segment of words.segment(text)) if (segment.isWordLike) wordCount++;
  for (const _segment of characters.segment(text)) characterCount++;
  return { words: wordCount, characters: characterCount, readingMinutes: Math.ceil(wordCount / 200) };
}
module.exports = { countStatistics };

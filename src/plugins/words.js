// A plugin's words by language (docs/plugins.md, Words by language): read by readWords (in manifest.js, beside
// plainText, so the plugin list's Node script reads a manifest without the app's i18n), and shown by shownWords.
import { locale } from '@/i18n';

export { readWords, firstWords, WORDS_LEVEL } from './manifest.js';

// The string to show of words (a string, or readWords' object of language tags): the language's own tag, else one
// whose primary subtag is the language's, else the first (the fallback). It reads locale.value, so a computed or a
// render that shows words runs again when the language changes. Anything that isn't an object is given back as it is
// (a string, or nothing, for a caller's ??).
export function shownWords(words, language = locale.value) {
  if (words === null || typeof words !== 'object') return words;
  const tags = Object.keys(words), wanted = String(language).toLowerCase(), primary = wanted.split('-')[0];
  const tag = tags.find((each) => each.toLowerCase() === wanted) ?? tags.find((each) => each.toLowerCase().split('-')[0] === primary) ?? tags[0];
  return words[tag];
}

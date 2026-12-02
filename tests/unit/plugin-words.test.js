// A plugin's words by language (docs/plugins.md, Words by language): read by readWords, shown by shownWords.
import { afterEach, expect, test } from 'vitest';
import { readWords, shownWords } from '@/plugins/words';
import { locale } from '@/i18n';

afterEach(() => { locale.value = 'en'; });

const read = (value, level = 3) => readWords(value, { most: 40, level });

test('the language\'s own words, else its primary language\'s, else the first', () => {
  const words = read({ en: 'Smear', fr: 'Étaler' });
  expect(Object.isFrozen(words)).toBe(true);
  expect(shownWords(words, 'fr')).toBe('Étaler');
  expect(shownWords(words, 'fr-CA')).toBe('Étaler');
  expect(shownWords(words, 'de')).toBe('Smear');
  expect(shownWords(read({ fr: 'Étaler', 'fr-CA': 'Étendre', en: 'Smear' }), 'fr-CA')).toBe('Étendre'); // the exact tag first
  expect(shownWords(read({ 'pt-BR': 'Borrar', en: 'Smear' }), 'pt')).toBe('Borrar');
  expect(shownWords('Smear', 'fr')).toBe('Smear');
  locale.value = 'fr';
  expect(shownWords(words)).toBe('Étaler'); // the app's language when none is given
});

test('a string is words at any level; an object only at level 3', () => {
  expect(read('Smear', 1)).toBe('Smear');
  expect(read({ en: 'Smear' }, 2)).toBe(null);
  expect(read({ en: 'Smear' }, 3)).toEqual({ en: 'Smear' });
});

test('a bad tag, no tags, 21 of them, and a string that isn\'t the field\'s are refused', () => {
  for (const tag of ['EN', 'e', 'english', 'en_US', 'en-', 'en-x', '__proto__', '']) expect([tag, read({ [tag]: 'Smear' })]).toEqual([tag, null]);
  expect(read({ en: 'Smear', 'zh-Hant': '塗抹', 'en-US': 'Smear' })).not.toBe(null);
  expect(read({})).toBe(null);
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`x${String.fromCharCode(97 + Math.floor(i / 26))}${String.fromCharCode(97 + (i % 26))}`, 'Smear']));
  expect(read(many(20))).not.toBe(null);
  expect(read(many(21))).toBe(null);
  expect(read({ en: 'Smear', fr: 'Éta\nler' })).toBe(null); // a line break
  expect(read({ en: 'Smear', fr: '' })).toBe(null);
  expect(read({ en: 'Smear', fr: 'x'.repeat(41) })).toBe(null); // the field's length
  expect(read({ en: 'Smear', fr: 3 })).toBe(null);
  expect(read(['Smear'])).toBe(null);
  expect(readWords({ en: 'a\nb' }, { most: 40, lines: true, level: 3 })).toEqual({ en: 'a\nb' }); // a field with lines
});

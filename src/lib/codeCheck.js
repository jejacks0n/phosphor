// The one check every way a record's text gets into a drawing goes through, made without a plugin, so a drawing opened
// with its format off or missing keeps its codes: a record's text cut into its codes (recordParts), each @-code a whole
// one of at most MOST_AT_TEXT characters, and its Ctrl-A ones a run in caret notation (src/lib/codes.js), each one's
// bytes written back as the same text, a back-quote only last, as the reader joins them (Terminal.codes), within
// MOST_CODE_TEXT. Whether a format keeps each code is asked only of one a person types (plugins/formats.js: typedCodeOk).
import { MOST_AT_TEXT } from './atCodes.js';
import { recordParts } from './codeLayout.js';
import { MOST_CODE_TEXT, MOST_CODES_JSON, bytesOfCaret, caretOf, codeEntrySize, codesSize, placeKey, splitCodes } from './codes.js';

const BACK_QUOTE = 0x60;
// The characters an @-code may hold, those the reader takes in one (ArtFile's atToken): ! to ~, so a writer never copies
// a control or a character past ASCII into a file.
const AT_CHARS = /^[\x21-\x7e]+$/;

// A run of Ctrl-A codes in caret notation that reads back as itself, a back-quote only last.
function goodRun(text) {
  const bytes = bytesOfCaret(text), parts = bytes && splitCodes(bytes);
  return !!parts && parts.map(caretOf).join('') === text && parts.every((part, i) => part[1] !== BACK_QUOTE || i === parts.length - 1);
}

export function goodCodeText(text) {
  if (typeof text !== 'string' || !text.length || text.length > MOST_CODE_TEXT) return false;
  const parts = recordParts(text);
  if (!parts?.length || parts.some(({ kind, text: part }) => kind === 'at' && (part.length > MOST_AT_TEXT || !AT_CHARS.test(part)))) return false;
  const run = parts.filter(({ kind }) => kind === 'ctrlA').map((part) => part.text).join('');
  return !run || goodRun(run);
}

// Whether a key is a place as placeKey writes it, so no two keys name one place.
const isPlace = (key) => /^\d+,\d+$/.test(key) && placeKey(...key.split(',').map(Number)) === key;

// A map from outside (a file, a room, the browser's storage) as a drawing may hold it: places as placeKey writes them
// and good records, each a frozen { text } alone. Entries are taken in the map's order, and one that would take its
// JSON past MOST_CODES_JSON is left out as the reader leaves it out, the ones after it still taken.
export function cleanCodes(value) {
  const clean = {};
  if (value === null || typeof value !== 'object') return clean;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return clean;
  let size = codesSize(clean); // the map's JSON, as it grows
  for (const [key, record] of Object.entries(value)) {
    if (!isPlace(key) || record === null || typeof record !== 'object' || !goodCodeText(record.text)) continue;
    const entry = codeEntrySize(key, record.text);
    if (size + entry > MOST_CODES_JSON) continue;
    size += entry;
    clean[key] = Object.freeze({ text: record.text });
  }
  return clean;
}

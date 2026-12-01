// Opening a file with a plugin's format (docs/plugins.md, Writing a format): the formats on offer, the extensions they
// add to what Phosphor opens, which one claims a file, and the file read through it. A refusal is the format's words; a
// call that throws or answers badly is the plugin's failure, said in Phosphor's words and kept on its row; Phosphor's
// own errors (too big, empty) stay its own, whichever call they came out of. Every claims and every read runs under the
// hang mark. Nothing here gates formats in a room: a file is read in this browser, into ordinary cells.
import { ART_EXTENSIONS, extensionOf, isArtFile, readArtFile } from '@/lib/ArtFile';
import { FormatError, fail, isAppError } from '@/lib/Terminal';
import { isXBin } from '@/lib/XBinFile';
import { allOf, registeredHash } from '@/plugins/solvers';
import { beginRun, endRun } from '@/plugins/hangMark';
import { plainText } from '@/plugins/manifest';
import { failedWords } from '@/tools/pluginTool';
import { usePluginStore } from '@/store/PluginStore';
import { toast } from '@/composables/useToast';
import { locale, t } from '@/i18n';

const MOST_WORDS = 300; // a refusal's words, as long as a note may be

// The formats of the plugins that are on (none with plugins off), [[ref, pluginId, def, hash]], in the Plugins dialog's
// order and then each script's. plugins is the plugin store: its formats slice is read first, so a computed over this
// runs again when the scripts' parts change.
export function offeredFormats(plugins) {
  const slice = plugins.formats;
  if (plugins.off) return [];
  return plugins.plugins.filter(({ enabled }) => enabled).flatMap(({ id }) => allOf('formats')
    .filter(([ref, pluginId]) => pluginId === id && slice[ref])
    .map(([ref, pluginId, def]) => [ref, pluginId, def, registeredHash(pluginId)]));
}

// The extensions Phosphor opens as art: its own and those of every format on offer that reads, each once.
export const openableExtensions = (plugins) =>
  [...new Set([...ART_EXTENSIONS, ...offeredFormats(plugins).flatMap(([, , def]) => (def.read ? def.extensions : []))])];

// plugins: the plugin store, taken by a caller before any await (after one, the active Pinia may be another's in tests).
export const isOpenableArt = (name, plugins = usePluginStore()) => isArtFile(name) || openableExtensions(plugins).includes(extensionOf(name));

// A plugin's call failed: its words (the locale's key, given the format's and the file's names and the error's message,
// FormatError's said as the field Phosphor found wrong) on its row; returned for the caller to say.
function failed(plugins, key, pluginId, def, name, error) {
  const reason = error instanceof FormatError ? t('plugins.errors.scriptShape', { field: error.field }) : error;
  const words = failedWords(key, def.name, reason, { file: name });
  plugins.problems[pluginId] = words;
  return words;
}

// Which format reads a file: { ref, pluginId, def, hash }, { refused: words }, or null for none (Phosphor's own way, or
// can't open). The formats that read and list its extension are asked in offeredFormats' order. On an extension Phosphor
// reads itself only a claims that says yes takes it; on another, a format without claims does too. A claims that throws
// or answers badly is said and kept on its plugin's row, and the next format is asked.
export function chooseFormat(bytes, name, plugins) {
  const extension = extensionOf(name), own = ART_EXTENSIONS.includes(extension);
  for (const [ref, pluginId, def, hash] of offeredFormats(plugins)) {
    if (!def.read || !def.extensions.includes(extension)) continue;
    const chosen = { ref, pluginId, def, hash };
    if (!def.claims) {
      if (own) continue; // refused when its script was read; never Phosphor's own files
      return chosen;
    }
    const { claims } = def;
    const mark = beginRun(pluginId);
    let answer;
    try {
      answer = claims(Object.freeze({ bytes: bytes.slice(), name, extension, language: locale.value }));
      if (answer !== true && answer !== false && !(plainText(answer) && answer !== '' && answer.length <= MOST_WORDS)) throw new FormatError('claims');
    } catch (error) {
      toast(failed(plugins, 'plugins.errors.formatClaim', pluginId, def, name, error));
      continue;
    } finally {
      endRun(mark);
    }
    if (answer === true) return chosen;
    if (answer !== false) return { refused: answer };
  }
  return null;
}

// A file (a File or Blob with a name) read as art, once the plugins' first load is done: through the format that claims
// it, else as Phosphor reads it, else "can't open". knownBlocks as readArtFile's; plugins as isOpenableArt's. Throws an error with its userMessage
// for a refusal, Phosphor's own errors, and a plugin's failure (kept on its row too). An XBin's bytes are its own reader's
// whatever the name, so no format is asked.
export async function readArt(file, knownBlocks, plugins = usePluginStore()) {
  await plugins.ready();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chosen = isXBin(bytes) ? null : chooseFormat(bytes, file.name, plugins);
  if (chosen?.refused) fail(chosen.refused);
  if (!chosen) {
    if (!isArtFile(file.name)) fail(t('actions.cantOpen', { name: file.name }));
    return readArtFile(bytes, file.name, knownBlocks); // Phosphor's own reading: the built-in Ctrl-A asked, as always
  }
  const mark = beginRun(chosen.pluginId);
  try {
    return readArtFile(bytes, file.name, knownBlocks, chosen.def);
  } catch (error) {
    if (isAppError(error)) throw error;
    const words = failed(plugins, 'plugins.errors.formatRead', chosen.pluginId, chosen.def, file.name, error);
    throw Object.assign(new Error(words), { userMessage: words });
  } finally {
    endRun(mark);
  }
}

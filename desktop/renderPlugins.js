// The plugins a render run was told of by path (--plugins): a .zip, a lone manifest, a plugin folder or a folder of
// plugins, read from disk into what the page's plugin reader takes. The page does the reading and the checking; this
// only fetches the bytes, and says which entry it couldn't.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const MANIFEST = 'phosphor-plugin.json';
const bytesOf = async (file) => new Uint8Array(await readFile(file));

// A plugin folder's manifest and the script it names. A manifest that won't parse, or a script that isn't there, is
// sent alone, and the page says what's wrong.
async function folderFiles(dir) {
  const files = [{ path: MANIFEST, bytes: await bytesOf(path.join(dir, MANIFEST)) }];
  try {
    const script = JSON.parse(new TextDecoder().decode(files[0].bytes)).script;
    // A script outside the plugin's folder (absolute or with a .. in it) isn't read: the page says what's wrong.
    if (typeof script === 'string' && script && !path.isAbsolute(script) && !script.split(/[\\/]/).includes('..')) files.push({ path: script, bytes: await bytesOf(path.join(dir, script)) });
  } catch { /* the page reads the manifest and says */ }
  return files;
}

const fileSource = async (entry, file) => {
  const name = path.basename(file);
  return /\.zip$/i.test(file) ? { entry, zip: { name, bytes: await bytesOf(file) } } : { entry, manifest: { name, bytes: await bytesOf(file) } };
};

const isFolder = async (p) => stat(p).then((s) => s.isDirectory(), () => false);
const hasManifest = (dir) => stat(path.join(dir, MANIFEST)).then((s) => s.isFile(), () => false);

async function readEntry({ entry, path: p }) {
  let info;
  try { info = await stat(p); } catch { throw new Error(`No plugin at ${entry}`); }
  if (info.isFile()) {
    if (!/\.(zip|json)$/i.test(p)) throw new Error(`"${entry}" is not a plugin: a .zip, a phosphor-plugin.json or a folder`);
    return [await fileSource(entry, p)];
  }
  if (await hasManifest(p)) return [{ entry, files: await folderFiles(p) }];
  const found = [];
  for (const name of (await readdir(p)).filter((n) => !n.startsWith('.')).sort()) {
    const sub = path.join(p, name), inner = `${entry.replace(/[\\/]$/, '')}/${name}`;   // a failure inside names the file or folder, not the whole folder
    if (/\.zip$/i.test(name)) found.push(await fileSource(inner, sub));
    else if (await isFolder(sub) && await hasManifest(sub)) found.push({ entry: inner, files: await folderFiles(sub) });
  }
  if (!found.length) throw new Error(`${entry} has no plugin in it`);
  return found;
}

// The entries read in order: an { id } as it is, a path as one source, or for a folder of plugins one for each.
export async function readPluginSources(entries) {
  const sources = [];
  for (const e of entries) sources.push(...(e.path === undefined ? [e] : await readEntry(e)));
  return sources;
}

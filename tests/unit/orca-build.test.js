// The Orca build's own rewrites (vite.config.js, docs/orca.md): the layout's breakpoint as a phone's at any width, the
// page without the guard that hides a framed one, and the plugins it ships.
import { test, expect } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { phoneMedia, orcaPage, orcaPlugins } from '../../vite.config.js';
import { sha256 } from '../../src/plugins/hash.js';

test('the layout\'s breakpoint always holds as a phone\'s, other widths stay, and a form of it the build doesn\'t know fails it', () => {
  expect(phoneMedia('(max-width: 768px)')).toBe('all');
  expect(phoneMedia('(min-width: 769px)')).toBe('not all');
  expect(phoneMedia('(any-pointer: fine) and (min-width: 769px)')).toBe('not all');
  expect(phoneMedia('(max-width: 700px)')).toBe('(max-width: 700px)');   // a dialog's
  expect(phoneMedia('(hover: hover)')).toBe('(hover: hover)');
  expect(() => phoneMedia('(max-width: 768px) and (pointer: coarse)')).toThrow(/PHONE_MEDIA/);
  expect(() => phoneMedia('(width <= 768px)')).toThrow(/PHONE_MEDIA/);
});

test('the page loses the guard that hides it when framed, and nothing else; a page without it fails the build', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const page = orcaPage(html);
  expect(page).not.toContain('window.top !== window.self');
  expect(html.length - page.length).toBe("if (window.top !== window.self) document.documentElement.style.display = 'none';".length);
  expect(() => orcaPage('<html></html>')).toThrow(/frame guard/);
});

test('a shipped plugin is its manifest and script in the page, and its script a file named for its hash; a folder without a manifest fails the build', async () => {
  const folder = (files) => {
    const at = mkdtempSync(join(tmpdir(), 'orca-plugin-'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(at, name), text);
    return at;
  };
  const script = 'export default { name: "é" };\n', manifest = JSON.stringify({ id: 'jane.marks', script: 'marks.js' });
  const plugin = orcaPlugins([folder({ 'phosphor-plugin.json': manifest, 'marks.js': script }), folder({ 'phosphor-plugin.json': '{"id":"jane.theme"}' })].join(delimiter));
  const id = plugin.resolveId('virtual:orca-plugins');
  expect(plugin.load(id)).toBe(`export default ${JSON.stringify([{ manifest, script }, { manifest: '{"id":"jane.theme"}', script: null }])};`);
  const emitted = [];
  plugin.generateBundle.call({ emitFile: (file) => emitted.push(file) });
  expect(emitted).toEqual([{ type: 'asset', fileName: `plugins/${await sha256(script)}.js`, source: script }]);   // as importScript names it

  expect(orcaPlugins().load(id)).toBe('export default [];');
  const empty = folder({});
  expect(() => orcaPlugins(empty)).toThrow(`PHOSPHOR_ORCA_PLUGINS names ${empty}, which has no phosphor-plugin.json.`);
});

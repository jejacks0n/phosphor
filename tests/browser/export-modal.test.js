import { test, expect, vi, afterEach } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createApp, nextTick } from 'vue';
import { i18n, t } from '@/i18n';
import { createTestApp, settle, PATIENT } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import ExportModal from '@/components/ExportModal.vue';
import { readArtFile } from '@/lib/ArtFile';

// The Synchronet plugin's format, when a test put it on (synchronet()): dropped after it, as the registry outlives a Pinia.
let synchronetOn = null;
afterEach(() => {
  if (synchronetOn) usePluginStore(synchronetOn).dropScript(SYNCHRONET);
  synchronetOn = null;
  vi.restoreAllMocks();
});

// With the test's pinia, kept by drawing() before any await: a late action of the test before makes its own pinia the
// active one again, so the active pinia at mount time may hand the modal that test's stores.
let testPinia = null;
function mountModal(pinia = testPinia) {
  const closed = vi.fn();
  const app = createApp(ExportModal, { onClose: closed }).use(i18n).use(pinia);
  app.mount(document.createElement('div'));
  return { closed, unmount: () => app.unmount() };
}

async function drawing() {
  const { project, workspace, pinia } = await createTestApp();
  testPinia = pinia;
  await project.setBlankCanvas({ withLayer: true, cols: 6, rows: 4 });
  project.typeAt(1, 0, 'A', { fg: '#ffee00', bg: '#0044aa' });
  project.commitEdit();
  return { project, workspace, pinia };
}

test('opens with ANS selected by default on a still drawing', async () => {
  await drawing();
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    expect(modal).toBeTruthy();
    const selected = modal.querySelector('.format-btn.selected');
    expect(selected.textContent).toContain('ANS');
    expect(selected.textContent).toContain('.ans');
  } finally {
    unmount();
  }
});

test('a Monochrome ASCII drawing opens with ASCII selected, and says under an ANSI format that text holds all of it', async () => {
  const { project } = await drawing();
  project.renderStyle = 'ascii';
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog'), pick = (name) => [...modal.querySelectorAll('.format-btn')].find((b) => b.querySelector('.format-name').textContent === name).click();
    expect(modal.querySelector('.format-btn.selected').textContent).toContain('ASCII');
    expect(modal.querySelector('.format-btn.selected').textContent).toContain('.txt');
    expect(modal.querySelector('.note.style-fit')).toBeNull(); // the format that fits: nothing to say
    expect(modal.textContent).not.toContain('SAUCE'); // plain text has no record
    for (const name of ['ANS', 'UTF-8 ANS', 'XBin']) {
      pick(name);
      await nextTick();
      expect(modal.querySelector('.note.style-fit').textContent).toBe('This drawing is Monochrome ASCII, white characters on black: ASCII (.txt) holds all of it as plain text.');
    }
    pick('PNG');
    await nextTick();
    expect(modal.querySelector('.note.style-fit')).toBeNull();
  } finally {
    unmount();
  }
});

test('ASCII picked for a drawing with colors says they aren\'t kept, and exports .txt', async () => {
  for (const style of ['ansi', 'colorAscii']) {
    const { project } = await drawing();
    project.renderStyle = style;
    const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
    const { closed, unmount } = mountModal();
    try {
      const modal = document.querySelector('.modal-dialog');
      expect(modal.querySelector('.format-btn.selected').textContent).toContain('.ans'); // colors: an ANSI file first
      expect(modal.querySelector('.note.style-fit')).toBeNull();
      [...modal.querySelectorAll('.format-btn')].find((b) => b.querySelector('.format-name').textContent === 'ASCII').click();
      await nextTick();
      expect(modal.querySelector('.note.style-fit').textContent).toBe(t('export.modal.textDropsColors'));
      modal.querySelector('form.foot').requestSubmit();
      await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
      expect(exported).toHaveBeenLastCalledWith('txt', expect.objectContaining({ filename: expect.any(String) }));
    } finally {
      unmount();
    }
  }
});

test('clicking another format selects it', async () => {
  await drawing();
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const buttons = [...modal.querySelectorAll('.format-btn:not(:disabled)')];
    const pngBtn = buttons.find((b) => b.textContent.includes('PNG'));
    pngBtn.click();
    await nextTick();
    expect(pngBtn.classList.contains('selected')).toBe(true);
    expect(modal.querySelector('.format-btn.selected').textContent).toContain('PNG');
  } finally {
    unmount();
  }
});

test('Up and Down move between the formats, not on to the animated ones a still drawing can\'t use; the file name keeps its arrows', async () => {
  await drawing();
  const { unmount } = mountModal();
  const press = (key) => !document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  try {
    const modal = document.querySelector('.modal-dialog');
    const formats = [...modal.querySelectorAll('.format-btn:not(:disabled)')];
    formats[0].focus();
    formats.slice(1).forEach((format) => {
      expect(press('ArrowDown')).toBe(true);
      expect(document.activeElement).toBe(format);
    });
    press('ArrowDown'); // the last a still drawing has
    expect(document.activeElement).toBe(formats.at(-1));
    press('ArrowUp');
    expect(document.activeElement).toBe(formats.at(-2));
    expect(modal.querySelector('.format-btn.selected')).toBe(formats[0]); // focus moved; Enter or Space picks

    modal.querySelector('input.filename-input').focus();
    expect(press('ArrowDown')).toBe(false);
  } finally {
    unmount();
  }
});

test('animated formats are disabled on a still drawing', async () => {
  await drawing();
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const disabled = [...modal.querySelectorAll('.format-btn:disabled')];
    expect(disabled.length).toBe(5); // gif, video, ansimation, utf8ansimation, cast
  } finally {
    unmount();
  }
});

test('export button calls exportFile with the right ext and closes', async () => {
  const { project } = await drawing();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    modal.querySelector('button.primary').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith('ans', expect.objectContaining({ smooth: expect.any(Boolean) }));
  } finally {
    unmount();
  }
});

test('a GIF shows a progress bar of the frames written while it exports, and an ANSI format none', async () => {
  const { project } = await drawing();
  project.animate = true;
  project.addFrame('blank');
  await settle(project);
  let tell, finish;
  vi.spyOn(project, 'exportAnimation').mockImplementation((format, { progress }) => { tell = progress; return new Promise((resolve) => { finish = resolve; }); });
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    expect(modal.querySelector('.format-btn.selected').textContent).toContain('GIF');
    expect(modal.querySelector('progress')).toBeNull();
    modal.querySelector('button.primary').click();
    await nextTick();
    expect(modal.querySelector('progress').value).toBe(0);
    tell(0.5);
    await nextTick();
    expect(modal.querySelector('progress').value).toBe(0.5);
    expect(modal.querySelector('progress').getAttribute('aria-label')).toBe('Exporting…');
    finish();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
  } finally {
    unmount();
  }
  vi.spyOn(project, 'exportAnimation').mockResolvedValue();
  const again = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Cast');
    modal.querySelector('button.primary').click();
    await nextTick();
    expect(modal.querySelector('progress')).toBeNull();
  } finally {
    again.unmount();
  }
});

test('Video is offered where the browser encodes video, with a progress bar as it exports; elsewhere it isn\'t', async () => {
  const { project } = await drawing();
  project.animate = true;
  project.addFrame('blank');
  await settle(project);
  let tell, finish;
  const exported = vi.spyOn(project, 'exportAnimation').mockImplementation((format, { progress }) => { tell = progress; return new Promise((resolve) => { finish = resolve; }); });
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Video');
    expect(modal.querySelector('.filename-ext').textContent).toBe('.mp4');
    modal.querySelector('button.primary').click();
    await nextTick();
    expect(exported.mock.calls[0][0]).toBe('mp4');
    tell(0.5);
    await nextTick();
    expect(modal.querySelector('progress').value).toBe(0.5);
    finish();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
  } finally {
    unmount();
  }
  vi.stubGlobal('VideoEncoder', undefined);
  const without = mountModal();
  try {
    const names = [...document.querySelectorAll('.modal-dialog .format-name')].map((el) => el.textContent);
    expect(names).toContain('GIF');
    expect(names).not.toContain('Video');
  } finally {
    without.unmount();
    vi.unstubAllGlobals();
  }
});

test('Enter in the file name exports, as it saves in Save project', async () => {
  const { project } = await drawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const name = document.querySelector('.modal-dialog input.filename-input');
    name.focus();
    await userEvent.keyboard('{Enter}');
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledTimes(1);
    expect(exported).toHaveBeenCalledWith('ans', expect.anything());
  } finally {
    unmount();
  }
});

test('PNG offers Text rendering whatever Smooth text is, Hard-edged picked first, and exports as picked', async () => {
  const { project, workspace } = await drawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  for (const [setting, pick, smooth] of [[true, null, false], [false, null, false], [false, 'Smooth', true], [true, 'Smooth', true]]) {
    workspace.smoothText = setting;
    const { closed, unmount } = mountModal();
    try {
      const modal = document.querySelector('.modal-dialog');
      [...modal.querySelectorAll('.format-btn:not(:disabled)')].find((b) => b.textContent.includes('PNG')).click();
      await nextTick();
      expect(modal.textContent).toContain('Text rendering');
      expect(modal.querySelector('.smooth-btn.selected b').textContent).toBe('Hard-edged');
      expect(modal.querySelector('.smooth-btn.selected').getAttribute('aria-pressed')).toBe('true');
      if (pick) [...modal.querySelectorAll('.smooth-btn')].find((b) => b.querySelector('b').textContent === pick).click();
      await nextTick();
      modal.querySelector('form.foot').requestSubmit();
      await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
      expect(exported).toHaveBeenLastCalledWith('png', expect.objectContaining({ smooth }));
    } finally {
      unmount();
    }
  }
  expect(workspace.smoothText).toBe(true); // the choice is the export's alone
});

test('Cancel closes without exporting', async () => {
  const { project } = await drawing();
  const exported = vi.spyOn(project, 'exportFile');
  const { closed, unmount } = mountModal();
  try {
    document.querySelector('.modal-dialog button.cancel').click();
    expect(closed).toHaveBeenCalled();
    expect(exported).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

test('the × beside its title closes without exporting, as Cancel does', async () => {
  const { project } = await drawing();
  const exported = vi.spyOn(project, 'exportFile');
  const { closed, unmount } = mountModal();
  try {
    const close = document.querySelector('.modal-dialog > .head > button.close');
    expect(close.getAttribute('aria-label')).toBe('Close');
    expect(document.activeElement).toBe(document.querySelector('.modal-dialog input:not([type=checkbox])')); // focus still starts in the file name
    close.click();
    expect(closed).toHaveBeenCalled();
    expect(exported).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

test('.ans lists each character it replaces and what it becomes; another format lists none', async () => {
  const { project } = await drawing();
  project.typeAt(2, 0, '漢', { fg: '#ffee00', bg: '#0044aa' });
  project.commitEdit();
  project.render();
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const rows = () => [...modal.querySelectorAll('ul[aria-label="Replacements"] li')].map((li) => [...li.children].map((span) => span.getAttribute('aria-label') ?? span.textContent.trim()).join(' '));
    expect(rows()).toEqual(['漢 becomes ? 1 cell']); // the arrow is drawn, read by its name
    [...modal.querySelectorAll('.format-btn:not(:disabled)')].find((b) => b.textContent.includes('UTF-8 ANS')).click();
    await nextTick();
    expect(rows()).toEqual([]);
  } finally {
    unmount();
  }
});

// Walt's SAUCE: an accent CP437 has (é), and characters it lacks in two fields.
const WALT = { sauceAuthor: 'Wélt Kowałski €96 re', sauceGroup: 'Ïmpure Łodz Crew €XY' };
const pick = async (modal, name) => {
  [...modal.querySelectorAll('.format-btn')].find((b) => b.querySelector('.format-name').textContent.trim() === name).click();
  await nextTick();
};

test('every format that writes SAUCE lists the SAUCE characters CP437 lacks, with their fields; PNG lists none', async () => {
  const { project } = await drawing();
  Object.assign(project, WALT);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const list = () => modal.querySelector('ul[aria-label="SAUCE replacements"]');
    const rows = () => [...(list()?.querySelectorAll('li') ?? [])].map((li) => [...li.children].map((span) => span.getAttribute('aria-label') ?? span.textContent.trim()).join(' '));
    const expected = ['ł becomes ? Author', '€ becomes ? Author, Group', 'Ï becomes ? Group', 'Ł becomes ? Group'];
    expect(rows()).toEqual(expected);
    expect(modal.textContent).toContain('4 characters in SAUCE aren\'t in CP437 and will be substituted:');
    expect(modal.textContent).toContain('SAUCE is CP437 in every ANSI file. To choose your own stand-ins, change these on the SAUCE tab.');
    expect(modal.querySelector('ul[aria-label="Replacements"]')).toBeNull(); // the art's own are all CP437

    await pick(modal, 'UTF-8 ANS');
    expect(rows()).toEqual(expected);
    expect(modal.textContent).not.toContain('Export as .utf8ans to keep all original characters.');

    await pick(modal, 'PNG');
    expect(list()).toBeNull();

    project.sauceAuthor = 'Walt €';
    project.sauceGroup = '';
    await pick(modal, 'ANS');
    expect(rows()).toEqual(['€ becomes ? Author']);
    expect(modal.textContent).toContain('1 character in SAUCE isn\'t in CP437 and will be substituted:');
  } finally {
    unmount();
  }
});

test('the animated ANSI formats list SAUCE\'s too, GIF and Cast don\'t', async () => {
  const { project } = await drawing();
  project.animate = true;
  project.addFrame('blank');
  await settle(project);
  Object.assign(project, WALT);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const list = () => modal.querySelector('ul[aria-label="SAUCE replacements"]');
    for (const [name, listed] of [['Animated ANS', true], ['Animated UTF-8 ANS', true], ['GIF', false], ['Cast', false]]) {
      await pick(modal, name);
      expect(!!list(), name).toBe(listed);
    }
  } finally {
    unmount();
  }
});

test('the Export dialog repeats the comments\' warning when they run past 255 SAUCE lines, on every ANSI format', async () => {
  const { project } = await drawing();
  project.sauceRecord = 'none'; // an opened file's: none of Phosphor's own lines
  project.sauceUserComments = Array.from({ length: 300 }, (_, i) => `${String(i + 1).padStart(3, '0')} greets: the crew, the board, and everyone who kept these files alive`).join('\n');
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const said = 'Comments: only the first 255 SAUCE lines fit. From line 128 ("files alive") on, they won\'t be in this file; they stay on the SAUCE tab.';
    expect(modal.textContent).toContain(said);
    await pick(modal, 'UTF-8 ANS');
    expect(modal.textContent).toContain(said);
    await pick(modal, 'PNG');
    expect(modal.textContent).not.toContain('SAUCE lines');
    project.sauceUserComments = 'two\nlines';
    await pick(modal, 'ANS');
    expect(modal.textContent).not.toContain('SAUCE lines'); // everything fits: nothing new
  } finally {
    unmount();
  }
});

test('Include SAUCE: checked on every ANSI format and each time the dialog opens; unchecked, the export has no record and SAUCE\'s notes give way to what viewers lose', async () => {
  const { project } = await drawing();
  project.animate = true;
  project.addFrame('blank');
  await settle(project);
  Object.assign(project, WALT);
  const still = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const animated = vi.spyOn(project, 'exportAnimation').mockResolvedValue();
  const { closed, unmount } = mountModal();
  const box = () => document.querySelector('.modal-dialog label.sauce-choice input');
  const lost = 'Without SAUCE, other viewers don\'t know';
  try {
    const modal = document.querySelector('.modal-dialog');
    for (const [name, offered] of [['ANS', true], ['UTF-8 ANS', true], ['PNG', false], ['GIF', false], ['Cast', false], ['Animated UTF-8 ANS', true], ['Animated ANS', true]]) {
      await pick(modal, name);
      expect(!!box(), name).toBe(offered);
      if (offered) expect(box().checked, name).toBe(true);
    }
    expect(modal.querySelector('ul[aria-label="SAUCE replacements"]')).not.toBeNull();
    expect(modal.textContent).not.toContain(lost);
    await userEvent.click(box());
    expect(modal.querySelector('ul[aria-label="SAUCE replacements"]')).toBeNull();
    expect(modal.textContent).toContain(lost);
    await pick(modal, 'UTF-8 ANS'); // the choice holds across formats while the dialog is open
    expect(box().checked).toBe(false);
    modal.querySelector('button.primary').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(still).toHaveBeenCalledWith('utf8ans', expect.objectContaining({ sauce: false }));
  } finally {
    unmount();
  }
  const again = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Animated ANS');
    expect(box().checked).toBe(true); // not remembered
    modal.querySelector('button.primary').click();
    await vi.waitUntil(() => again.closed.mock.calls.length, PATIENT);
    expect(animated).toHaveBeenCalledWith('ansimation', expect.objectContaining({ sauce: true }));
  } finally {
    again.unmount();
  }
});

// The browser's share sheet, standing in: canShare takes images, and share does what it's given.
function shareSheet(share = async () => {}) {
  const had = ['canShare', 'share'].map((key) => [key, Object.getOwnPropertyDescriptor(navigator, key)]);
  const sheet = { canShare: vi.fn(({ files }) => files.every((file) => file.type.startsWith('image/'))), share: vi.fn(share) };
  for (const key of ['canShare', 'share']) Object.defineProperty(navigator, key, { value: sheet[key], configurable: true });
  sheet.restore = () => had.forEach(([key, d]) => (d ? Object.defineProperty(navigator, key, d) : delete navigator[key]));
  return sheet;
}
const shareButton = (modal) => [...modal.querySelectorAll('.actions button')].find((b) => /^Share/.test(b.textContent.trim()));

test('Share sends a PNG to the share sheet in place of a download, and closes; formats it can\'t take have no Share', async () => {
  await drawing();
  const sheet = shareSheet();
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    expect(shareButton(modal)).toBeUndefined(); // ANS
    await pick(modal, 'PNG');
    modal.querySelector('input.filename-input').value = 'mine';
    modal.querySelector('input.filename-input').dispatchEvent(new Event('input'));
    await nextTick();
    shareButton(modal).click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    const [{ files: [file] }] = sheet.share.mock.calls[0];
    expect([file.name, file.type]).toEqual(['mine.png', 'image/png']);
    expect(new Uint8Array(await file.slice(1, 4).arrayBuffer())).toEqual(new TextEncoder().encode('PNG'));
    expect(download).not.toHaveBeenCalled();
  } finally {
    unmount();
    sheet.restore();
  }
});

test('Share sends a video to the share sheet where it takes one, and Video has no Share where it doesn\'t', async () => {
  const { project } = await drawing();
  project.animate = true;
  project.addFrame('blank');
  await settle(project);
  const sheet = shareSheet();
  sheet.canShare.mockImplementation(({ files }) => files.every((file) => /^(image|video)\//.test(file.type)));
  vi.spyOn(project, 'exportAnimation').mockImplementation(async (format, { deliver }) => deliver(new Blob(['mp4'], { type: 'video/mp4' }), 'loop.mp4'));
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Video');
    shareButton(modal).click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    const [{ files: [file] }] = sheet.share.mock.calls[0];
    expect([file.name, file.type]).toEqual(['loop.mp4', 'video/mp4']);
  } finally {
    unmount();
  }
  sheet.canShare.mockImplementation(({ files }) => files.every((file) => file.type.startsWith('image/')));
  const again = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Video');
    expect(shareButton(modal)).toBeUndefined();
  } finally {
    again.unmount();
    sheet.restore();
  }
});

test('the share sheet put away leaves the dialog; refused for coming too long after the tap, the file waits for Share now', async () => {
  const { project } = await drawing();
  const sheet = shareSheet(async () => { throw new DOMException('Share canceled', 'AbortError'); });
  const built = vi.spyOn(project, 'exportFile');
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'PNG');
    shareButton(modal).click();
    await vi.waitUntil(() => sheet.share.mock.calls.length === 1, PATIENT);
    await nextTick();
    expect([closed.mock.calls.length, shareButton(modal).textContent.trim(), modal.querySelector('.problem')]).toEqual([0, 'Share', null]);

    sheet.share.mockImplementationOnce(async () => { throw new DOMException('Must be handling a user gesture', 'NotAllowedError'); });
    shareButton(modal).click();
    await vi.waitUntil(() => shareButton(modal).textContent.trim() === 'Share now', PATIENT);
    expect(modal.querySelector('[role=status]').textContent).toContain('ready');
    expect(built).toHaveBeenCalledTimes(2);

    sheet.share.mockImplementationOnce(async () => {});
    shareButton(modal).click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(built).toHaveBeenCalledTimes(2); // the file kept, not written again
    expect(sheet.share.mock.calls[2][0].files[0]).toBe(sheet.share.mock.calls[1][0].files[0]);
  } finally {
    unmount();
    sheet.restore();
  }
});

test('with no share sheet there is no Share', async () => {
  await drawing();
  const had = Object.getOwnPropertyDescriptor(navigator, 'canShare');
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'PNG');
    expect(shareButton(modal)).toBeUndefined();
  } finally {
    unmount();
    if (had) Object.defineProperty(navigator, 'canShare', had); else delete navigator.canShare;
  }
});

test('names the layers showing a stand-in', async () => {
  const { project } = await drawing();
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const note = () => modal.querySelector('p.stand-ins')?.textContent;
    expect(note()).toBeUndefined();
    project.setLayerChars('edit', { charChoice: 'plugin:jane.lines/lines' }); // a plugin this browser doesn't have
    await nextTick();
    expect(note()).toBe('Layer 1 shows By shape in place of its plugin solver.');
    project.setLayerChars('base', { charChoice: 'plugin:jane.lines/lines' });
    await nextTick();
    expect(note()).toBe('Base and Layer 1 show By shape in place of their plugin solvers.');
  } finally {
    unmount();
  }
});

// XBin holds 16 colors: it's offered with CGA, and not with VGA, full color or a list past 16.
test('with iCE colors off, every format with colors but ANS, Animated ANS, XBin and BinaryText says its blinking cells come out steady', async () => {
  const { project } = await drawing();
  project.quantize = 'cga';
  project.addFrame('blank');
  project.animate = true;
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    // The format names whose note says so.
    const saying = async () => {
      const names = [];
      for (const button of modal.querySelectorAll('.format-btn:not(:disabled)')) {
        button.click();
        await nextTick();
        if (modal.querySelector('.note.steady')) names.push(button.querySelector('.format-name').textContent);
      }
      return names;
    };
    expect(await saying()).toEqual([]); // iCE colors on: nothing blinks
    project.sauceIceColors = false;
    await nextTick();
    const names = await saying(), all = [...modal.querySelectorAll('.format-btn .format-name')].map((n) => n.textContent);
    expect(all.filter((name) => !names.includes(name))).toEqual(['ANS', 'ASCII', 'XBin', 'BinaryText', 'Animated ANS']); // (plain text has no backgrounds to come out steady)
    expect(modal.querySelector('.note.steady').textContent).toBe('Cells that blink in the ANSI view (iCE colors is off) come out steady here, their backgrounds bright. ANS, XBin and BinaryText keep the blink.');
  } finally {
    unmount();
  }
});

test('a still drawing in which something blinks has GIF too, saying it\'s two frames in place of the steady note; with nothing blinking it\'s off', async () => {
  const { project } = await drawing();
  project.quantize = 'cga';
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const gif = () => [...modal.querySelectorAll('.format-btn')].find((b) => b.querySelector('.format-name').textContent === 'GIF');
    expect(gif().disabled).toBe(true); // iCE colors on
    project.setIceColors(false);
    await nextTick();
    expect(project.blinks).toBe(false); // the A's background isn't a bright color
    expect(gif().disabled).toBe(true);
    project.writeEditCells([{ col: 2, row: 0, attrs: { char: 'B', fg: '#ffffff', bg: '#5555ff' } }]);
    project.commitEdit();
    await settle(project);
    await nextTick();
    expect(gif().disabled).toBe(false);
    expect([...modal.querySelectorAll('.format-btn:disabled')].length).toBe(4); // the other animated formats stay off
    gif().click();
    await nextTick();
    expect(modal.querySelector('.note.blink-gif').textContent).toBe('Two frames, looping: the cells that blink, their letters on and off as in the ANSI view.');
    expect(modal.querySelector('.note.steady')).toBe(null);
  } finally {
    unmount();
  }
});

test('offers XBin only for 16 colors or fewer', async () => {
  const { project, pinia } = await drawing();
  const state = async (settings) => {
    Object.assign(project, settings);
    await settle(project);
    const { unmount } = mountModal(pinia);
    try {
      const modal = document.querySelector('.modal-dialog');
      [...modal.querySelectorAll('.format-btn')].find((b) => b.textContent.includes('XBin')).click();
      await nextTick();
      return { disabled: modal.querySelector('button[type=submit]').disabled, words: modal.textContent.includes('XBin holds 16 colors') };
    } finally {
      unmount();
    }
  };
  expect(await state({ quantize: 'cga' })).toEqual({ disabled: false, words: false });
  expect(await state({ quantize: 'vga' })).toEqual({ disabled: true, words: true });
  expect(await state({ quantize: 'none' })).toEqual({ disabled: true, words: true });
  const list = (n) => Array.from({ length: n }, (_, i) => '#' + (i + 1).toString(16).padStart(2, '0').repeat(3)).join(' ');
  expect(await state({ quantize: 'palette', palette: list(16) })).toEqual({ disabled: false, words: false });
  expect(await state({ quantize: 'palette', palette: list(17) })).toEqual({ disabled: true, words: true });
});

// BinaryText (#280): the 16 CGA colors alone, its width only in its record (so SAUCE can't be left out), an even width.
test('offers BinaryText only on CGA, always with SAUCE, saying a blank column is added to an odd width', async () => {
  const { project, pinia } = await drawing();
  const still = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const box = () => document.querySelector('.modal-dialog label.sauce-choice input');
  const state = async (settings, before) => {
    Object.assign(project, settings);
    await settle(project);
    const { closed, unmount } = mountModal(pinia);
    try {
      const modal = document.querySelector('.modal-dialog');
      await before?.(modal);
      await pick(modal, 'BinaryText');
      const seen = { disabled: modal.querySelector('button[type=submit]').disabled, refused: modal.textContent.includes('BinaryText holds the 16 CGA colors'), box: [box().checked, box().disabled], always: modal.textContent.includes('BinaryText keeps its width only in its SAUCE record'), column: modal.textContent.includes('a blank column is added at the right') };
      if (!seen.disabled) {
        modal.querySelector('button[type=submit]').click();
        await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
      }
      return seen;
    } finally {
      unmount();
    }
  };
  expect(await state({ quantize: 'cga' })).toEqual({ disabled: false, refused: false, box: [true, true], always: true, column: false });
  expect(still).toHaveBeenLastCalledWith('bin', expect.objectContaining({ sauce: true }));
  // SAUCE unchecked on ANS first: BinaryText still writes it
  expect(await state({ quantize: 'cga' }, async (modal) => { await pick(modal, 'ANS'); await userEvent.click(box()); })).toMatchObject({ box: [true, true] });
  expect(still).toHaveBeenLastCalledWith('bin', expect.objectContaining({ sauce: true }));
  for (const quantize of ['vga', 'none', 'count']) expect(await state({ quantize }), quantize).toMatchObject({ disabled: true, refused: true });
  await project.setBlankCanvas({ cols: 7, rows: 2 });
  expect(await state({ quantize: 'cga' })).toMatchObject({ disabled: false, column: true });
});

// Synchronet Ctrl-A, the official Synchronet plugin's format (plugins/synchronet), on: the 16 CGA colors alone, CP437
// with its replacements listed, and SAUCE if wanted.
const CTRL_A = `plugin:${SYNCHRONET}/ctrl-a`;
// A drawing() with it on: the plugins' database and hang mark this file's own first, before any store is made.
async function synchronet() {
  await ownDatabase('phosphor-plugins', 'export-modal')();
  ownHangMark('export-modal');
  const made = await drawing();
  synchronetOn = made.pinia;
  await onSynchronet({ pinia: made.pinia });
  return made;
}
test('lists Synchronet Ctrl-A after Phosphor\'s own still formats as .msg, refusing a palette but CGA and offering SAUCE on CGA', async () => {
  const { project, pinia } = await synchronet();
  const { unmount } = mountModal(pinia);
  try {
    const modal = document.querySelector('.modal-dialog');
    const names = [...modal.querySelectorAll('.format-btn .format-name')].map((n) => n.textContent.trim());
    expect(names.indexOf('Synchronet Ctrl-A')).toBe(names.indexOf('PNG') + 1);
    const row = [...modal.querySelectorAll('.format-btn')].find((b) => b.querySelector('.format-name').textContent.trim() === 'Synchronet Ctrl-A');
    expect(row.querySelector('.format-ext').textContent).toBe('.msg');
    const box = () => modal.querySelector('label.sauce-choice input'), submit = () => modal.querySelector('button[type=submit]');
    project.quantize = 'vga';
    await settle(project);
    await pick(modal, 'Synchronet Ctrl-A');
    expect(submit().disabled).toBe(true);
    expect(modal.querySelector('.note.warn').textContent).toBe('Synchronet Ctrl-A holds the 16 CGA colors alone: pick CGA as the Color palette.');
    project.quantize = 'cga';
    project.typeAt(2, 0, 'ж', { fg: '#ffffff', bg: '#000000' }); // CP437 has no ж
    project.commitEdit();
    await settle(project);
    await pick(modal, 'ANS'); // the list is made as a format is picked
    await pick(modal, 'Synchronet Ctrl-A');
    expect(submit().disabled).toBe(false);
    expect(modal.querySelector('.note.warn')).toBeNull();
    expect(modal.querySelector('ul.replacements')).not.toBeNull();
    expect([box().checked, box().disabled]).toEqual([true, false]);
  } finally {
    unmount();
  }
});

// Synchronet Ctrl-A's extension: a format with two offers them where the extension shows, the others show it as text.
const ctrlaDrawing = async () => {
  const made = await synchronet();
  made.project.quantize = 'cga';
  await settle(made.project);
  return made;
};
const typeName = async (modal, text) => {
  const input = modal.querySelector('.filename-input');
  await userEvent.clear(input);
  await userEvent.type(input, text);
};
// The extension menu where the label shows, for a format with more than one: its trigger (null where the plain label
// is), the extension it shows, the choices it opens on, and one picked from it.
const extTrigger = (modal) => modal.querySelector('.filename-row .dropdown-trigger');
const shownExt = (modal) => extTrigger(modal).textContent.trim();
// A moment passes before a choice is clicked: Vue skips a click dispatched in the same millisecond the menu mounted (a
// real click never is), as layers-list.test.js's openMenu says.
const extChoices = async (modal) => {
  extTrigger(modal).click();
  await new Promise((resolve) => setTimeout(resolve, 5));
  return [...modal.querySelectorAll('.filename-row .dropdown-content button')];
};
const chooseExt = async (modal, ext) => {
  (await extChoices(modal)).find((choice) => choice.textContent.trim() === `.${ext}`).click();
  await nextTick();
};

test('a format with two extensions offers them where the extension shows; one with a single extension shows it as text', async () => {
  const { project } = await ctrlaDrawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    expect(extTrigger(modal)).toBeNull();
    expect(modal.querySelector('span.filename-ext').textContent).toBe('.ans');
    await pick(modal, 'Synchronet Ctrl-A');
    expect(modal.querySelector('span.filename-ext')).toBeNull();
    expect(shownExt(modal)).toBe('.msg');
    expect(extTrigger(modal).getAttribute('aria-label')).toBe('File extension: .msg');
    const choices = await extChoices(modal);
    expect(choices.map((choice) => choice.textContent.trim())).toEqual(['.msg', '.asc']);
    expect(choices.map((choice) => choice.getAttribute('aria-pressed'))).toEqual(['true', 'false']); // the one in use is marked
    choices[1].click();
    await nextTick();
    expect(shownExt(modal)).toBe('.asc');
    expect(modal.querySelector('.filename-row .dropdown-content')).toBeNull(); // a choice shuts the menu
    await typeName(modal, 'menu');
    modal.querySelector('button[type=submit]').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith(CTRL_A, expect.objectContaining({ filename: 'menu', extension: 'asc' }));
  } finally {
    unmount();
  }
});

test('typing a name that ends in the format\'s other extension picks it, whatever its case', async () => {
  const { project } = await ctrlaDrawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Synchronet Ctrl-A');
    await typeName(modal, 'MAIN.ASC');
    await nextTick();
    expect(shownExt(modal)).toBe('.asc');
    modal.querySelector('button[type=submit]').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith(CTRL_A, expect.objectContaining({ filename: 'MAIN', extension: 'asc' }));
  } finally {
    unmount();
  }
});

test('picking another format puts the extension back to that format\'s own', async () => {
  await ctrlaDrawing();
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Synchronet Ctrl-A');
    await chooseExt(modal, 'asc');
    await pick(modal, 'ANS');
    await pick(modal, 'Synchronet Ctrl-A');
    expect(shownExt(modal)).toBe('.msg');
  } finally {
    unmount();
  }
});

// The plugin's notes: an older board ignores the bright-background code.
test('bright backgrounds with iCE colors on get a note about older boards; without either, none', async () => {
  const { project } = await ctrlaDrawing();
  project.typeAt(3, 1, 'B', { fg: '#ffffff', bg: '#5555ff' }); // CGA's bright blue
  project.commitEdit();
  project.sauceIceColors = true;
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    expect(modal.querySelector('.note.format-note')).toBeNull(); // another format picked
    await pick(modal, 'Synchronet Ctrl-A');
    expect(modal.querySelector('.note.format-note').textContent).toBe('An older Synchronet board ignores the bright-background code, so this drawing\'s bright backgrounds show as plain ones there.');
    project.sauceIceColors = false;
    await pick(modal, 'ANS');
    await pick(modal, 'Synchronet Ctrl-A');
    expect(modal.querySelector('.note.format-note')).toBeNull();
  } finally {
    unmount();
  }
  project.sauceIceColors = true;
  project.typeAt(3, 1, 'B', { fg: '#ffffff', bg: '#0000aa' }); // a dark one in its place
  project.commitEdit();
  await settle(project);
  const again = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Synchronet Ctrl-A');
    expect(modal.querySelector('.note.format-note')).toBeNull();
  } finally {
    again.unmount();
  }
});

// A drawing's kept codes: Synchronet Ctrl-A writes them, leaving out only those it can't write where they are; every
// other format leaves them all out, and so does every format once the plugin is off.
test('a format that leaves kept codes out says how many, Synchronet Ctrl-A only those it can\'t write, and with it off every format all of them', async () => {
  const { project, pinia } = await ctrlaDrawing();
  project.setCodeKinds('ctrlA at');
  project.setCode(1, 0, '^A,^A,');
  project.setCode(3, 1, '^AP');
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog'), note = () => modal.querySelector('.note.codes-left')?.textContent ?? null;
    const left = (count) => t('export.modal.codesLeft', { count }, count);
    await pick(modal, 'ANS');
    expect(note()).toBe(left(3));
    await pick(modal, 'Synchronet Ctrl-A');
    expect(note()).toBeNull();
    project.codes = { ...project.codes, '0,2': Object.freeze({ text: '^A`' }) }; // a back-quote at the end of the screen
    await nextTick();
    expect(note()).toBe(t('export.modal.codesUnwritten', { count: 1 }, 1));
    // one before a cell that an edit makes a ☺, a control byte, where it would be home: counted again as the cells change
    project.codes = { ...project.codes, '2,0': Object.freeze({ text: '^A`' }) };
    await nextTick();
    expect(note()).toBe(t('export.modal.codesUnwritten', { count: 1 }, 1));
    project.typeAt(2, 0, '☺', { fg: '#aaaaaa' });
    project.commitEdit();
    await settle(project);
    expect(note()).toBe(t('export.modal.codesUnwritten', { count: 2 }, 2));
    await usePluginStore(pinia).setEnabled(SYNCHRONET, false);
    await nextTick();
    const rows = [...modal.querySelectorAll('.format-btn:not(:disabled)')];
    expect(rows.map((row) => row.querySelector('.format-name').textContent.trim())).not.toContain('Synchronet Ctrl-A');
    for (const row of rows) {
      row.click();
      await nextTick();
      expect(note(), row.textContent).toBe(left(5));
    }
  } finally {
    unmount();
  }
});

test('an opened menu\'s @-codes, written by Synchronet Ctrl-A and with @-codes on by ANS, aren\'t counted as left out', async () => {
  const { project } = await synchronet();
  await project.openArtFile(new File(['A @FileNoun@ and @FileNoun@\r\nName: @ALIAS@\r\n@PAUSE@'], 'menu.msg'), { layer: 'edit' });
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog'), note = () => modal.querySelector('.note.codes-left')?.textContent ?? null;
    for (const name of ['Synchronet Ctrl-A', 'ANS']) {
      await pick(modal, name);
      expect([name, note()]).toEqual([name, null]);
    }
    project.setCodeKinds('ctrlA'); // @-codes off: ANS writes none of them
    await nextTick();
    expect(note()).toBe(t('export.modal.codesLeft', { count: 4 }, 4));
  } finally {
    unmount();
  }
});

test('a picture shows an opened menu\'s @-codes as a caller sees them, and counts only the other codes as left out', async () => {
  const { project } = await synchronet();
  await project.openArtFile(new File(['A @FileNoun@ and @FileNoun@\r\nName: @ALIAS@'], 'menu.msg'), { layer: 'edit' });
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const shown = () => modal.querySelector('.note.codes-shown')?.textContent, left = () => modal.querySelector('.note.codes-left')?.textContent;
    const three = t('export.modal.codesShown', { count: 3 }, 3);
    for (const name of ['PNG', 'XBin', 'BinaryText']) {
      await pick(modal, name);
      expect([name, shown(), left()]).toEqual([name, three, undefined]);
    }
    await pick(modal, 'ANS');
    expect([shown(), left()]).toEqual([undefined, undefined]);
    project.setCodeKinds('ctrlA at');
    project.codes = { ...project.codes, '0,1': Object.freeze({ text: '^AH' }) }; // a Ctrl-A code, which a picture does leave out
    await settle(project);
    await pick(modal, 'PNG');
    expect([shown(), left()]).toEqual([three, t('export.modal.codesLeft', { count: 1 }, 1)]);
    project.setCodeKinds('ctrlA'); // @-codes off: none is laid, so all four are left out
    await nextTick();
    expect([shown(), left()]).toEqual([undefined, t('export.modal.codesLeft', { count: 4 }, 4)]);
  } finally {
    unmount();
  }
});

test('a drawing with no kept codes shows no note about them in any format', async () => {
  await ctrlaDrawing();
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    for (const name of ['ANS', 'Synchronet Ctrl-A']) {
      await pick(modal, name);
      expect(modal.querySelector('.note.codes-left')).toBeNull();
    }
  } finally {
    unmount();
  }
});

test('a name typed with the other extension under another format picks it when Synchronet Ctrl-A is picked', async () => {
  const { project } = await ctrlaDrawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await typeName(modal, 'main.asc'); // ANS is picked
    await pick(modal, 'Synchronet Ctrl-A');
    expect(shownExt(modal)).toBe('.asc');
    modal.querySelector('button[type=submit]').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith(CTRL_A, expect.objectContaining({ filename: 'main', extension: 'asc' }));
  } finally {
    unmount();
  }
});

test('picking the other extension from the menu drops the one typed on the name', async () => {
  const { project } = await ctrlaDrawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Synchronet Ctrl-A');
    await typeName(modal, 'main.ASC ');
    await nextTick();
    await chooseExt(modal, 'msg');
    await nextTick();
    expect(modal.querySelector('.filename-input').value).toBe('main');
    expect(shownExt(modal)).toBe('.msg');
    modal.querySelector('button[type=submit]').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith(CTRL_A, expect.objectContaining({ filename: 'main', extension: 'msg' }));
  } finally {
    unmount();
  }
});

// A board clears the screen on byte 12, so a Ctrl-A file can't keep the ♀ an .ans keeps there.
test('Synchronet Ctrl-A lists ♀ among its replacements; ANS doesn\'t', async () => {
  const { project } = await ctrlaDrawing();
  project.typeAt(2, 0, '♀', { fg: '#ffffff', bg: '#000000' });
  project.commitEdit();
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const chars = () => [...modal.querySelectorAll('ul[aria-label="Replacements"] li .char:first-child')].map((c) => c.textContent);
    await pick(modal, 'ANS');
    expect(chars()).not.toContain('♀');
    await pick(modal, 'Synchronet Ctrl-A');
    expect(chars()).toContain('♀');
  } finally {
    unmount();
  }
});

// The menu is worked by keys as the app's other menus are, inside the form: Enter on its trigger opens it and exports
// nothing, Down walks to a choice, Enter picks it and focus goes back to the trigger. Enter in the file name still
// exports, with the extension picked.
test('the extension menu opens and picks by keys without exporting; Enter in the file name exports with it', async () => {
  const { project } = await ctrlaDrawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'Synchronet Ctrl-A');
    extTrigger(modal).focus();
    await userEvent.keyboard('{Enter}');
    await nextTick();
    expect(modal.querySelector('.filename-row .dropdown-content')).toBeTruthy();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(document.activeElement.textContent.trim()).toBe('.asc');
    await userEvent.keyboard('{Enter}');
    await nextTick();
    expect(shownExt(modal)).toBe('.asc');
    expect(document.activeElement).toBe(extTrigger(modal));
    expect(exported).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
    expect(modal.querySelector('.format-btn.selected .format-name').textContent.trim()).toBe('Synchronet Ctrl-A');
    await typeName(modal, 'menu');
    await userEvent.keyboard('{Enter}');
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith(CTRL_A, expect.objectContaining({ filename: 'menu', extension: 'asc' }));
  } finally {
    unmount();
  }
});

test('ASCII offers .txt, .asc, .nfo and .diz, and exports with the one picked', async () => {
  const { project } = await drawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'ASCII');
    expect(shownExt(modal)).toBe('.txt');
    expect((await extChoices(modal)).map((choice) => choice.textContent.trim())).toEqual(['.txt', '.asc', '.nfo', '.diz']);
    extTrigger(modal).click(); // shut again
    await nextTick();
    await typeName(modal, 'FILE_ID.DIZ'); // a name typed with one of them picks it
    await nextTick();
    expect(shownExt(modal)).toBe('.diz');
    await chooseExt(modal, 'nfo');
    expect(modal.querySelector('.filename-input').value).toBe('FILE_ID');
    modal.querySelector('button[type=submit]').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith('txt', expect.objectContaining({ filename: 'FILE_ID', extension: 'nfo' }));
  } finally {
    unmount();
  }
});

// ASCII's encoding: UTF-8, or CP437 for a board (picked first on a drawing with pipe colors, not remembered).
async function pipeDrawing(text = '|09Phosphor|07\n|08BBS') {
  const { project, pinia } = await createTestApp();
  testPinia = pinia;
  const file = new File([new TextEncoder().encode(text)], 'screen.asc');
  const art = readArtFile(new Uint8Array(await file.arrayBuffer()), file.name, undefined, undefined, { pipeColors: true });
  await project.openArtFile(file, { layer: 'edit', art, kinds: 'pipeColors' });
  await settle(project);
  return { project, pinia };
}
const encodings = (modal) => [...modal.querySelectorAll('.encoding-choices .smooth-btn')];
const pickedEncoding = (modal) => modal.querySelector('.encoding-choices .smooth-btn.selected b')?.textContent;
const pickEncoding = async (modal, name) => {
  encodings(modal).find((b) => b.querySelector('b').textContent === name).click();
  await nextTick();
};

test('ASCII offers an encoding, UTF-8 to begin with and CP437 on a drawing with pipe colors', async () => {
  await drawing();
  let { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    expect(modal.querySelector('.encoding-choices')).toBeNull(); // ANS: none
    await pick(modal, 'ASCII');
    expect(encodings(modal).map((b) => b.querySelector('b').textContent)).toEqual([t('export.modal.encodingUtf8'), t('export.modal.encodingCp437')]);
    expect(pickedEncoding(modal)).toBe(t('export.modal.encodingUtf8'));
  } finally {
    unmount();
  }
  await pipeDrawing();
  ({ unmount } = mountModal());
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'ASCII');
    expect(pickedEncoding(modal)).toBe(t('export.modal.encodingCp437'));
    expect(encodings(modal).find((b) => b.classList.contains('selected')).getAttribute('aria-pressed')).toBe('true');
  } finally {
    unmount();
  }
});

test('CP437 lists the characters it replaces, and UTF-8 lists none', async () => {
  const { project } = await drawing();
  project.typeAt(2, 0, 'ж', { fg: '#ffffff', bg: '#000000' }); // CP437 has no ж
  project.commitEdit();
  await settle(project);
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const chars = () => [...modal.querySelectorAll('ul[aria-label="Replacements"] li .char:first-child')].map((c) => c.textContent);
    await pick(modal, 'ASCII');
    expect(modal.querySelector('ul.replacements')).toBeNull();
    await pickEncoding(modal, 'CP437');
    expect(chars()).toEqual(['ж']);
    expect(modal.textContent).toContain(t('export.modal.keepUtf8'));
    expect(modal.textContent).not.toContain(t('save.keepHint'));
    await pickEncoding(modal, 'UTF-8');
    expect(modal.querySelector('ul.replacements')).toBeNull();
    await pick(modal, 'ANS'); // ANS keeps its own hint
    expect(chars()).toEqual(['ж']);
    expect(modal.textContent).toContain(t('save.keepHint'));
  } finally {
    unmount();
  }
});

test('with pipe colors on the note says the colors are written, not dropped', async () => {
  const { project } = await pipeDrawing();
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'ASCII');
    expect(modal.querySelector('.note.style-fit').textContent).toBe(t('export.modal.textPipeColors'));
    expect(modal.querySelector('.note.pipe-text')).toBeNull(); // no text shaped like one
    project.setCodeKinds('');
    await pick(modal, 'ANS');
    await pick(modal, 'ASCII');
    expect(modal.querySelector('.note.style-fit').textContent).toBe(t('export.modal.textDropsColors'));
  } finally {
    unmount();
  }
});

test('text shaped like a pipe color is counted', async () => {
  const { project } = await pipeDrawing();
  const type = (col, row, text) => [...text].forEach((char, i) => project.typeAt(col + i, row, char, { fg: '#aaaaaa', bg: '#000000' }));
  type(4, 1, '|12');
  project.commitEdit();
  await settle(project);
  let { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'ASCII');
    expect(modal.querySelector('.note.pipe-text').textContent).toBe(t('export.modal.pipeText', { count: 1 }, 1));
  } finally {
    unmount();
  }
  type(0, 1, '|01');
  project.commitEdit();
  await settle(project);
  ({ unmount } = mountModal());
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'ASCII');
    expect(modal.querySelector('.note.pipe-text').textContent).toBe(t('export.modal.pipeText', { count: 2 }, 2));
    await pick(modal, 'ANS');
    expect(modal.querySelector('.note.pipe-text')).toBeNull();
  } finally {
    unmount();
  }
});

test('the encoding picked reaches the export', async () => {
  const { project } = await drawing();
  const exported = vi.spyOn(project, 'exportFile').mockResolvedValue();
  const { closed, unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    await pick(modal, 'ASCII');
    await pickEncoding(modal, 'CP437');
    modal.querySelector('button[type=submit]').click();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(exported).toHaveBeenCalledWith('txt', expect.objectContaining({ encoding: 'cp437' }));
  } finally {
    unmount();
  }
});

// The dialog scrolls in two parts of its own (the list, and what the format says), so the file's name, the buttons and
// what an export said are outside the part that scrolls and never out of sight.
test('the format\'s words scroll apart from the file name, the buttons and what an export said', async () => {
  const { project } = await drawing();
  vi.spyOn(project, 'exportFile').mockRejectedValue(Object.assign(new Error('no'), { userMessage: 'It could not be written.' }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { unmount } = mountModal();
  try {
    const modal = document.querySelector('.modal-dialog');
    const scrolls = modal.querySelector('.format-detail > .detail-scroll');
    expect(scrolls.querySelector('.detail-desc')).toBeTruthy();
    expect(scrolls.querySelector('.sauce-choice')).toBeTruthy();
    expect(scrolls.querySelector('form.foot')).toBeNull();
    expect(modal.querySelector('.format-detail > form.foot .filename-input')).toBeTruthy();
    modal.querySelector('button[type=submit]').click();
    await vi.waitUntil(() => modal.querySelector('.note.problem'), PATIENT);
    expect(modal.querySelector('.format-detail > .note.problem').textContent).toBe('It could not be written.');
    expect(scrolls.querySelector('.note.problem')).toBeNull();
  } finally {
    unmount();
  }
});

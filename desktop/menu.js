// The desktop app's menu bar, as a template for Menu.buildFromTemplate: in the page's words (labels, in the language it
// shows, from its menu strings) and with what it can do now (state). The app's own actions go to the page as commands;
// cut, copy, paste, zoom and the window are the system's roles, and the links open in the browser. Report an Issue… is
// a link to a new GitHub issue in a release, and in a pre-release (a beta or an alpha) the page's own issue report.
//   labels   the page's menu strings (en.json's menu)
//   accelerators  { menu command: its Electron accelerator }, from the page's command table; a command with none has none
//   state    { hasImage, canChange, inRoom, hosting }: a drawing open, the document free to replace (not drawing in a
//            room someone else hosts), in a room, hosting it
//   recent   the recently opened files' paths, newest first
//   act      { command(name), newWindow(), openRecent(path), clearRecent(), openUrl(url) }
export const REPO = 'https://github.com/jejacks0n/phosphor';

export function menuTemplate({ labels: l, accelerators = {}, state, recent, act, mac, packaged, version }) {
  const sep = { type: 'separator' };
  const command = (label, name, { enabled = true } = {}) => ({ label, accelerator: accelerators[name], enabled, click: () => act.command(name) });
  const link = (label, url) => ({ label, click: () => act.openUrl(url) });
  const basename = (file) => file.split(/[\\/]/).pop();

  const about = command(l.about, 'about');
  const updates = command(l.checkUpdates, 'checkUpdates');
  const plugins = command(l.plugins, 'plugins');
  const preferences = command(l.preferences, 'settings'); // Settings, on the Phosphor menu on macOS, Edit's end elsewhere
  const openRecent = recent.length
    ? [...recent.map((file) => ({ label: basename(file), click: () => act.openRecent(file) })), sep, { label: l.clearRecent, click: () => act.clearRecent() }]
    : [{ label: l.noRecent, enabled: false }];

  return [
    ...(mac ? [{
      label: 'Phosphor',
      submenu: [about, updates, plugins, preferences, sep, { role: 'services', label: l.services }, sep, { role: 'hide', label: l.hide }, { role: 'hideOthers', label: l.hideOthers }, { role: 'unhide', label: l.showAll }, sep, { role: 'quit', label: l.quit }],
    }] : []),
    {
      label: l.file,
      submenu: [
        { label: l.newWindow, accelerator: 'CmdOrCtrl+Shift+N', click: act.newWindow },
        command(l.newFromClipboard, 'newFromClipboard', { enabled: state.canChange }), // with no drawing too: it opens one
        command(l.open, 'open'),
        { label: l.openRecent, submenu: openRecent },
        sep,
        command(l.save, 'save', { enabled: state.hasImage }),
        command(l.saveAs, 'saveAs', { enabled: state.hasImage }),
        command(l.export, 'export', { enabled: state.hasImage }),
        command(l.versions, 'versions', { enabled: state.hasImage && state.canChange }),
        sep,
        command(l.closeProject, 'new', { enabled: state.hasImage && state.canChange }), // the panel's Close project: to the start screen
        { role: 'close', label: l.closeWindow },
        ...(mac ? [] : [{ role: 'quit', label: l.quit }]),
      ],
    },
    {
      label: l.edit,
      submenu: [
        command(l.undo, 'undo'),
        command(l.redo, 'redo'),
        sep,
        { role: 'cut', label: l.cut },
        { role: 'copy', label: l.copy },
        { role: 'paste', label: l.paste },
        { role: 'selectAll', label: l.selectAll },
        ...(mac ? [] : [sep, preferences]),
      ],
    },
    {
      label: l.room,
      submenu: [
        command(l.hostRoom, 'hostRoom', { enabled: !state.inRoom }),
        command(l.joinRoom, 'joinRoom', { enabled: !state.inRoom }),
        command(l.copyAddress, 'copyAddress', { enabled: state.hosting }),
        sep,
        command(state.hosting ? l.endRoom : l.leaveRoom, 'leaveRoom', { enabled: state.inRoom }),
      ],
    },
    {
      label: l.view,
      submenu: [
        { role: 'resetZoom', label: l.actualSize },
        { role: 'zoomIn', label: l.zoomIn },
        { role: 'zoomOut', label: l.zoomOut },
        sep,
        { role: 'togglefullscreen', label: l.fullScreen },
        // Unpackaged (npm run desktop): the page reloaded, as in a browser. Packaged, a reload is only by accident.
        ...(packaged ? [] : [sep, { role: 'reload' }]),
      ],
    },
    ...(mac ? [{ role: 'windowMenu', label: l.window }] : []),
    {
      role: 'help',
      label: l.help,
      submenu: [
        command(l.commandList, 'commandList'),
        command(l.phosphorHelp, 'phosphorHelp'),
        sep,
        link(l.github, REPO),
        link(l.releaseNotes, `${REPO}/releases/tag/v${version}`),
        command(l.reportIssue, 'reportIssue'), // the page's issue report, in every version (the banner's is a pre-release's)
        sep,
        ...(mac ? [] : [about, updates, plugins, sep]),
        // A plugin's theme that leaves the window unreadable is got out of by loading it without plugins.
        { label: l.troubleshooting, submenu: [{ role: 'toggleDevTools', label: l.devTools }, command(l.startPluginsOff, 'pluginsOff')] },
      ],
    },
  ];
}

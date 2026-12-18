import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import VueI18nPlugin from '@intlify/unplugin-vue-i18n/vite';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { buildIndex } from './src/help/articles.js';

// What a build is, baked into it (__BUILD__ in the app; a <meta name="phosphor-build"> in index.html):
// the version, package.json's major.minor with the day it was built (UTC) as the third number and its pre-release
// suffix kept (0.1.20261024, 1.0.20261124-beta), the commit it was built from (GitHub Actions' GITHUB_SHA when
// deploying; "-dirty" when built from uncommitted changes), which tells two builds on one day apart, and
// packageVersion, package.json's own version (1.0.0-beta): what says a build is a pre-release (src/lib/buildStage.js),
// and the one name the days' builds of a version share. The desktop app's version is package.json's whole, as its
// releases are tagged (v0.2.0, v0.2.0-beta).
const packageVersion = () => JSON.parse(readFileSync(new URL('./package.json', import.meta.url))).version;
export function buildInfo({ desktop = false, version = packageVersion(), now = new Date() } = {}) {
  const git = (cmd) => {
    try {
      return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      return '';
    }
  };
  const sha = (process.env.GITHUB_SHA || git('git rev-parse HEAD')).slice(0, 7) || 'unknown';
  const dirty = !process.env.GITHUB_SHA && git('git status --porcelain') ? '-dirty' : '';
  if (desktop) return { version, sha: sha + dirty, packageVersion: version };
  const [, major, minor, suffix] = /^(\d+)\.(\d+)\.\d+(.*)$/.exec(version);
  const day = now.toISOString().slice(0, 10).replaceAll('-', '');
  return { version: `${major}.${minor}.${day}${suffix}`, sha: sha + dirty, packageVersion: version };
}

// The built page's Content-Security-Policy: the web build sends it as a header (the _headers file, see securityHeaders;
// header: true adds frame-ancestors, which a <meta> can't carry) and the desktop build as a <meta>. Scripts only from
// here, Turnstile, and the page's own inline ones by hash; connections only to the SOCIAL server (both the one built in
// and the local one, as config.js picks by hostname), Turnstile, raw GitHub files (the plugin marketplace) and Lospec
// (Get from Lospec, in the Colors dialog). Styles stay open to inline ones: the icons are SVG markup with style
// attributes. Not in development, where Vite's own client needs more.
// The desktop build (VITE_DESKTOP=1) has no SOCIAL server and no Turnstile: it connects only to rooms' sockets (ws:),
// and its marketplace fetches are the main process's (desktop/pluginList.js).
const TURNSTILE = 'https://challenges.cloudflare.com';
export function contentSecurityPolicy(html, api, { desktop = false, header = false } = {}) {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  const servers = [...new Set([api, 'http://localhost:8787'])].flatMap((origin) => [origin, origin.replace(/^http/, 'ws')]);
  return [
    "default-src 'self'",
    ...(desktop ? [
      `script-src 'self' blob: ${inline.join(' ')}`,
      "connect-src 'self' ws:",
    ] : [
      `script-src 'self' blob: ${TURNSTILE} ${inline.join(' ')}`,
      `connect-src 'self' ${servers.join(' ')} ${TURNSTILE} https://raw.githubusercontent.com https://lospec.com`,
      `frame-src ${TURNSTILE}`,
    ]),
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'self'",
    ...(header ? ["frame-ancestors 'none'"] : []),
  ].join('; ');
}

// Cloudflare Pages' _headers file for the web build: the policy and a few more security headers, on every path.
export function securityHeaders(policy) {
  return `/*\n  Content-Security-Policy: ${policy}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n`;
}

// The headers of a _headers file's /* block, as the build writes it (securityHeaders): name and value pairs. The preview
// server sends them, since vite preview doesn't read the file, so a page under test gets the policy it will have.
export function previewHeaders(text) {
  return text.split('\n').filter((line) => /^ {2}[\w-]+: /.test(line)).map((line) => line.trim().split(/: (.*)/s).slice(0, 2));
}

// The open-source packages a build holds, for About's Licenses: each package any of the build's modules came from
// (moduleIds), plus extra (the desktop app's main process, which isn't bundled), with its version, license, page and
// license text, by name.
export function licenseNotices(moduleIds, extra = []) {
  const dirs = new Set();
  for (const id of moduleIds) {
    const match = id.replaceAll('\\', '/').match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//);
    if (match) dirs.add(match[1].replace(/^\0/, ''));
  }
  for (const name of extra) dirs.add(fileURLToPath(new URL(`./node_modules/${name}`, import.meta.url)));
  return [...dirs].filter((dir) => existsSync(join(dir, 'package.json'))).map((dir) => { // not node_modules/.vite, say
    const { name, version, license, homepage, repository } = JSON.parse(readFileSync(join(dir, 'package.json')));
    const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
    const repo = (typeof repository === 'string' ? repository : repository?.url)?.replace(/^(git\+|github:)/, '').replace(/^git:/, 'https:').replace(/\.git$/, '');
    const page = homepage || (repo && (/^[\w.-]+\/[\w.-]+$/.test(repo) ? `https://github.com/${repo}` : repo));
    return { name, version, license, url: page || `https://www.npmjs.com/package/${name}`, text: file ? readFileSync(join(dir, file), 'utf8').trim() : '' };
  }).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

// A build's modules, for licenseNotices: those whose code is in the bundle's chunks, and those of the app's own
// dependencies it read (vue's entry only re-exports @vue/*, so no chunk holds it). Not every module the build read: Pinia
// and vue-router import Vue's devtools behind a development check, so their code is shaken out of a build.
export function shippedModuleIds(bundle, readIds, dependencies) {
  const rendered = Object.values(bundle).flatMap((chunk) => (chunk.type === 'chunk' ? Object.entries(chunk.modules) : []))
    .filter(([, { renderedLength }]) => renderedLength > 0).map(([id]) => id);
  // The package after the last node_modules/: vue-i18n's own copy of the devtools sits under vue-i18n/node_modules/.
  const direct = readIds.filter((id) => dependencies.includes(id.replaceAll('\\', '/').match(/.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]));
  return [...rendered, ...direct];
}

// The development server's modules, for licenseNotices: what its prebundled dependencies were made from (their source
// maps say) and what it served as it is.
export function devModuleIds(depsDir, servedIds = []) {
  const maps = existsSync(depsDir) ? readdirSync(depsDir).filter((f) => f.endsWith('.js.map')) : [];
  return [
    ...maps.flatMap((f) => (JSON.parse(readFileSync(join(depsDir, f), 'utf8')).sources ?? []).map((source) => resolve(depsDir, source))),
    ...servedIds,
  ];
}

// The development server's stand-in for raw GitHub, for the fixture list it answers /plugins.json with: that list's
// commit and kim/phosphor-fog aren't on GitHub, so its files are served from here, at
// /dev-raw/<repo>/<commit>/<path>/<file> (src/plugins/market.js asks there when VITE_DEV_RAW is set). A path the list
// names gives the file's path in this checkout; any other, null.
const DEV_RAW_FOLDERS = { 'jejacks0n/phosphor': '.', 'kim/phosphor-fog': 'tests/fixtures/plugins/fog' };
export function devRawFile(url) {
  const { plugins } = JSON.parse(readFileSync(new URL('./tests/fixtures/plugin-list.json', import.meta.url), 'utf8'));
  for (const { repo, path, commit, manifest } of plugins) {
    for (const file of ['phosphor-plugin.json', manifest.script].filter(Boolean)) {
      const at = [path, file].filter(Boolean).join('/');
      if (url === `/${repo}/${commit}/${at}`) return fileURLToPath(new URL(`./${DEV_RAW_FOLDERS[repo]}/${at}`, import.meta.url));
    }
  }
  return null;
}

// virtual:official-opens: the extensions the official plugins' manifests say they open, sorted, each once, and nothing
// else of them (src/plugins/official.js), so no manifest's words or colors reach the app's bundle.
const OPENS_ID = 'virtual:official-opens';
export const officialOpens = () => ({
  name: 'phosphor-official-opens',
  resolveId: (id) => (id === OPENS_ID ? `\0${OPENS_ID}` : null),
  load(id) {
    if (id !== `\0${OPENS_ID}`) return null;
    const dir = fileURLToPath(new URL('./plugins/', import.meta.url));
    const opens = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(dir, d.name, 'phosphor-plugin.json')))
      .flatMap((d) => JSON.parse(readFileSync(join(dir, d.name, 'phosphor-plugin.json'), 'utf8')).opens ?? []);
    return `export default ${JSON.stringify([...new Set(opens)].sort())};`;
  },
});

// /help/index.json: the HELP tab's index, built from public/help/*.md (src/help/articles.js). The dev and test servers
// answer it afresh each time, so an edit shows at once; a build emits it, and a bad article fails the build.
export const helpIndex = () => {
  const dir = fileURLToPath(new URL('./public/help/', import.meta.url));
  const index = () => JSON.stringify(buildIndex(readdirSync(dir).filter((f) => f.endsWith('.md')).sort()
    .map((f) => ({ id: f.slice(0, -3), text: readFileSync(join(dir, f), 'utf8') }))));
  return {
    name: 'phosphor-help-index',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url.split('?')[0] !== '/help/index.json') return next();
        try {
          res.setHeader('Content-Type', 'application/json');
          res.end(index());
        } catch (error) {
          res.statusCode = 500;
          res.end(error.message);
        }
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'help/index.json', source: index() });
    },
  };
};

// The plugins and the alias the app's code is read with, which the tests (vitest.config.js) read it with too. Only
// these: the rest of the config below is for building and serving the app.
export const codePlugins = () => [
  vue(),
  officialOpens(),
  helpIndex(),
  VueI18nPlugin({
    include: [fileURLToPath(new URL('./src/i18n/locales/**', import.meta.url))],
    runtimeOnly: true,
    strictMessage: false,
  }),
];
// The Orca build (VITE_ORCA=1, docs/orca.md) is always laid out as a phone: a media query on the layout's breakpoint
// (desktopQuery and phoneQuery in src/social/config.js) is made one that always or never holds. Any other form of
// that breakpoint fails the build, so a new one can't be left following the frame's width. Other widths (a dialog's) stay.
const PHONE_MEDIA = {
  '(max-width: 768px)': 'all',
  '(min-width: 769px)': 'not all',
  '(any-pointer: fine) and (min-width: 769px)': 'not all',
};
export function phoneMedia(params) {
  if (params in PHONE_MEDIA) return PHONE_MEDIA[params];
  if (/76[89]px/.test(params)) throw new Error(`The Orca build can't lay out "@media ${params}" as a phone: add it to PHONE_MEDIA in vite.config.js.`);
  return params;
}
export const phoneLayout = { postcssPlugin: 'phosphor-phone-layout', AtRule: { media: (rule) => { rule.params = phoneMedia(rule.params); } } };

// The Orca build's page: it's always framed (Orca's editor), so the script that hides a framed page goes.
const FRAME_GUARD = "if (window.top !== window.self) document.documentElement.style.display = 'none';";
export function orcaPage(html) {
  if (!html.includes(FRAME_GUARD)) throw new Error('index.html no longer has the frame guard the Orca build takes out.');
  return html.replace(FRAME_GUARD, '');
}

// The plugins the Orca build ships (docs/orca.md), whose scripts Orca's frame can run: folders, each with its
// phosphor-plugin.json, separated as PATH's are (PHOSPHOR_ORCA_PLUGINS, set in .envrc). The page has their manifests and
// scripts as text (virtual:orca-plugins, which installs them), and each script is a file of its own named for its
// hash (plugins/<sha256>.js), which importScript loads: the one form of script the frame doesn't refuse. Every other
// build, and the tests, ship none. tell: the build says what it ships, none included.
export function orcaPlugins(folders = '', { tell = false } = {}) {
  const shipped = folders.split(delimiter).filter(Boolean).map((folder) => {
    const read = (name) => {
      try {
        return readFileSync(join(folder, name), 'utf8');
      } catch {
        throw new Error(`PHOSPHOR_ORCA_PLUGINS names ${folder}, which has no ${name}.`);
      }
    };
    const manifest = read('phosphor-plugin.json'), { script } = JSON.parse(manifest);
    return { manifest, script: script ? read(script) : null };
  });
  const ID = 'virtual:orca-plugins';
  return {
    name: 'phosphor-orca-plugins',
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load: (id) => (id === `\0${ID}` ? `export default ${JSON.stringify(shipped)};` : null),
    configResolved({ logger }) {
      if (!tell) return;
      const named = shipped.map(({ manifest }) => { const { id, version } = JSON.parse(manifest); return `${id} ${version}`; });
      logger.info(named.length ? `Orca: ships the plugins ${named.join(', ')}` : 'Orca: ships no plugins (PHOSPHOR_ORCA_PLUGINS names none; docs/orca.md)');
    },
    generateBundle() {
      for (const { script } of shipped) {
        if (script) this.emitFile({ type: 'asset', fileName: `plugins/${createHash('sha256').update(script, 'utf8').digest('hex')}.js`, source: script });
      }
    },
  };
}

export const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const build = buildInfo({ desktop: env.VITE_DESKTOP === '1' });
  const orca = env.VITE_ORCA === '1';

  return {
    plugins: [
      ...codePlugins(),
      orcaPlugins(orca ? env.PHOSPHOR_ORCA_PLUGINS ?? '' : '', { tell: orca }),
      // The Orca build: the plugin's editor in orca/editor/ (orca/orca-plugin.json names it), loaded from there by relative
      // addresses. No font library: its 2,400 files are past the 2,000 a plugin may hold (FontsPage leaves it out). Not
      // minified: Orca's check of a plugin's scripts can't parse Vite's minified main chunk ("Invalid scope depth at end of
      // file"), though browsers run it; unminified, it passes.
      orca && {
        name: 'phosphor-orca',
        apply: 'build',
        config: () => ({ base: './', build: { outDir: 'orca/editor', emptyOutDir: true, minify: false }, css: { postcss: { plugins: [phoneLayout] } } }),
        transformIndexHtml: { order: 'pre', handler: orcaPage },
        closeBundle() { rmSync(resolve('orca/editor/fonts/library'), { recursive: true, force: true }); },
      },
      {
        name: 'phosphor-build',
        transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'phosphor-build', content: `v${build.version} ${build.sha}` }, injectTo: 'head' }],
      },
      {
        // The web build's policy goes in _headers, made from the page as emitted so its script hashes match; the
        // desktop build, which has no host to send headers, keeps a <meta>.
        name: 'phosphor-csp',
        apply: 'build',
        enforce: 'post',
        transformIndexHtml: {
          order: 'post',
          handler: (html) => env.VITE_DESKTOP === '1' ? [{
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(html, env.VITE_SOCIAL_API || 'https://api.phosphor.work', { desktop: true }) },
            injectTo: 'head-prepend',
          }] : undefined,
        },
        generateBundle(options, bundle) {
          if (env.VITE_DESKTOP === '1' || orca) return;   // Orca's frame has its own policy
          const policy = contentSecurityPolicy(String(bundle['index.html'].source), env.VITE_SOCIAL_API || 'https://api.phosphor.work', { header: true });
          this.emitFile({ type: 'asset', fileName: '_headers', source: securityHeaders(policy) });
        },
      },
      {
        // vite preview serves dist/ without its _headers file, so the end-to-end tests would run with no policy.
        name: 'phosphor-preview-headers',
        configurePreviewServer(server) {
          const file = resolve(server.config.root, server.config.build.outDir, '_headers');
          if (!existsSync(file)) return;
          const headers = previewHeaders(readFileSync(file, 'utf8'));
          server.middlewares.use((req, res, next) => {
            headers.forEach(([name, value]) => res.setHeader(name, value));
            next();
          });
        },
      },
      {
        // licenses.json beside the page, which About lists: written with a build, answered by the development server.
        name: 'phosphor-licenses',
        configureServer(server) {
          server.middlewares.use('/licenses.json', (req, res) => {
            const graph = server.environments.client.moduleGraph;
            const ids = devModuleIds(join(server.config.cacheDir, 'deps'), graph.idToModuleMap.keys());
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(licenseNotices(ids)));
          });
        },
        generateBundle(_, bundle) {
          const { dependencies } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
          const ids = shippedModuleIds(bundle, [...this.getModuleIds()], Object.keys(dependencies));
          const notices = licenseNotices(ids, env.VITE_DESKTOP === '1' ? ['ws'] : []);
          this.emitFile({ type: 'asset', fileName: 'licenses.json', source: JSON.stringify(notices) });
        },
      },
      {
        // The marketplace's /plugins.json, which the deploy writes: the development server answers with the test fixture's
        // list, and its plugins' files at /dev-raw/ (devRawFile), where the page asks for them with VITE_DEV_RAW, which
        // only this sets. Nothing of it goes into a build, and the tests' own config doesn't load this one.
        name: 'phosphor-plugin-list',
        apply: 'serve',
        config: () => ({ define: { 'import.meta.env.VITE_DEV_RAW': JSON.stringify('1') } }),
        configureServer(server) {
          server.middlewares.use('/plugins.json', (req, res) => {
            res.setHeader('Content-Type', 'application/json');
            res.end(readFileSync(new URL('./tests/fixtures/plugin-list.json', import.meta.url)));
          });
          server.middlewares.use('/dev-raw', (req, res) => {
            const file = devRawFile(req.url);
            res.statusCode = file ? 200 : 404;
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.end(file ? readFileSync(file) : 'Not found');
          });
        },
      },
    ],
    define: {
      __BUILD__: JSON.stringify(build),
    },
    resolve: { alias },
    server: {
      allowedHosts: env.ALLOWED_HOSTS ? env.ALLOWED_HOSTS.split(',') : [],
    },
  };
});

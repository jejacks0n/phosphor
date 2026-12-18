import { defineConfig, configDefaults } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import { buildInfo, codePlugins, orcaPlugins, phoneLayout, alias } from './vite.config.js';
import { SOFTWARE_GL, launchWithout } from './tests/support/chromiumArgs.js';
import TimedSequencer from './tests/support/sequencer.js';

// The test layers (docs/testing.md): unit tests in Node for pure logic, and browser tests in Chromium
// for the store and everything that needs a real canvas or WebGL. Chromium runs on software WebGL
// (SwiftShader) on every machine, so a conversion gives the same cells locally and in CI. Adding
// WebKit later: another entry in the browser project's instances.
// Two connections in one machine (the room tests) reach each other by their addresses, not mDNS names.
// The unit tests alone (npm run test:unit, and CI's test job, which has no Chromium) don't launch one to ask it.
const projects = process.argv.flatMap((arg, i, all) => (arg === '--project' ? [all[i + 1]] : arg.startsWith('--project=') ? [arg.slice(10)] : []));
const unitOnly = projects.length > 0 && projects.every((name) => name === 'unit');
// A key's scroll jumps, with no animation: Chromium sometimes ends a key's smooth scroll without having moved the view
// (scrollend, no scroll, its size unchanged), once in some fifty runs of the file that presses them, on a busy machine.
const launchOptions = unitOnly ? {} : await launchWithout(['WebRtcHideLocalIpsWithMdns'], [...SOFTWARE_GL, '--disable-smooth-scrolling']);

const DESKTOP_TESTS = 'tests/browser/desktop-*.test.js';
const ORCA_TESTS = 'tests/browser/orca-*.test.js';
const browserTests = () => ({  // (fresh each time: Vitest names a project's instances in place)
  testTimeout: 20_000, // software WebGL on a small CI runner
  expect: { poll: { timeout: 10_000 } }, // PATIENT's: a wait for something to happen, on a loaded machine (tests/support/patience.js)
  browser: {
    enabled: true,
    headless: true,
    provider: playwright({ launchOptions }),
    instances: [{ browser: 'chromium' }],
  },
});

// An update run in CI would write references and pass whatever they say.
if (process.env.CI && process.env.UPDATE_REFERENCES === '1') throw new Error('Refusing to update reference files in CI');

export default defineConfig({
  plugins: [...codePlugins(), orcaPlugins()],
  resolve: { alias },
  define: {
    __UPDATE_REFERENCES__: JSON.stringify(process.env.UPDATE_REFERENCES === '1'), // tests/support/references.js
    __BUILD__: JSON.stringify(buildInfo()), // as the app is built (vite.config.js)
  },
  test: {
    // Coverage of src/ by the unit and browser tests, only with --coverage (scripts/coverage.mjs).
    coverage: { provider: 'v8', include: ['src/**/*.{js,vue}'], reporter: ['json'], reportsDirectory: 'coverage/vitest' },
    // CI's browser shards dealt by each file's time there (tests/support/sequencer.js), not by a hash of its path.
    sequence: { sequencer: TimedSequencer },
    projects: [
      {
        extends: true,
        test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.js'] },
      },
      {
        extends: true,
        test: { ...browserTests(), name: 'browser', include: ['tests/browser/**/*.test.js'], exclude: [...configDefaults.exclude, DESKTOP_TESTS, ORCA_TESTS], setupFiles: ['tests/support/noFilePickers.js', 'tests/support/patience.js'] },
      },
      // The desktop build's branches (import.meta.env.VITE_DESKTOP === '1'), in their own files.
      {
        extends: true,
        define: { 'import.meta.env.VITE_DESKTOP': JSON.stringify('1') },
        test: { ...browserTests(), name: 'browser-desktop', include: [DESKTOP_TESTS], setupFiles: ['tests/support/patience.js'] },
      },
      // Orca's editor's (import.meta.env.VITE_ORCA === '1'), likewise, its CSS laid out as a phone's as the build's is.
      {
        extends: true,
        define: { 'import.meta.env.VITE_ORCA': JSON.stringify('1') },
        css: { postcss: { plugins: [phoneLayout] } },
        test: { ...browserTests(), name: 'browser-orca', include: [ORCA_TESTS], setupFiles: ['tests/support/noFilePickers.js', 'tests/support/patience.js'] },
      },
    ],
  },
});

// The extensions the official plugins open (src/plugins/official.js) are those their manifests name.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { OFFICIAL_OPENS } from '../../src/plugins/official.js';

const plugins = new URL('../../plugins/', import.meta.url);

test('OFFICIAL_OPENS is the union of every official manifest\'s opens, sorted, each once', () => {
  const union = readdirSync(plugins, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => {
    try { return JSON.parse(readFileSync(new URL(`${d.name}/phosphor-plugin.json`, plugins), 'utf8')).opens ?? []; } catch { return []; }
  });
  assert.deepEqual([...OFFICIAL_OPENS], [...new Set(union)].sort());
  assert.ok(OFFICIAL_OPENS.includes('msg'));
  assert.ok(Object.isFrozen(OFFICIAL_OPENS));
});

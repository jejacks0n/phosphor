// CI's browser shards (--shard=i/n) dealt by how long each file took there, not by a hash of its path as Vitest's own
// are: the longest file first, each to the shard with the least time so far. The times are tests/support/browser-times.json,
// each file's median over main's last runs (node scripts/shard-times.mjs browser writes it); a file it doesn't have counts as
// the median of those it does. Without --shard, files run in Vitest's own order.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BaseSequencer } from 'vitest/node';

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// files: [{ key, ms }], each key once. The shards, each { ms, keys }: every key in exactly one, the same for the same files.
export function deal(files, count) {
  const shards = Array.from({ length: count }, () => ({ ms: 0, keys: [] }));
  const longestFirst = [...files].sort((a, b) => b.ms - a.ms || compare(a.key, b.key));
  for (const { key, ms } of longestFirst) {
    const least = shards.reduce((min, shard) => (shard.ms < min.ms ? shard : min));
    least.ms += ms;
    least.keys.push(key);
  }
  return shards;
}

export default class TimedSequencer extends BaseSequencer {
  #times;

  // The project and the file from the root: the same file can be in two projects.
  keyOf(spec) {
    return `${spec.project.name}:${this.fileOf(spec)}`;
  }

  fileOf(spec) {
    return path.relative(this.ctx.config.root, spec.moduleId).split(path.sep).join('/');
  }

  timeOf(spec) {
    if (!this.#times) {
      const table = JSON.parse(readFileSync(path.join(this.ctx.config.root, 'tests/support/browser-times.json'), 'utf8'));
      const sorted = Object.values(table).sort((a, b) => a - b);
      this.#times = { table, median: sorted[Math.floor(sorted.length / 2)] ?? 1 };
    }
    return this.#times.table[this.fileOf(spec)] ?? this.#times.median;
  }

  async shard(specs) {
    const { index, count } = this.ctx.config.shard;
    const byKey = new Map(specs.map((spec) => [this.keyOf(spec), spec]));
    const shards = deal(specs.map((spec) => ({ key: this.keyOf(spec), ms: this.timeOf(spec) })), count);
    return shards[index - 1].keys.map((key) => byKey.get(key));
  }

  // A shard's files longest first, so a long one doesn't start last; the projects in Vitest's own order (by name).
  async sort(specs) {
    if (!this.ctx.config.shard) return super.sort(specs);
    return [...specs].sort((a, b) => a.project.config.sequence.groupOrder - b.project.config.sequence.groupOrder
      || compare(a.project.name, b.project.name) || this.timeOf(b) - this.timeOf(a) || compare(this.keyOf(a), this.keyOf(b)));
  }
}

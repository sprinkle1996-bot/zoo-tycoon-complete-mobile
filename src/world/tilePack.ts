import type { CompactTileRecord } from '../engine/SaveManager';

/** Tiles as a list of the different kinds there are, and how many of which follow each other. */
export interface PackedTiles {
  kinds: CompactTileRecord[];
  /** Pairs: index of the kind, and how often it repeats. */
  runs: number[];
}

/** A big park is mostly the same few tiles over and over, which takes a fraction of the space this way. */
export function packTiles(tiles: readonly CompactTileRecord[]): PackedTiles {
  const index = new Map<string, number>();
  const kinds: CompactTileRecord[] = [];
  const runs: number[] = [];
  for (const t of tiles) {
    const key = JSON.stringify(t);
    let k = index.get(key);
    if (k === undefined) {
      k = kinds.length;
      kinds.push(t);
      index.set(key, k);
    }
    if (runs.length > 0 && runs[runs.length - 2] === k) runs[runs.length - 1]++;
    else runs.push(k, 1);
  }
  return { kinds, runs };
}

/** Undoes packTiles. Every record is only ever read from, so repeats can share one. */
export function unpackTiles(p: PackedTiles, size: number): CompactTileRecord[] {
  const out: CompactTileRecord[] = [];
  for (let i = 0; i + 1 < p.runs.length; i += 2) {
    const kind = p.kinds[p.runs[i]];
    const n = p.runs[i + 1];
    if (!kind || !(n > 0) || out.length + n > size) return [];
    for (let k = 0; k < n; k++) out.push(kind);
  }
  return out;
}

// Share concurrent reads without retaining their results after completion.
// A stream update starts a new generation for affected keys so a read already
// in flight cannot satisfy a refresh triggered by a newer update—without
// unnecessarily invalidating unrelated resources.
let globalGeneration = 0;
const keyGenerations = new Map<string, number>();

interface PendingReads {
  generation: number;
  latest: Promise<unknown>;
  active: number;
}
const pending = new Map<string, PendingReads>();

function currentGenerationFor(key: string): number {
  return Math.max(globalGeneration, keyGenerations.get(key) ?? 0);
}

export function invalidatePendingDataRequests(keyPrefixes?: string[]): void {
  if (!keyPrefixes || keyPrefixes.length === 0) {
    globalGeneration += 1;
    keyGenerations.clear();
    return;
  }
  const nextGen =
    Math.max(globalGeneration, ...Array.from(keyGenerations.values())) + 1;
  for (const key of pending.keys()) {
    if (keyPrefixes.some((prefix) => key.startsWith(prefix))) {
      keyGenerations.set(key, nextGen);
    }
  }
}

export function sharePendingDataRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const gen = currentGenerationFor(key);
  const existing = pending.get(key);
  if (existing && existing.generation === gen) return existing.latest as Promise<T>;
  const reads = existing ?? { generation: gen, latest: Promise.resolve(), active: 0 };
  reads.generation = gen;
  reads.active += 1;
  let loaded: Promise<T>;
  try {
    loaded = load();
  } catch (error) {
    loaded = Promise.reject(error);
  }
  const request: Promise<T> = loaded.then(
    (value) => (reads.latest === request ? value : (reads.latest as Promise<T>)),
    (error: unknown) => {
      if (reads.latest !== request) return reads.latest as Promise<T>;
      throw error;
    },
  ).finally(() => {
    reads.active -= 1;
    if (reads.active === 0 && pending.get(key) === reads) {
      pending.delete(key);
      keyGenerations.delete(key);
    }
  });
  reads.latest = request;
  pending.set(key, reads);
  return request;
}

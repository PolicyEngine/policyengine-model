import { useSyncExternalStore } from 'react';

export type Read<Result> =
  | { phase: 'loading' }
  | { phase: 'ready'; result: Result }
  | { phase: 'failed'; message: string };

type Reads<Result> = ReadonlyMap<string, Read<Result>>;

export interface ReadStore<Result> {
  current: () => Reads<Result>;
  record: (entries: Iterable<readonly [string, Read<Result>]>) => void;
  subscribe: (onChange: () => void) => () => void;
}

/** Answers by key, kept until the page is loaded again. */
export function createReadStore<Result>(): ReadStore<Result> {
  let reads: Reads<Result> = new Map();
  const listeners = new Set<() => void>();
  return {
    current: () => reads,
    record(entries) {
      reads = new Map([...reads, ...entries]);
      listeners.forEach((notify) => notify());
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => { listeners.delete(onChange); };
    },
  };
}

/** The store's answers, rendering again whenever one arrives. */
export function useReads<Result>(store: ReadStore<Result>): Reads<Result> {
  return useSyncExternalStore(store.subscribe, store.current, store.current);
}

/** Record that `key` is loading, then its answer or the reason it failed. */
export async function readInto<Result>(
  store: ReadStore<Result>, key: string, read: () => Promise<Result>,
): Promise<void> {
  store.record([[key, { phase: 'loading' }]]);
  try {
    const result = await read();
    store.record([[key, { phase: 'ready', result }]]);
  } catch (error) {
    store.record([[key, { phase: 'failed', message: error instanceof Error ? error.message : String(error) }]]);
  }
}

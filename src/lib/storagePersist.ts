/**
 * Meetings and audio live only in IndexedDB, which the browser may evict under
 * storage pressure unless the origin is granted persistent storage. After the
 * first meeting is saved we ask once, automatically, and remember the outcome
 * so Settings can show it.
 */
export const PERSIST_KEY = 'tc-meeting:storage-persist-v1';

export type PersistOutcome = 'granted' | 'denied' | 'failed';
export interface PersistRecord { outcome: PersistOutcome; at: number }

type StorageLike = Pick<StorageManager, 'persist' | 'persisted'>;

function isOutcome(value: unknown): value is PersistOutcome {
  return value === 'granted' || value === 'denied' || value === 'failed';
}

export function loadPersistRecord(): PersistRecord | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PERSIST_KEY) ?? 'null') as Partial<PersistRecord> | null;
    if (raw && isOutcome(raw.outcome) && typeof raw.at === 'number') return { outcome: raw.outcome, at: raw.at };
  } catch { /* Corrupt or unavailable storage means no record. */ }
  return null;
}

function saveRecord(outcome: PersistOutcome): PersistRecord {
  const record = { outcome, at: Date.now() };
  try { localStorage.setItem(PERSIST_KEY, JSON.stringify(record)); } catch { /* Storage may be disabled. */ }
  return record;
}

let inFlight: Promise<PersistRecord | null> | undefined;

/**
 * Request persistent storage once per browser profile. Resolves to the stored
 * record, or null when the API is missing. Never rejects.
 */
export function requestPersistentStorageOnce(storage: StorageLike | null | undefined = globalThis.navigator?.storage): Promise<PersistRecord | null> {
  const existing = loadPersistRecord();
  if (existing) return Promise.resolve(existing);
  if (inFlight) return inFlight;
  if (!storage || typeof storage.persist !== 'function') return Promise.resolve(null);
  const manager: StorageLike = storage;
  const task = (async () => {
    try {
      if (typeof manager.persisted === 'function' && await manager.persisted()) return saveRecord('granted');
      return saveRecord(await manager.persist() ? 'granted' : 'denied');
    } catch {
      return saveRecord('failed');
    }
  })();
  inFlight = task;
  void task.finally(() => { if (inFlight === task) inFlight = undefined; });
  return task;
}

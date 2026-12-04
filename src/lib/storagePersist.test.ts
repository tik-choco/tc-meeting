import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPersistRecord, PERSIST_KEY, requestPersistentStorageOnce } from './storagePersist';

function mockStorage(opts: { persisted?: boolean; persist?: boolean | Error } = {}) {
  return {
    persisted: vi.fn(async () => opts.persisted ?? false),
    persist: vi.fn(async () => { if (opts.persist instanceof Error) throw opts.persist; return opts.persist ?? true; }),
  };
}

describe('requestPersistentStorageOnce', () => {
  beforeEach(() => localStorage.clear());

  it('asks the browser once and remembers the result', async () => {
    const storage = mockStorage({ persist: true });
    const [first, concurrent] = await Promise.all([requestPersistentStorageOnce(storage), requestPersistentStorageOnce(storage)]);
    expect(first?.outcome).toBe('granted');
    expect(concurrent).toEqual(first);
    expect(await requestPersistentStorageOnce(storage)).toEqual(first);
    expect(storage.persist).toHaveBeenCalledOnce();
    expect(loadPersistRecord()?.outcome).toBe('granted');
  });

  it('records a denial and does not ask again', async () => {
    const storage = mockStorage({ persist: false });
    expect((await requestPersistentStorageOnce(storage))?.outcome).toBe('denied');
    await requestPersistentStorageOnce(storage);
    expect(storage.persist).toHaveBeenCalledOnce();
  });

  it('skips the prompt when storage is already persistent', async () => {
    const storage = mockStorage({ persisted: true });
    expect((await requestPersistentStorageOnce(storage))?.outcome).toBe('granted');
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('is skipped when the API is missing', async () => {
    expect(await requestPersistentStorageOnce(null)).toBeNull();
    expect(await requestPersistentStorageOnce({} as never)).toBeNull();
    expect(localStorage.getItem(PERSIST_KEY)).toBeNull();
  });

  it('catches failures and records them', async () => {
    const storage = mockStorage({ persist: new Error('boom') });
    await expect(requestPersistentStorageOnce(storage)).resolves.toMatchObject({ outcome: 'failed' });
    storage.persisted.mockRejectedValueOnce(new Error('boom'));
    localStorage.clear();
    await expect(requestPersistentStorageOnce(storage)).resolves.toMatchObject({ outcome: 'failed' });
  });

  it('ignores a corrupt stored record', () => {
    localStorage.setItem(PERSIST_KEY, '{nope');
    expect(loadPersistRecord()).toBeNull();
    localStorage.setItem(PERSIST_KEY, JSON.stringify({ outcome: 'maybe', at: 1 }));
    expect(loadPersistRecord()).toBeNull();
  });
});

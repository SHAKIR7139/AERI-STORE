import { ProductDraft, BrandDraft, SyncLogEntry } from '../types';

const DB_NAME = 'aeri_owner_offline_db';
const DB_VERSION = 2;
const DRAFTS_STORE = 'product_drafts';
const BRAND_DRAFTS_STORE = 'brand_drafts';
const HISTORY_STORE = 'sync_history';
const LS_HISTORY_KEY = 'aeri_sync_history_backup_v1';

let dbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not supported in this browser.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRAFTS_STORE)) {
        db.createObjectStore(DRAFTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BRAND_DRAFTS_STORE)) {
        db.createObjectStore(BRAND_DRAFTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(HISTORY_STORE)) {
        db.createObjectStore(HISTORY_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open offline IndexedDB storage.'));
    };
  });

  return dbPromise;
}

function txDone<T>(tx: IDBTransaction, value?: T): Promise<T> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(value as T);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
  });
}

function readLsHistory(): SyncLogEntry[] {
  try {
    const raw = localStorage.getItem(LS_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLsHistory(entries: SyncLogEntry[]): void {
  try {
    const trimmed = entries
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 120);
    localStorage.setItem(LS_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore localStorage quota errors; IndexedDB holds full store
  }
}

export async function getAllProductDrafts(): Promise<ProductDraft[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DRAFTS_STORE, 'readonly');
      const store = tx.objectStore(DRAFTS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as ProductDraft[]) : [];
        resolve(list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      };
      req.onerror = () => reject(req.error || new Error('Failed to load offline drafts.'));
    });
  } catch (err) {
    console.warn('Could not read product drafts from IndexedDB:', err);
    return [];
  }
}

export async function saveProductDraft(draft: ProductDraft): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(DRAFTS_STORE, 'readwrite');
  const store = tx.objectStore(DRAFTS_STORE);
  store.put(draft);
  await txDone(tx);
}

export async function deleteProductDraft(id: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(DRAFTS_STORE, 'readwrite');
    tx.objectStore(DRAFTS_STORE).delete(id);
    await txDone(tx);
  } catch (err) {
    console.warn('Could not delete draft from IndexedDB:', err);
  }
}

export async function getAllBrandDrafts(): Promise<BrandDraft[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(BRAND_DRAFTS_STORE, 'readonly');
      const store = tx.objectStore(BRAND_DRAFTS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as BrandDraft[]) : [];
        resolve(list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      };
      req.onerror = () => reject(req.error || new Error('Failed to load offline brand drafts.'));
    });
  } catch (err) {
    console.warn('Could not read brand drafts from IndexedDB:', err);
    return [];
  }
}

export async function saveBrandDraft(draft: BrandDraft): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(BRAND_DRAFTS_STORE, 'readwrite');
  tx.objectStore(BRAND_DRAFTS_STORE).put(draft);
  await txDone(tx);
}

export async function deleteBrandDraft(id: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(BRAND_DRAFTS_STORE, 'readwrite');
    tx.objectStore(BRAND_DRAFTS_STORE).delete(id);
    await txDone(tx);
  } catch (err) {
    console.warn('Could not delete brand draft from IndexedDB:', err);
  }
}

export async function getAllSyncHistory(): Promise<SyncLogEntry[]> {
  try {
    const db = await openOfflineDb();
    const entries = await new Promise<SyncLogEntry[]>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, 'readonly');
      const req = tx.objectStore(HISTORY_STORE).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as SyncLogEntry[]) : [];
        resolve(list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      };
      req.onerror = () => reject(req.error || new Error('Failed to read sync history.'));
    });
    if (entries.length > 0) return entries;
    return readLsHistory();
  } catch {
    return readLsHistory();
  }
}

export async function upsertSyncHistory(entry: SyncLogEntry): Promise<void> {
  const existingLs = readLsHistory();
  writeLsHistory([entry, ...existingLs.filter((e) => e.id !== entry.id)]);

  try {
    const db = await openOfflineDb();
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    tx.objectStore(HISTORY_STORE).put(entry);
    await txDone(tx);
  } catch (err) {
    console.warn('Could not save sync history to IndexedDB:', err);
  }
}

export async function deleteSyncHistory(id: string): Promise<void> {
  const existingLs = readLsHistory();
  writeLsHistory(existingLs.filter((e) => e.id !== id));

  try {
    const db = await openOfflineDb();
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    tx.objectStore(HISTORY_STORE).delete(id);
    await txDone(tx);
  } catch (err) {
    console.warn('Could not delete sync history from IndexedDB:', err);
  }
}

export async function clearFailedDraftsAndHistory(): Promise<{
  removedProductIds: string[];
  removedBrandIds: string[];
}> {
  const [productDrafts, brandDrafts, history] = await Promise.all([
    getAllProductDrafts(),
    getAllBrandDrafts(),
    getAllSyncHistory(),
  ]);

  const removedProductIds = productDrafts
    .filter((d) => d.syncStatus === 'failed')
    .map((d) => d.id);
  const removedBrandIds = brandDrafts
    .filter((d) => d.syncStatus === 'failed')
    .map((d) => d.id);
  const failedHistoryIds = new Set(
    history.filter((h) => h.status === 'failed').map((h) => h.id)
  );
  removedProductIds.forEach((id) => failedHistoryIds.add(id));
  removedBrandIds.forEach((id) => failedHistoryIds.add(id));

  await Promise.all([
    ...removedProductIds.map((id) => deleteProductDraft(id)),
    ...removedBrandIds.map((id) => deleteBrandDraft(id)),
    ...Array.from(failedHistoryIds).map((id) => deleteSyncHistory(id)),
  ]);

  return { removedProductIds, removedBrandIds };
}


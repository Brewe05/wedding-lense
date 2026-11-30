/**
 * Copies photos to the couple's Google Drive through their own Apps Script
 * web app (see google-drive/Code.gs). Failed uploads (no signal, too many
 * guests at once) wait in the phone's IndexedDB and are retried later.
 */
import type { DriveSettings } from '../types';
import { safeFileName } from './utils';

export interface DriveItem {
  /** Firestore photo id; also part of the file name, used to find gaps. */
  id: string;
  event: string;
  name: string;
  data: string;
  description?: string;
}

interface QueuedItem extends DriveItem {
  url: string;
  key: string;
  tries: number;
}

type DriveResponse = { ok: boolean; error?: string; names?: string[]; url?: string; folder?: string; duplicate?: boolean };

export function driveReady(d: DriveSettings | undefined): d is DriveSettings {
  return !!d && d.enabled && /^https:\/\/script\.google(usercontent)?\.com\//.test(d.url.trim()) && !!d.key.trim();
}

export function driveFileName(p: { id: string; guestName: string; createdAt: string }): string {
  const stamp = (p.createdAt || new Date().toISOString()).slice(0, 19).replace('T', '_').replace(/:/g, '-');
  return `${stamp}_${safeFileName(p.guestName)}_${p.id}.jpg`;
}

/** One request to the Apps Script. Uses text/plain so the browser sends it without a CORS preflight. */
export async function callDrive(url: string, payload: Record<string, unknown>, timeoutMs = 60_000): Promise<DriveResponse> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
      redirect: 'follow',
    });
    const text = await res.text();
    let json: DriveResponse;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(
        text.includes('accounts.google.com') || text.includes('<html')
          ? 'Google returned a login page. Redeploy the script with "Who has access: Anyone".'
          : `Unexpected reply from Google (${res.status})`,
      );
    }
    if (!json.ok) throw new Error(json.error || 'Upload refused');
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export function uploadToDrive(d: DriveSettings, item: DriveItem) {
  return callDrive(d.url, { key: d.key.trim(), event: item.event, name: item.name, data: item.data, description: item.description });
}

// ---------- Offline queue (IndexedDB) ----------

const DB_NAME = 'wedding-lens';
const STORE = 'driveQueue';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

let processing = false;

/** Upload everything waiting in the queue. Safe to call often. */
export async function processDriveQueue(): Promise<void> {
  if (processing || typeof indexedDB === 'undefined' || !navigator.onLine) return;
  processing = true;
  try {
    const items = (await withStore('readonly', (s) => s.getAll())) as QueuedItem[];
    for (const item of items) {
      try {
        await callDrive(item.url, { key: item.key, event: item.event, name: item.name, data: item.data, description: item.description });
        await withStore('readwrite', (s) => s.delete(item.id));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const permanent = /secret key|Not an image|too large/i.test(msg);
        if (permanent || item.tries >= 20) {
          console.warn('Giving up on Drive upload', item.name, msg);
          await withStore('readwrite', (s) => s.delete(item.id));
        } else {
          await withStore('readwrite', (s) => s.put({ ...item, tries: item.tries + 1 }));
          break; // probably offline or busy: try again later
        }
      }
    }
  } catch (err) {
    console.warn('Drive queue unavailable', err);
  } finally {
    processing = false;
  }
}

/** Queue a photo for Drive and start uploading in the background. */
export async function queueDriveUpload(d: DriveSettings, item: DriveItem): Promise<void> {
  if (!driveReady(d)) return;
  const queued: QueuedItem = { ...item, url: d.url.trim(), key: d.key.trim(), tries: 0 };
  try {
    await withStore('readwrite', (s) => s.put(queued));
  } catch {
    // No IndexedDB (rare private modes): try once directly.
    uploadToDrive(d, item).catch((err) => console.warn('Drive upload failed', err));
    return;
  }
  void processDriveQueue();
}

let started = false;
/** Retry waiting uploads when the app opens, when signal returns, and every few minutes. */
export function startDriveQueue() {
  if (started) return;
  started = true;
  void processDriveQueue();
  window.addEventListener('online', () => void processDriveQueue());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void processDriveQueue();
  });
  setInterval(() => void processDriveQueue(), 3 * 60_000);
}

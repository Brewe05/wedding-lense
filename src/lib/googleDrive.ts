/**
 * Copies guest photos into the signed-in couple's own Google Drive.
 *
 * The couple grants access once with Google (scope drive.file: the app can only
 * see the files and folders it created itself, nothing else in their Drive).
 * Google gives a website such access for about an hour at a time and only while
 * the person is on the site, so copying runs while a couple's dashboard is open
 * and catches up on anything missing the next time.
 */
import { GoogleAuthProvider, reauthenticateWithPopup, type User } from 'firebase/auth';
import type { Photo } from '../types';
import { safeFileName, store } from './utils';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const ROOT_FOLDER = 'Wedding Lens Photos';
const API = 'https://www.googleapis.com/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveToken {
  email: string;
  token: string;
  expiresAt: number;
}

/** Thrown when Google no longer accepts the access (expired or revoked). */
export class DriveAuthError extends Error {}

const tokenKey = 'wl:driveToken';

export function loadToken(email: string | null | undefined): DriveToken | null {
  try {
    const raw = sessionStorage.getItem(tokenKey);
    const t = raw ? (JSON.parse(raw) as DriveToken) : null;
    return t && email && t.email === email.toLowerCase() && t.expiresAt > Date.now() ? t : null;
  } catch {
    return null;
  }
}

function saveToken(t: DriveToken | null) {
  try {
    if (t) sessionStorage.setItem(tokenKey, JSON.stringify(t));
    else sessionStorage.removeItem(tokenKey);
  } catch {
    /* private mode: keep it in memory only */
  }
}

/**
 * Opens Google's permission window for the signed-in account (it cannot be
 * swapped for another account there). Must be called from a button tap.
 */
export async function requestDriveAccess(user: User): Promise<DriveToken> {
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  if (user.email) provider.setCustomParameters({ login_hint: user.email });
  let result;
  try {
    result = await reauthenticateWithPopup(user, provider);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/user-mismatch') throw new Error(`Please choose ${user.email} in the Google window (the account you are signed in with).`);
    if (code === 'auth/popup-blocked') throw new Error('The Google window was blocked. Allow pop-ups for this site and try again.');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw new Error('The Google window was closed before giving access.');
    throw err;
  }
  const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  if (!token) throw new Error('Google did not return Drive access. Please try again.');

  // The person can untick the Drive box in Google's window: check it was really given.
  const info = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`).then((r) => r.json());
  if (!String(info.scope || '').split(' ').includes(DRIVE_SCOPE)) {
    throw new Error('Google Drive access was not ticked. Press Connect again and allow "See, edit, create… Google Drive files that you use with this app".');
  }
  const t: DriveToken = {
    email: (user.email ?? '').toLowerCase(),
    token,
    // Google's tokens last an hour; stop a few minutes early.
    expiresAt: Date.now() + Math.max(60, Number(info.expires_in) || 3600) * 1000 - 5 * 60_000,
  };
  saveToken(t);
  return t;
}

export function forgetDriveAccess(revoke = false) {
  try {
    const raw = sessionStorage.getItem(tokenKey);
    const t = raw ? (JSON.parse(raw) as DriveToken) : null;
    if (revoke && t) void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.token)}`, { method: 'POST' }).catch(() => undefined);
  } catch {
    /* ignore */
  }
  saveToken(null);
}

async function driveFetch(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  if (res.status === 401) throw new DriveAuthError('Google Drive access expired');
  if (!res.ok) {
    let msg = `Google Drive error ${res.status}`;
    try {
      msg = (await res.json()).error?.message || msg;
    } catch {
      /* not JSON */
    }
    throw new Error(msg);
  }
  return res.json();
}

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/** Finds (or creates) a folder made by this app; remembered per account. */
export async function ensureFolder(token: string, email: string, name: string, parentId?: string): Promise<string> {
  const cacheKey = `wl:driveFolder:${email}:${parentId ?? 'root'}:${name}`;
  const cached = store.get<string | null>(cacheKey, null);
  if (cached) {
    try {
      const f = await driveFetch(token, `${API}/files/${cached}?fields=id,trashed`);
      if (!f.trashed) return cached;
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
    }
  }
  const query = [`mimeType='${FOLDER_MIME}'`, `name='${q(name)}'`, 'trashed=false', parentId ? `'${parentId}' in parents` : `'root' in parents`].join(' and ');
  const found = await driveFetch(token, `${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1`);
  let id: string | undefined = found.files?.[0]?.id;
  if (!id) {
    const created = await driveFetch(token, `${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: parentId ? [parentId] : undefined }),
    });
    id = created.id as string;
  }
  store.set(cacheKey, id);
  return id;
}

export async function listFileNames(token: string, folderId: string): Promise<Set<string>> {
  const names = new Set<string>();
  let pageToken = '';
  do {
    const query = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const res = await driveFetch(
      token,
      `${API}/files?q=${query}&fields=nextPageToken,files(name)&pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
    );
    for (const f of res.files ?? []) names.add(f.name);
    pageToken = res.nextPageToken ?? '';
  } while (pageToken);
  return names;
}

export function driveFileName(p: { id: string; guestName: string; createdAt: string }): string {
  const stamp = (p.createdAt || new Date().toISOString()).slice(0, 19).replace('T', '_').replace(/:/g, '-');
  return `${stamp}_${safeFileName(p.guestName)}_${p.id}.jpg`;
}

/** Uploads one photo; `dataUrl` is the full photo (see lib/photos loadFullPhoto). */
export async function uploadPhoto(token: string, folderId: string, p: Photo, dataUrl: string): Promise<void> {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(dataUrl);
  if (!m) return; // not a stored photo (e.g. an old link): nothing to copy
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  const boundary = 'wl' + Math.random().toString(36).slice(2);
  const meta = {
    name: driveFileName(p),
    parents: [folderId],
    description: [p.guestName, p.challenge].filter(Boolean).join(' · ').slice(0, 1000),
  };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${boundary}\r\nContent-Type: ${m[1]}\r\n\r\n`,
    bytes,
    `\r\n--${boundary}--`,
  ]);
  await driveFetch(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;

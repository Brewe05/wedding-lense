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
import { store } from './utils';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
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

/*
 * Layout in the couple's Drive:
 *   📁 <wedding name>                  (one per event)
 *      📁 <guest name>                 (one per guest)
 *         🖼 <challenge> (HH.MM.SS).jpg
 * Folders and photos carry hidden tags (appProperties), so they are found again
 * even if the couple renames them, and no photo is ever copied twice.
 */

/** Finds (or creates) the app folder with this hidden tag; remembered per account. */
export async function ensureFolder(
  token: string,
  email: string,
  folder: { tag: string; name: string; parentId?: string },
): Promise<string> {
  const cacheKey = `wl:driveFolder:${email}:${folder.tag}`;
  const cached = store.get<string | null>(cacheKey, null);
  if (cached) {
    try {
      const f = await driveFetch(token, `${API}/files/${cached}?fields=id,trashed`);
      if (!f.trashed) return cached;
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
    }
  }
  const query = [`mimeType='${FOLDER_MIME}'`, 'trashed=false', `appProperties has { key='wl_tag' and value='${q(folder.tag)}' }`].join(' and ');
  const found = await driveFetch(token, `${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1`);
  let id: string | undefined = found.files?.[0]?.id;
  if (!id) {
    let name = cleanName(folder.name, 'Wedding photos');
    if (folder.parentId) {
      // Two different guests with the same name: "Ann" and "Ann (2)".
      const sameQuery = [`'${folder.parentId}' in parents`, `mimeType='${FOLDER_MIME}'`, 'trashed=false', `name contains '${q(name)}'`].join(' and ');
      const same = await driveFetch(token, `${API}/files?q=${encodeURIComponent(sameQuery)}&fields=files(name)&pageSize=100`);
      const taken = new Set<string>((same.files ?? []).map((f: { name: string }) => f.name));
      if (taken.has(name)) {
        let i = 2;
        while (taken.has(`${name} (${i})`)) i++;
        name = `${name} (${i})`;
      }
    }
    const created = await driveFetch(token, `${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        parents: folder.parentId ? [folder.parentId] : undefined,
        appProperties: { wl_tag: folder.tag },
      }),
    });
    id = created.id as string;
  }
  store.set(cacheKey, id);
  return id;
}

export const weddingFolderTag = (appId: string) => `wedding:${appId}`;
export const guestFolderTag = (appId: string, guestId: string) => `guest:${appId}:${guestId}`.slice(0, 100);

/**
 * Everything of this event already in Drive (in any folder, not in the bin), as
 * keys: "photo:<id>", "voice:<id>", "msg:<id>" and "note:<guestId>" (see itemKey).
 */
export async function listCopiedItems(token: string, appId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  let pageToken = '';
  do {
    const query = encodeURIComponent(`appProperties has { key='wl_event' and value='${q(appId)}' } and trashed=false`);
    const res = await driveFetch(
      token,
      `${API}/files?q=${query}&fields=nextPageToken,files(appProperties)&pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
    );
    for (const f of res.files ?? []) {
      // Photos are tagged wl_photo (also by earlier versions); everything else wl_item.
      if (f.appProperties?.wl_photo) ids.add(itemKey('photo', f.appProperties.wl_photo));
      if (f.appProperties?.wl_item) ids.add(f.appProperties.wl_item);
    }
    pageToken = res.nextPageToken ?? '';
  } while (pageToken);
  return ids;
}

/** Drive allows almost any name; just tidy it up. */
function cleanName(s: string, fallback: string) {
  const t = String(s || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return t || fallback;
}

export type ItemKind = 'photo' | 'voice' | 'msg' | 'note';
/** How an item is recognised in Drive (photos: their wl_photo tag, the rest: wl_item). */
export const itemKey = (kind: ItemKind, id: string) => `${kind}:${id}`.slice(0, 80);

/** " (18.30.05)": the local time something was taken or written. */
function timeTag(iso: string): string {
  const d = new Date(iso || Date.now());
  return isNaN(d.getTime()) ? '' : ` (${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('.')})`;
}

/** "Capture a toast mid-cheers (18.30.05).jpg" (the photo's local time). */
export function driveFileName(p: { challenge?: string; createdAt: string }): string {
  return `${cleanName(p.challenge ?? '', 'No challenge')}${timeTag(p.createdAt)}.jpg`;
}

/** "Voice note (18.30.05).m4a", "Message (18.30.05).txt", ... */
export const driveItemName = (label: string, createdAt: string, ext: string) => `${label}${timeTag(createdAt)}.${ext}`;

function dataUrlBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+)(?:;[^,;]*)*;base64,(.+)$/i.exec(dataUrl);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: m[1], bytes };
}

/** Uploads one file into a folder, with hidden tags so it is found again and never copied twice. */
async function uploadFile(
  token: string,
  file: { folderId: string; name: string; description: string; mime: string; content: Uint8Array | string; tags: Record<string, string> },
): Promise<void> {
  const boundary = 'wl' + Math.random().toString(36).slice(2);
  const meta = {
    name: file.name,
    parents: [file.folderId],
    description: file.description.slice(0, 1000),
    appProperties: file.tags,
  };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${boundary}\r\nContent-Type: ${file.mime}\r\n\r\n`,
    file.content as BlobPart,
    `\r\n--${boundary}--`,
  ]);
  await driveFetch(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}

/** Uploads one photo into its guest folder; `dataUrl` is the full photo (see lib/photos loadFullPhoto). */
export async function uploadPhoto(token: string, folderId: string, appId: string, p: Photo, dataUrl: string): Promise<void> {
  const data = dataUrlBytes(dataUrl);
  if (!data || !data.mime.startsWith('image/')) return; // not a stored photo (e.g. an old link): nothing to copy
  const taken = new Date(p.createdAt);
  await uploadFile(token, {
    folderId,
    name: driveFileName(p),
    description: [`Taken by ${p.guestName}`, p.challenge ? `Challenge: ${p.challenge}` : '', isNaN(taken.getTime()) ? '' : taken.toLocaleString()]
      .filter(Boolean)
      .join('\n'),
    mime: data.mime,
    content: data.bytes,
    tags: { wl_event: appId.slice(0, 50), wl_photo: p.id.slice(0, 60) },
  });
}

/** Uploads a voice note (as a data URL) or a written text into a guest folder. */
export async function uploadItem(
  token: string,
  folderId: string,
  appId: string,
  item: { kind: Exclude<ItemKind, 'photo'>; id: string; name: string; description: string; dataUrl?: string; text?: string },
): Promise<void> {
  let mime = 'text/plain; charset=UTF-8';
  let content: Uint8Array | string = item.text ?? '';
  if (item.dataUrl) {
    const data = dataUrlBytes(item.dataUrl);
    if (!data) return; // not stored in the app (e.g. an old link): nothing to copy
    mime = data.mime;
    content = data.bytes;
  }
  await uploadFile(token, {
    folderId,
    name: item.name,
    description: item.description,
    mime,
    content,
    tags: { wl_event: appId.slice(0, 50), wl_item: itemKey(item.kind, item.id) },
  });
}

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;

import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, writeBatch, type WriteBatch } from 'firebase/firestore';
import { db } from '../firebase';
import type { Guest, GuestbookEntry, Photo, Settings } from '../types';
import {
  DriveAuthError,
  driveItemName,
  ensureFolder,
  folderUrl,
  forgetDriveAccess,
  guestFolderTag,
  itemKey,
  listCopiedItems,
  loadToken,
  requestDriveAccess,
  uploadItem,
  uploadPhoto,
  weddingFolderTag,
  type DriveToken,
} from './googleDrive';
import { loadFullPhoto } from './photos';
import { extensionForMime } from './media';
import { formatDateTime } from './utils';
import { loadVoiceNote } from '../components/VoiceNote';
import { toast } from './toast';

export type DriveStatus = 'off' | 'other-account' | 'scheduled' | 'needs-access' | 'syncing' | 'done' | 'error';

export interface DriveSync {
  status: DriveStatus;
  /** The couple account whose Drive gets the photos ('' when off). */
  account: string;
  myEmail: string;
  /** Photos, voice notes, messages and notes already in Drive / to copy in total. */
  copied: number;
  total: number;
  folderLink: string | null;
  error: string | null;
  connecting: boolean;
  connect: () => Promise<void>;
  stop: () => void;
  /** Full photos and voice notes that are safely in Drive and can be removed from Firebase. */
  freeable: number;
  /** Drive is connected on this device, so Drive can be checked before removing anything. */
  canFree: boolean;
  freeing: boolean;
  /** `auto`: started by the storage check (see lib/useStorageUsage), not by a button. */
  freeUp: (auto?: boolean) => Promise<void>;
  /** Photos, messages, voice notes and notes that are in Drive and could be deleted from Firebase completely. */
  cleanable: number;
  /** Deletes from Firebase everything Google Drive has (checked first), including previews and messages. */
  cleanUp: () => Promise<void>;
  /** The couple's copying window: copying only runs between these times. */
  window: { from?: string; until?: string; open: boolean };
  /** Checks Google Drive (not memory) has everything of this event; copies what is missing first. */
  checkComplete: () => Promise<boolean>;
}

interface Args {
  user: User | null;
  appId: string;
  appName: string;
  photos: Photo[];
  entries: GuestbookEntry[];
  guests: Guest[];
  settings: Settings;
  patchSettings: (fn: (s: Settings) => Settings) => void;
  /** The owner removed this event: copy everything now, whatever the time window says. */
  removing: boolean;
}

/** When copying is allowed: from syncFrom (or the wedding start) until syncUntil. */
export function copyWindow(d: Settings['drive'], now = Date.now()) {
  const from = d.syncFrom || d.weddingStart;
  const until = d.syncUntil;
  const open = (!from || now >= Date.parse(from)) && (!until || now <= Date.parse(until));
  return { from, until, open };
}

/** One thing to copy into a guest's folder. */
interface SyncItem {
  key: string;
  guestId: string;
  guestName: string;
  /** Uploads it; returns false when it is still on its way from the guest's phone. */
  copy: (token: string, folderId: string) => Promise<boolean>;
}

// Photos whose full version is in Firebase (not old links to elsewhere, not already moved to Drive).
const photoInFirebase = (p: Photo) => !p.fullInDrive && (!!p.thumb || !!p.url?.startsWith('data:image/'));
// Voice notes stored in Firebase (not old links, not already moved to Drive).
const voiceInFirebase = (e: GuestbookEntry) => !!e.hasAudio && !e.audioInDrive && !e.audioUrl;

/** Is everything of this guestbook entry (its text and its voice note) in Drive? */
function entryInDrive(e: GuestbookEntry, inDrive: Set<string>) {
  const text = !!(e.message || e.transcription || '').trim();
  const voice = !!e.hasAudio && !e.audioUrl;
  if (!text && !voice) return false;
  return (!text || inDrive.has(itemKey('msg', e.id))) && (!voice || inDrive.has(itemKey('voice', e.id)));
}

/** Firebase documents of this event whose contents are all in Drive (for "Clean up space"). */
function cleanablePaths(appId: string, d: { photos: Photo[]; entries: GuestbookEntry[]; guests: Guest[] }, inDrive: Set<string>): string[] {
  const base = `apps/${appId}`;
  const paths: string[] = [];
  for (const p of d.photos) {
    if (inDrive.has(itemKey('photo', p.id))) paths.push(`${base}/photos/${p.id}`, `${base}/photoFull/${p.id}`);
  }
  for (const e of d.entries) {
    if (entryInDrive(e, inDrive)) paths.push(`${base}/guestbook/${e.id}`, `${base}/guestbookAudio/${e.id}`);
  }
  for (const g of d.guests) {
    if (g.letter?.trim() && inDrive.has(itemKey('note', g.id))) paths.push(`${base}/guests/${g.id}`);
  }
  return paths;
}

function cleanableCount(photos: Photo[], entries: GuestbookEntry[], guests: Guest[], inDrive: Set<string>) {
  return (
    photos.filter((p) => inDrive.has(itemKey('photo', p.id))).length +
    entries.filter((e) => entryInDrive(e, inDrive)).length +
    guests.filter((g) => g.letter?.trim() && inDrive.has(itemKey('note', g.id))).length
  );
}

/** Everything of this event that belongs in the couple's Drive (oldest first). */
function itemsToCopy(appId: string, photos: Photo[], entries: GuestbookEntry[], guests: Guest[]): SyncItem[] {
  const items: (SyncItem & { createdAt: string })[] = [];
  for (const p of photos) {
    if (!photoInFirebase(p)) continue;
    items.push({
      key: itemKey('photo', p.id),
      guestId: p.guestId,
      guestName: p.guestName,
      createdAt: p.createdAt,
      copy: async (token, folderId) => {
        let full: string;
        try {
          full = await loadFullPhoto(appId, p);
        } catch {
          return false; // the full photo is still on its way from the guest's phone
        }
        await uploadPhoto(token, folderId, appId, p, full);
        return true;
      },
    });
  }
  for (const e of entries) {
    const from = `${e.guestName}, ${formatDateTime(e.createdAt)}`;
    if (voiceInFirebase(e)) {
      items.push({
        key: itemKey('voice', e.id),
        guestId: e.guestId,
        guestName: e.guestName,
        createdAt: e.createdAt,
        copy: async (token, folderId) => {
          const data = await loadVoiceNote(appId, e);
          if (!data) return false; // still uploading
          const mime = e.mimeType || data.slice(5, data.indexOf(';'));
          await uploadItem(token, folderId, appId, {
            kind: 'voice',
            id: e.id,
            name: driveItemName('Voice note', e.createdAt, extensionForMime(mime)),
            description: `Voice note from ${from}`,
            dataUrl: data,
          });
          return true;
        },
      });
    }
    const text = (e.message || e.transcription || '').trim();
    if (text) {
      items.push({
        key: itemKey('msg', e.id),
        guestId: e.guestId,
        guestName: e.guestName,
        createdAt: e.createdAt,
        copy: async (token, folderId) => {
          await uploadItem(token, folderId, appId, {
            kind: 'msg',
            id: e.id,
            name: driveItemName('Message', e.createdAt, 'txt'),
            description: `Guestbook message from ${from}`,
            text: `${from}\n\n${text}\n`,
          });
          return true;
        },
      });
    }
  }
  for (const g of guests) {
    const letter = g.letter?.trim();
    if (!letter) continue;
    items.push({
      key: itemKey('note', g.id),
      guestId: g.id,
      guestName: g.name,
      createdAt: g.createdAt,
      copy: async (token, folderId) => {
        await uploadItem(token, folderId, appId, {
          kind: 'note',
          id: g.id,
          name: driveItemName('Note for the couple', g.createdAt, 'txt'),
          description: `Note from ${g.name}, written when they joined`,
          text: `${g.name}, ${formatDateTime(g.createdAt)}\n\n${letter}\n`,
        });
        return true;
      },
    });
  }
  // Oldest first, so the folders fill in the order of the day.
  return items.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

/** Copies the current event's photos, voice notes and messages to the couple's Drive while an admin is signed in. */
export function useDriveSync({ user, appId, appName, photos, entries, guests, settings, patchSettings, removing }: Args): DriveSync {
  const myEmail = (user?.email ?? '').toLowerCase();
  const { enabled, account } = settings.drive;
  const [token, setToken] = useState<DriveToken | null>(() => loadToken(myEmail));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIds, setCopiedIds] = useState<Set<string>>(new Set());
  const [folderLink, setFolderLink] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [freeing, setFreeing] = useState(false);
  // The wedding folder's name: the event's name, or the site title for the main wedding.
  const weddingName = appId === 'default' ? settings.content.siteTitle || 'Our Wedding' : appName || appId;

  const dataRef = useRef({ photos, entries, guests });
  dataRef.current = { photos, entries, guests };
  // Items already in Drive, per event (read once from Drive, then kept up to date).
  const copiedByEvent = useRef(new Map<string, Set<string>>());
  const busy = useRef(false);
  const again = useRef(false);

  // A different person signing in has their own access (or none).
  useEffect(() => {
    setToken(loadToken(myEmail));
    copiedByEvent.current.clear();
  }, [myEmail]);

  // Switching event shows that event's progress.
  useEffect(() => {
    setCopiedIds(new Set(copiedByEvent.current.get(appId) ?? []));
    setFolderLink(null);
  }, [appId]);

  // Google's access ends after about an hour.
  useEffect(() => {
    if (!token) return;
    const t = window.setTimeout(() => setToken(null), Math.max(0, token.expiresAt - Date.now()));
    return () => window.clearTimeout(t);
  }, [token]);

  // Re-check the copying window every 30 seconds.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const win = copyWindow(settings.drive, now);
  const connected = !!user && enabled && !!account && account === myEmail && !!token;
  const active = connected && (win.open || removing);

  const run = useCallback(async () => {
    if (!token) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    setRunning(true);
    setError(null);
    try {
      do {
        again.current = false;
        // 📁 <wedding> / 📁 <guest> / 🖼 <challenge> (time).jpg, 🎙 Voice note (time).m4a, 📝 Message (time).txt
        const wedding = await ensureFolder(token.token, token.email, { tag: weddingFolderTag(appId), name: weddingName });
        setFolderLink(folderUrl(wedding));
        let copied = copiedByEvent.current.get(appId);
        if (!copied) {
          copied = await listCopiedItems(token.token, appId);
          copiedByEvent.current.set(appId, copied);
        }
        setCopiedIds(new Set(copied));
        const { photos: ps, entries: es, guests: gs } = dataRef.current;
        const missing = itemsToCopy(appId, ps, es, gs).filter((it) => !copied!.has(it.key));
        let waiting = 0;
        for (const it of missing) {
          const guestFolder = await ensureFolder(token.token, token.email, {
            tag: guestFolderTag(appId, it.guestId),
            name: it.guestName,
            parentId: wedding,
          });
          if (!(await it.copy(token.token, guestFolder))) {
            waiting++;
            continue;
          }
          copied.add(it.key);
          setCopiedIds(new Set(copied));
        }
        if (waiting) window.setTimeout(() => void run(), 60_000);
      } while (again.current);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        forgetDriveAccess();
        setToken(null);
      } else {
        setError(err instanceof Error ? err.message : String(err));
        // Try again in a minute (e.g. weak Wi-Fi at the venue).
        window.setTimeout(() => void run(), 60_000);
      }
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }, [token, appId, weddingName]);

  // Copy whenever new photos or messages arrive (with a short pause to group them).
  useEffect(() => {
    if (!active) return;
    const t = window.setTimeout(() => void run(), 1500);
    return () => window.clearTimeout(t);
  }, [active, photos, entries, guests, run]);

  const connect = useCallback(async () => {
    if (!user) return;
    setConnecting(true);
    try {
      const t = await requestDriveAccess(user);
      setToken(t);
      patchSettings((s) => ({ ...s, drive: { ...s.drive, enabled: true, account: t.email } }));
      toast(`Connected! Photos, voice notes and messages will be copied to ${t.email}'s Google Drive.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not connect Google Drive', 'error');
    } finally {
      setConnecting(false);
    }
  }, [user, patchSettings]);

  const stop = useCallback(() => {
    patchSettings((s) => ({ ...s, drive: { ...s.drive, enabled: false, account: '' } }));
    if (account === myEmail) forgetDriveAccess(true);
    setToken(null);
    copiedByEvent.current.clear();
    setFolderLink(null);
  }, [patchSettings, account, myEmail]);

  /**
   * Removes full photos and voice notes from Firebase, but only those Google
   * Drive confirms it has (checked again right now, not from memory). The small
   * photo previews and the written messages stay, so the dashboard still shows
   * everything; the full versions are then only in Drive.
   */
  const freeUp = useCallback(async (auto = false) => {
    if (!token || freeing) return;
    setFreeing(true);
    try {
      const inDrive = await listCopiedItems(token.token, appId);
      copiedByEvent.current.set(appId, inDrive);
      setCopiedIds(new Set(inDrive));
      const ops: ((b: WriteBatch) => void)[] = [];
      for (const p of dataRef.current.photos) {
        // Only photos with a separate full version (old photos keep theirs inside the photo itself).
        if (p.thumb && !p.fullInDrive && inDrive.has(itemKey('photo', p.id))) {
          ops.push((b) => {
            b.delete(doc(db, `apps/${appId}/photoFull/${p.id}`));
            b.update(doc(db, `apps/${appId}/photos/${p.id}`), { fullInDrive: true });
          });
        }
      }
      for (const e of dataRef.current.entries) {
        if (voiceInFirebase(e) && inDrive.has(itemKey('voice', e.id))) {
          ops.push((b) => {
            b.delete(doc(db, `apps/${appId}/guestbookAudio/${e.id}`));
            b.update(doc(db, `apps/${appId}/guestbook/${e.id}`), { audioInDrive: true });
          });
        }
      }
      if (!ops.length) {
        if (!auto) toast('Nothing to free up yet: only items already copied to Google Drive are removed.', 'info');
        return;
      }
      // Firestore allows 500 changes per batch; each item is 2 (remove + mark).
      for (let i = 0; i < ops.length; i += 200) {
        const batch = writeBatch(db);
        ops.slice(i, i + 200).forEach((op) => op(batch));
        await batch.commit();
      }
      toast(
        auto
          ? `Firebase storage was over 80% full, so ${ops.length} full photos and voice notes already in Google Drive were removed from Firebase.`
          : `Freed up space: ${ops.length} full photos and voice notes are now kept only in Google Drive.`,
        'success',
      );
    } catch (err) {
      if (err instanceof DriveAuthError) {
        forgetDriveAccess();
        setToken(null);
        toast('Google Drive access expired. Reconnect Google Drive, then try again.', 'error');
      } else {
        toast(err instanceof Error ? err.message : 'Could not free up space', 'error');
      }
    } finally {
      setFreeing(false);
    }
  }, [token, freeing, appId]);

  const all = itemsToCopy(appId, photos, entries, guests);
  // Items already moved out of Firebase are in Drive too.
  const moved = photos.filter((p) => p.fullInDrive).length + entries.filter((e) => e.audioInDrive).length;
  const copied = all.filter((it) => copiedIds.has(it.key)).length + moved;
  const freeable =
    photos.filter((p) => p.thumb && !p.fullInDrive && copiedIds.has(itemKey('photo', p.id))).length +
    entries.filter((e) => voiceInFirebase(e) && copiedIds.has(itemKey('voice', e.id))).length;

  /**
   * "Clean up space": deletes from Firebase everything of this event that
   * Google Drive has (asked again right now): photos with their previews,
   * guestbook messages with their voice notes, and the guests' notes. The
   * dashboard no longer shows these; they are only in Google Drive. Story,
   * design and guests without a note stay.
   */
  const cleanUp = useCallback(async () => {
    if (!token || freeing) return;
    setFreeing(true);
    try {
      const inDrive = await listCopiedItems(token.token, appId);
      copiedByEvent.current.set(appId, inDrive);
      setCopiedIds(new Set(inDrive));
      const paths = cleanablePaths(appId, dataRef.current, inDrive);
      if (!paths.length) {
        toast('Nothing to clean up yet: only what is already in Google Drive is deleted.', 'info');
        return;
      }
      for (let i = 0; i < paths.length; i += 450) {
        const batch = writeBatch(db);
        paths.slice(i, i + 450).forEach((path) => batch.delete(doc(db, path)));
        await batch.commit();
      }
      toast('Cleaned up: everything already in Google Drive was deleted from Firebase. Find it in your Google Drive folder.', 'success');
    } catch (err) {
      if (err instanceof DriveAuthError) {
        forgetDriveAccess();
        setToken(null);
        toast('Google Drive access expired. Reconnect Google Drive, then try again.', 'error');
      } else {
        toast(err instanceof Error ? err.message : 'Could not clean up', 'error');
      }
    } finally {
      setFreeing(false);
    }
  }, [token, freeing, appId]);

  const checkComplete = useCallback(async () => {
    if (!token) return false;
    const inDrive = await listCopiedItems(token.token, appId);
    copiedByEvent.current.set(appId, inDrive);
    setCopiedIds(new Set(inDrive));
    const { photos: ps, entries: es, guests: gs } = dataRef.current;
    const missing = itemsToCopy(appId, ps, es, gs).filter((it) => !inDrive.has(it.key));
    if (missing.length) void run();
    return missing.length === 0;
  }, [token, appId, run]);

  let status: DriveStatus;
  if (!enabled || !account) status = 'off';
  else if (account !== myEmail) status = 'other-account';
  else if (!win.open && !removing) status = 'scheduled';
  else if (!token) status = 'needs-access';
  else if (running) status = 'syncing';
  else if (error) status = 'error';
  else status = 'done';

  return {
    status,
    account: enabled ? account : '',
    myEmail,
    copied,
    total: all.length + moved,
    folderLink,
    error,
    connecting,
    connect,
    stop,
    freeable,
    canFree: connected,
    freeing,
    freeUp,
    cleanable: cleanableCount(photos, entries, guests, copiedIds),
    cleanUp,
    window: win,
    checkComplete,
  };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Photo, Settings } from '../types';
import {
  DriveAuthError,
  driveFileName,
  ensureFolder,
  folderUrl,
  forgetDriveAccess,
  listFileNames,
  loadToken,
  requestDriveAccess,
  ROOT_FOLDER,
  uploadPhoto,
  type DriveToken,
} from './googleDrive';
import { loadFullPhoto } from './photos';
import { toast } from './toast';

export type DriveStatus = 'off' | 'other-account' | 'needs-access' | 'syncing' | 'done' | 'error';

export interface DriveSync {
  status: DriveStatus;
  /** The couple account whose Drive gets the photos ('' when off). */
  account: string;
  myEmail: string;
  copied: number;
  total: number;
  folderLink: string | null;
  error: string | null;
  connecting: boolean;
  connect: () => Promise<void>;
  stop: () => void;
}

interface Args {
  user: User | null;
  appId: string;
  appName: string;
  photos: Photo[];
  settings: Settings;
  patchSettings: (fn: (s: Settings) => Settings) => void;
}

// Photos saved in the app (not old links to elsewhere).
const isStored = (p: Photo) => !!p.thumb || !!p.url?.startsWith('data:image/');

/** Copies the current event's photos to the couple's Drive while an admin is signed in. */
export function useDriveSync({ user, appId, appName, photos, settings, patchSettings }: Args): DriveSync {
  const myEmail = (user?.email ?? '').toLowerCase();
  const { enabled, account } = settings.drive;
  const [token, setToken] = useState<DriveToken | null>(() => loadToken(myEmail));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedNames, setCopiedNames] = useState<Set<string>>(new Set());
  const [folderLink, setFolderLink] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const photosRef = useRef(photos);
  photosRef.current = photos;
  const namesByFolder = useRef(new Map<string, Set<string>>());
  const busy = useRef(false);
  const again = useRef(false);

  // A different person signing in has their own access (or none).
  useEffect(() => {
    setToken(loadToken(myEmail));
    namesByFolder.current.clear();
  }, [myEmail]);

  // Google's access ends after about an hour.
  useEffect(() => {
    if (!token) return;
    const t = window.setTimeout(() => setToken(null), Math.max(0, token.expiresAt - Date.now()));
    return () => window.clearTimeout(t);
  }, [token]);

  const active = !!user && enabled && !!account && account === myEmail && !!token;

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
        const root = await ensureFolder(token.token, token.email, ROOT_FOLDER);
        const folder = appId === 'default' ? root : await ensureFolder(token.token, token.email, appName || appId, root);
        setFolderLink(folderUrl(folder));
        let names = namesByFolder.current.get(folder);
        if (!names) {
          names = await listFileNames(token.token, folder);
          namesByFolder.current.set(folder, names);
        }
        setCopiedNames(new Set(names));
        // Oldest first, so the folder fills in the order of the day.
        const missing = photosRef.current.filter((p) => isStored(p) && !names!.has(driveFileName(p))).reverse();
        let waiting = 0;
        for (const p of missing) {
          let full: string;
          try {
            full = await loadFullPhoto(appId, p);
          } catch {
            waiting++; // the full photo is still on its way from the guest's phone
            continue;
          }
          await uploadPhoto(token.token, folder, p, full);
          names.add(driveFileName(p));
          setCopiedNames(new Set(names));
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
  }, [token, appId, appName]);

  // Copy whenever new photos arrive (with a short pause to group them).
  useEffect(() => {
    if (!active) return;
    const t = window.setTimeout(() => void run(), 1500);
    return () => window.clearTimeout(t);
  }, [active, photos, run]);

  const connect = useCallback(async () => {
    if (!user) return;
    setConnecting(true);
    try {
      const t = await requestDriveAccess(user);
      setToken(t);
      patchSettings((s) => ({ ...s, drive: { enabled: true, account: t.email } }));
      toast(`Connected! Photos will be copied to ${t.email}'s Google Drive.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not connect Google Drive', 'error');
    } finally {
      setConnecting(false);
    }
  }, [user, patchSettings]);

  const stop = useCallback(() => {
    patchSettings((s) => ({ ...s, drive: { enabled: false, account: '' } }));
    if (account === myEmail) forgetDriveAccess(true);
    setToken(null);
    namesByFolder.current.clear();
    setFolderLink(null);
  }, [patchSettings, account, myEmail]);

  const stored = photos.filter(isStored);
  const copied = stored.filter((p) => copiedNames.has(driveFileName(p))).length;

  let status: DriveStatus;
  if (!enabled || !account) status = 'off';
  else if (account !== myEmail) status = 'other-account';
  else if (!token) status = 'needs-access';
  else if (running) status = 'syncing';
  else if (error) status = 'error';
  else status = 'done';

  return { status, account: enabled ? account : '', myEmail, copied, total: stored.length, folderLink, error, connecting, connect, stop };
}

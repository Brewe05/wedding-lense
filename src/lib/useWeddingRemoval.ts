import { useEffect, useRef, useState } from 'react';
import type { AppVersion, Settings } from '../types';
import type { DriveSync } from './useDriveSync';
import { wipedEvents, wipeWedding } from './wipeWedding';
import { reportError, toast } from './toast';

export type RemovalPhase = 'none' | 'waiting-drive' | 'copying' | 'deleting';

interface Args {
  isAdmin: boolean;
  isOwner: boolean;
  appId: string;
  app: AppVersion | undefined;
  /** The dashboard's photos, messages and guests have fully loaded. */
  ready: boolean;
  settings: Settings;
  drive: DriveSync;
  onDone: () => void;
}

/**
 * When the owner removes a wedding (apps/{appId}.deleting), this finishes it on
 * the dashboard of that wedding: first everything is copied to the wedding's
 * Google Drive and Drive is checked, then all its data is deleted from
 * Firebase. It needs that wedding's dashboard open, signed in with the linked
 * Google account and Drive connected. A wedding without Google Drive is
 * deleted by the owner straight away (see SettingsTab).
 */
export function useWeddingRemoval({ isAdmin, isOwner, appId, app, ready, settings, drive, onDone }: Args) {
  const removing = !!app?.deleting;
  const busy = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const linked = settings.drive.enabled && !!settings.drive.account;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const { canFree, status, copied, total, checkComplete } = drive;

  useEffect(() => {
    if (!isAdmin || !removing || !ready || busy.current || wipedEvents.has(appId)) return;
    if (linked) {
      if (!canFree) return; // waiting for the linked account's dashboard with Drive connected
      if (status === 'syncing' || copied < total) return; // still copying (or waiting for a guest's phone)
    } else if (!isOwner) {
      return; // no Google Drive: only the owner deletes it
    }
    busy.current = true;
    const id = appId;
    (async () => {
      try {
        // Ask Google Drive itself, not what this page remembers.
        if (linked && !(await checkComplete())) return; // something was missing: it is being copied now
        setDeleting(true);
        await wipeWedding(id);
        toast(
          linked
            ? `Everything from "${app?.name ?? id}" is in ${settings.drive.account}'s Google Drive, and the wedding was deleted from the app.`
            : `"${app?.name ?? id}" was deleted from the app.`,
          'success',
        );
        onDoneRef.current();
      } catch (err) {
        wipedEvents.delete(id); // not finished: may be tried again
        reportError(err, 'Could not finish removing the wedding');
      } finally {
        busy.current = false;
        setDeleting(false);
      }
    })();
  }, [isAdmin, isOwner, removing, ready, appId, linked, canFree, status, copied, total, checkComplete, app?.name, settings.drive.account]);

  let phase: RemovalPhase = 'none';
  if (removing || deleting) {
    if (deleting) phase = 'deleting';
    else if (linked && !canFree) phase = 'waiting-drive';
    else phase = 'copying';
  }
  return { removing: removing || deleting, phase };
}

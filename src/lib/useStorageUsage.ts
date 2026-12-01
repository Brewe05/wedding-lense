import { useEffect, useMemo, useRef, useState } from 'react';
import { collectionGroup, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { Guest, GuestbookEntry, Photo, Settings, Story } from '../types';
import type { DriveSync } from './useDriveSync';
import { AUTO_CLEAN_AT, estimateEventBytes, FREE_STORAGE_BYTES, usagePath } from './storageUsage';

export interface StorageUsage {
  /** Estimated bytes used by all events together. */
  total: number;
  /** Share of the free 1 GiB (0-1+). */
  share: number;
  /** Estimated bytes per event (this one live, the others as their dashboards last saw them). */
  byEvent: { appId: string; bytes: number }[];
}

interface Args {
  /** Only for a signed-in couple or owner (guests never run this). */
  enabled: boolean;
  /** This event's photos, messages and guests have finished loading. */
  ready: boolean;
  appId: string;
  photos: Photo[];
  entries: GuestbookEntry[];
  guests: Guest[];
  stories: Story[];
  settings: Settings;
  drive: DriveSync;
}

// Don't try the automatic clean-up more often than this (e.g. if it failed).
const AUTO_RETRY_MS = 10 * 60_000;

/**
 * Keeps an estimate of Firebase storage use, and frees up space automatically
 * (full photos and voice notes already in Google Drive) once it reaches 80%.
 * Runs while a couple's or the owner's dashboard is open: the free plan has no
 * server that could do it in the background.
 */
export function useStorageUsage({ enabled, ready, appId, photos, entries, guests, stories, settings, drive }: Args): StorageUsage {
  const eventBytes = useMemo(
    () => estimateEventBytes({ photos, entries, guests, stories, settings }),
    [photos, entries, guests, stories, settings],
  );

  // Every event's last saved estimate (one small document each).
  const [saved, setSaved] = useState<{ appId: string; bytes: number }[]>([]);
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      collectionGroup(db, 'usage'),
      (snap) =>
        setSaved(
          snap.docs
            .filter((d) => d.id === 'storage' && d.ref.parent.parent)
            .map((d) => ({ appId: d.ref.parent.parent!.id, bytes: Number(d.data().bytes) || 0 })),
        ),
      () => setSaved([]), // rules not published yet: only this event is counted
    );
  }, [enabled]);

  // Save this event's estimate when it has changed noticeably (a few small writes a day).
  const savedHere = saved.find((s) => s.appId === appId)?.bytes;
  useEffect(() => {
    if (!enabled || !ready) return;
    if (savedHere !== undefined && Math.abs(savedHere - eventBytes) < 1_000_000) return;
    const t = window.setTimeout(() => {
      setDoc(doc(db, usagePath(appId)), { bytes: eventBytes, updatedAt: new Date().toISOString() }).catch(() => undefined);
    }, 15_000);
    return () => window.clearTimeout(t);
  }, [enabled, ready, appId, eventBytes, savedHere]);

  const here = ready ? eventBytes : (savedHere ?? eventBytes);
  const byEvent = [...saved.filter((s) => s.appId !== appId), { appId, bytes: here }];
  const total = byEvent.reduce((n, s) => n + s.bytes, 0);
  const share = total / FREE_STORAGE_BYTES;

  // Automatic clean-up at 80%.
  const lastAuto = useRef(0);
  const { canFree, freeable, freeing, freeUp } = drive;
  useEffect(() => {
    if (!enabled || !ready || share < AUTO_CLEAN_AT) return;
    if (!canFree || freeable === 0 || freeing) return;
    if (Date.now() - lastAuto.current < AUTO_RETRY_MS) return;
    lastAuto.current = Date.now();
    void freeUp(true);
  }, [enabled, ready, share, canFree, freeable, freeing, freeUp]);

  return { total, share, byEvent };
}

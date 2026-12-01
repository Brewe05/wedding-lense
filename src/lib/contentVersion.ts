/**
 * Keeps guests' Firebase usage low by downloading the design and the story only
 * when the couple has changed them.
 *
 * The design (apps/{appId}/settings/config, which can hold a background picture)
 * and the story chapters (apps/{appId}/stories, each with a picture) are big.
 * Instead of watching them live, guests watch one tiny document:
 *
 *   apps/{appId}/settings/version   { settings: <number>, stories: <number> }
 *
 * Every change the couple saves to the design or the story also changes the
 * matching number (in the same write, so both happen or neither). A guest's
 * phone remembers which numbers it already has a copy of, and only downloads
 * again when a number is different. Opening the app costs 1 small read instead
 * of downloading every picture again.
 */
import { doc, type WriteBatch } from 'firebase/firestore';
import { db } from '../firebase';

export interface ContentVersion {
  settings?: number;
  stories?: number;
}

export type ContentPart = keyof ContentVersion;

export const versionPath = (appId: string) => `apps/${appId}/settings/version`;

/** Adds "this part changed" to a batch that also saves the change itself. */
export function bumpVersion(batch: WriteBatch, appId: string, ...parts: ContentPart[]) {
  const now = Date.now();
  const data: ContentVersion = {};
  for (const p of parts) data[p] = now;
  batch.set(doc(db, versionPath(appId)), data, { merge: true });
}

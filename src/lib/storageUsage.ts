/**
 * Firebase's free plan holds 1 GiB in total, shared by every event. A website
 * cannot ask Firebase how much is used, so the app estimates it from what it
 * stores itself: the sizes of photos, voice notes, story pictures, etc.
 *
 * Each event's dashboard writes its own estimate to apps/{appId}/usage/storage;
 * every dashboard adds them all up to show the total and decide when to free space.
 */
import type { Guest, GuestbookEntry, Photo, Settings, Story } from '../types';

export const FREE_STORAGE_BYTES = 1024 ** 3; // 1 GiB, the Spark plan's Firestore storage
/** Free up space automatically from this share of the free storage. */
export const AUTO_CLEAN_AT = 0.8;

// For photos and voice notes saved before their size was recorded.
const TYPICAL_FULL_PHOTO = 450_000;
const TYPICAL_VOICE_NOTE = 300_000;
// Firestore also stores document names, field names and indexes.
const PER_DOC = 300;
const OVERHEAD = 1.1;

export const usagePath = (appId: string) => `apps/${appId}/usage/storage`;

const len = (s: unknown) => (typeof s === 'string' ? s.length : 0);

/** Estimated bytes this event uses in Firebase. */
export function estimateEventBytes(d: { photos: Photo[]; entries: GuestbookEntry[]; guests: Guest[]; stories: Story[]; settings: Settings }): number {
  let bytes = 0;
  for (const p of d.photos) {
    bytes += PER_DOC + len(p.thumb) + len(p.url) + len(p.guestName) + len(p.challenge);
    // The full photo is a separate document (unless moved to Drive, or an old photo kept in `url`).
    if (p.thumb && !p.fullInDrive) bytes += PER_DOC + (p.fullSize ?? TYPICAL_FULL_PHOTO);
  }
  for (const e of d.entries) {
    bytes += PER_DOC + len(e.message) + len(e.transcription) + len(e.guestName);
    if (e.hasAudio && !e.audioInDrive && !e.audioUrl) bytes += PER_DOC + (e.audioSize ?? TYPICAL_VOICE_NOTE);
  }
  for (const g of d.guests) bytes += PER_DOC + len(g.name) + len(g.letter);
  for (const s of d.stories) bytes += PER_DOC + len(s.imageUrl) + len(s.text);
  bytes += PER_DOC + JSON.stringify(d.settings).length;
  return Math.round(bytes * OVERHEAD);
}

export function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.max(0, Math.round(n / 1024))} KB`;
}

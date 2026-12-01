/**
 * Guest photos are stored in two documents so the dashboard stays fast with
 * hundreds of photos:
 *   apps/{appId}/photos/{id}     guest name, challenge, time and a small preview (thumb)
 *   apps/{appId}/photoFull/{id}  the full compressed photo, loaded only when needed
 */
import { doc, getDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import type { Photo } from '../types';

export const DRIVE_ONLY_PHOTO = 'This photo was moved to your Google Drive to free up space. Open it there (Settings → Google Drive → Open folder).';

/** Full photo as a data URL (or link, for older photos). */
export async function loadFullPhoto(appId: string, p: Photo): Promise<string> {
  if (p.url) return p.url;
  if (p.fullInDrive) throw new Error(DRIVE_ONLY_PHOTO);
  const snap = await getDoc(doc(db, `apps/${appId}/photoFull/${p.id}`));
  const data = snap.exists() ? (snap.data().data as string | undefined) : undefined;
  if (!data) throw new Error('This photo is still uploading from the guest’s phone. Try again in a moment.');
  return data;
}

/** Preview for grids: the thumb, or the full image for older photos. */
export const previewOf = (p: Photo) => p.thumb || p.url || '';

export function deletePhoto(appId: string, id: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, `apps/${appId}/photos/${id}`));
  batch.delete(doc(db, `apps/${appId}/photoFull/${id}`));
  return batch.commit();
}

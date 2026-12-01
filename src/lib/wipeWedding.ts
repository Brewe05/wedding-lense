/**
 * Deletes everything of one event from Firebase, to free up its space. Only
 * called when the owner removed the event and, if it has a Google Drive linked,
 * after checking Drive has everything (see lib/useWeddingRemoval).
 */
import { collection, doc, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { versionPath } from './contentVersion';
import { usagePath } from './storageUsage';

/** Events deleted (or being deleted) on this device: nothing may write to them again. */
export const wipedEvents = new Set<string>();

export async function wipeWedding(appId: string, onProgress?: (done: number, total: number) => void) {
  wipedEvents.add(appId);
  const base = `apps/${appId}`;
  // Everything is read from the server (not the dashboard's lists), so nothing is missed.
  const [photosSnap, guestbookSnap, guestsSnap, storiesSnap, adminsSnap] = await Promise.all([
    getDocs(collection(db, `${base}/photos`)),
    getDocs(collection(db, `${base}/guestbook`)),
    getDocs(collection(db, `${base}/guests`)),
    getDocs(collection(db, `${base}/stories`)),
    getDocs(collection(db, `${base}/admins`)),
  ]);

  const paths = new Set<string>();
  for (const d of photosSnap.docs) {
    paths.add(d.ref.path);
    paths.add(`${base}/photoFull/${d.id}`); // deleting a missing document is fine
  }
  for (const d of guestbookSnap.docs) {
    paths.add(d.ref.path);
    paths.add(`${base}/guestbookAudio/${d.id}`);
  }
  for (const d of [...guestsSnap.docs, ...storiesSnap.docs]) paths.add(d.ref.path);
  paths.add(`${base}/settings/config`);
  paths.add(versionPath(appId));
  paths.add(usagePath(appId));

  const all = [...paths];
  for (let i = 0; i < all.length; i += 450) {
    const batch = writeBatch(db);
    all.slice(i, i + 450).forEach((p) => batch.delete(doc(db, p)));
    await batch.commit();
    onProgress?.(Math.min(i + 450, all.length), all.length);
  }

  // Last, together: the event's admins and the event itself (the security rules
  // only allow a couple to do this while the event is marked as being removed).
  const last = writeBatch(db);
  adminsSnap.docs.forEach((d) => last.delete(d.ref));
  last.delete(doc(db, base));
  await last.commit();
}

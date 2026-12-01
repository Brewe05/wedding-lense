// Fills the local Firebase emulators with a test wedding, for trying the app
// without touching the real project:
//   npm run emulators                      (in one terminal)
//   node tests/seed-emulator.mjs           (once)
//   set VITE_EMULATOR=1 && npm run dev     (Windows; macOS/Linux: VITE_EMULATOR=1 npm run dev)
// Then open http://localhost:3000 as a guest, or
//   http://localhost:3000/?testLogin=couple@example.com#admin   as the couple of the main wedding.
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, terminate, writeBatch } from 'firebase/firestore';

const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const OWNER = /ADMIN_EMAILS = \['([^']+)'/.exec(readFileSync(new URL('../src/defaults.ts', import.meta.url), 'utf8'))[1];
const COUPLE = 'couple@example.com';

const app = initializeApp(config);
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const db = getFirestore(app, config.firestoreDatabaseId || '(default)');
connectFirestoreEmulator(db, '127.0.0.1', 8080);
await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: OWNER, email: OWNER, email_verified: true })));

// A 1x1 pixel JPEG, as a stand-in for photos.
const PIXEL =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const at = (minutesAgo) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const b = writeBatch(db);
b.set(doc(db, 'apps/default'), { name: 'Emulator Wedding', createdAt: at(600) });
b.set(doc(db, `apps/default/admins/${COUPLE}`), { email: COUPLE, addedBy: OWNER, addedAt: at(600) });
b.set(doc(db, 'apps/default/settings/config'), {
  photoLimit: 15,
  content: { landingTitle: 'Emulator Wedding Day', galleryTitle: 'Our Emulator Story' },
});
b.set(doc(db, 'apps/default/settings/version'), { settings: Date.now(), stories: Date.now() });
b.set(doc(db, 'apps/default/stories/s1'), { imageUrl: PIXEL, text: 'How we met at the emulator', order: 0, createdAt: at(500) });
b.set(doc(db, 'apps/default/stories/s2'), { imageUrl: PIXEL, text: 'The proposal', order: 1, createdAt: at(499) });
for (let i = 1; i <= 6; i++) {
  b.set(doc(db, `apps/default/photos/p${i}`), { guestId: 'g1', guestName: 'Ann', thumb: PIXEL, challenge: 'Toast!', createdAt: at(60 - i), fullSize: 420_000 });
  b.set(doc(db, `apps/default/photoFull/p${i}`), { data: PIXEL, createdAt: at(60 - i) });
}
b.set(doc(db, 'apps/default/guests/g1'), { name: 'Ann', letter: 'So happy for you both', createdAt: at(70) });
b.set(doc(db, 'apps/default/guestbook/e1'), { guestId: 'g1', guestName: 'Ann', message: 'Congratulations!', hasAudio: false, authorUid: auth.currentUser.uid, createdAt: at(30) });
// A second wedding, so the owner sees the per-wedding storage breakdown.
b.set(doc(db, 'apps/w2'), { name: 'Second Wedding', createdAt: at(300) });
b.set(doc(db, 'apps/w2/settings/config'), { photoLimit: 10 });
b.set(doc(db, 'apps/w2/usage/storage'), { bytes: 250 * 1024 * 1024, updatedAt: at(5) });
await b.commit();

console.log(`Seeded: main wedding (couple ${COUPLE}) and "Second Wedding".`);
await terminate(db);
process.exit(0);

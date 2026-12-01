// Checks of the security rules and the app's data flows against the Firebase
// emulators (never the real project). Run with `npm test`, which starts them.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInAnonymously, signInWithCredential } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  terminate,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const PROJECT = config.projectId;
// The owner, as listed in src/defaults.ts (and isOwner() in firestore.rules).
const OWNER = /ADMIN_EMAILS = \['([^']+)'/.exec(readFileSync(new URL('../src/defaults.ts', import.meta.url), 'utf8'))[1];
const COUPLE = 'couple@example.com';
const OTHER_COUPLE = 'other@example.com';
const now = () => new Date().toISOString();

let apps = [];
async function client(who) {
  const app = initializeApp({ ...config }, `c${apps.length}-${Math.random()}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app, config.firestoreDatabaseId || '(default)');
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  let uid = null;
  if (who === 'guest') uid = (await signInAnonymously(auth)).user.uid;
  else if (who) {
    const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: who, email: who, email_verified: true }));
    uid = (await signInWithCredential(auth, cred)).user.uid;
  }
  return { db, uid };
}

const allowed = (p) => p.then(() => true);
const denied = async (p) => {
  try {
    await p;
    return false;
  } catch (e) {
    return /permission|PERMISSION_DENIED/i.test(String(e.code || e.message));
  }
};

async function clearEmulators() {
  const dbId = config.firestoreDatabaseId || '(default)';
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/${dbId}/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

// Two weddings: w1 (COUPLE) and w2 (OTHER_COUPLE), set up by the owner.
async function seed() {
  const { db } = await client(OWNER);
  const b = writeBatch(db);
  for (const [id, admin] of [['w1', COUPLE], ['w2', OTHER_COUPLE]]) {
    b.set(doc(db, 'apps', id), { name: `Wedding ${id}`, createdAt: now() });
    b.set(doc(db, `apps/${id}/admins/${admin}`), { email: admin, addedBy: OWNER, addedAt: now() });
    b.set(doc(db, `apps/${id}/settings/config`), { photoLimit: 10 });
    b.set(doc(db, `apps/${id}/settings/version`), { settings: 1, stories: 1 });
    b.set(doc(db, `apps/${id}/stories/s1`), { imageUrl: 'data:image/jpeg;base64,AAAA', text: 'How we met', order: 0, createdAt: now() });
  }
  await b.commit();
}

before(async () => {
  // Fail fast with a clear message if the emulators are not running.
  await fetch('http://127.0.0.1:8080/').catch(() => {
    throw new Error('Firestore emulator not running: use `npm test` (it starts the emulators).');
  });
});
beforeEach(async () => {
  await clearEmulators();
  await seed();
});
after(async () => {
  for (const app of apps) {
    await terminate(getFirestore(app, config.firestoreDatabaseId || '(default)')).catch(() => {});
    await deleteApp(app).catch(() => {});
  }
});

// ---------- Guests ----------

test('guest: reads the design, its version number and the story', async () => {
  const { db } = await client('guest');
  assert.ok((await getDoc(doc(db, 'apps/w1/settings/config'))).exists());
  assert.equal((await getDoc(doc(db, 'apps/w1/settings/version'))).data().stories, 1);
  assert.equal((await getDocs(collection(db, 'apps/w1/stories'))).size, 1);
});

test('guest: cannot change the design, the version number or the story', async () => {
  const { db } = await client('guest');
  assert.ok(await denied(setDoc(doc(db, 'apps/w1/settings/version'), { settings: 2 }, { merge: true })));
  assert.ok(await denied(setDoc(doc(db, 'apps/w1/settings/config'), { photoLimit: 999 })));
  assert.ok(await denied(deleteDoc(doc(db, 'apps/w1/stories/s1'))));
});

test('guest: uploads a photo with its size (as the camera does), but cannot see the photos', async () => {
  const { db } = await client('guest');
  const b = writeBatch(db);
  b.set(doc(db, 'apps/w1/photos/p1'), { guestId: 'g1', guestName: 'Ann', thumb: 'data:image/jpeg;base64,AA', challenge: '', createdAt: now(), fullSize: 12 });
  b.set(doc(db, 'apps/w1/photoFull/p1'), { data: 'data:image/jpeg;base64,AAAA', createdAt: now() });
  assert.ok(await allowed(b.commit()));
  assert.ok(await denied(getDocs(collection(db, 'apps/w1/photos'))));
  assert.ok(await denied(getDoc(doc(db, 'apps/w1/photoFull/p1'))));
});

test('guest: leaves a voice note with its size, reads only their own messages back', async () => {
  const ann = await client('guest');
  const b = writeBatch(ann.db);
  b.set(doc(ann.db, 'apps/w1/guestbookAudio/e1'), { data: 'data:audio/webm;base64,AAAA', authorUid: ann.uid, createdAt: now() });
  b.set(doc(ann.db, 'apps/w1/guestbook/e1'), { guestId: 'g1', guestName: 'Ann', message: 'Congrats!', hasAudio: true, audioSize: 27, authorUid: ann.uid, createdAt: now() });
  assert.ok(await allowed(b.commit()));
  const mine = await getDocs(query(collection(ann.db, 'apps/w1/guestbook'), where('authorUid', '==', ann.uid)));
  assert.equal(mine.size, 1);

  const bob = await client('guest');
  assert.ok(await denied(getDocs(query(collection(bob.db, 'apps/w1/guestbook'), where('authorUid', '==', ann.uid)))));
  assert.ok(await denied(getDoc(doc(bob.db, 'apps/w1/guestbookAudio/e1'))));
});

test('guest: cannot read storage estimates or mark a wedding as removed', async () => {
  const { db } = await client('guest');
  assert.ok(await denied(getDocs(collectionGroup(db, 'usage'))));
  assert.ok(await denied(setDoc(doc(db, 'apps/w1'), { deleting: true }, { merge: true })));
});

// ---------- Couple (event admin) ----------

test('couple: saves a design or story change together with a new version number', async () => {
  const { db } = await client(COUPLE);
  const b = writeBatch(db);
  b.set(doc(db, 'apps/w1/settings/config'), { photoLimit: 15 });
  b.set(doc(db, 'apps/w1/settings/version'), { settings: 2 }, { merge: true });
  assert.ok(await allowed(b.commit()));
  const v = (await getDoc(doc(db, 'apps/w1/settings/version'))).data();
  assert.deepEqual(v, { settings: 2, stories: 1 });
});

test('couple: saves a valid storage estimate; invalid ones are refused', async () => {
  const { db } = await client(COUPLE);
  assert.ok(await allowed(setDoc(doc(db, 'apps/w1/usage/storage'), { bytes: 123456, updatedAt: now() })));
  assert.ok(await denied(setDoc(doc(db, 'apps/w1/usage/storage'), { bytes: 'lots', updatedAt: now() })));
  assert.ok(await denied(setDoc(doc(db, 'apps/w1/usage/storage'), { bytes: 1, updatedAt: now(), extra: true })));
  assert.ok(await denied(setDoc(doc(db, 'apps/w1/usage/other'), { bytes: 1, updatedAt: now() })));
  assert.ok(await denied(setDoc(doc(db, 'apps/w2/usage/storage'), { bytes: 1, updatedAt: now() })));
});

test('couple and owner: add up the storage of all weddings', async () => {
  const c1 = await client(COUPLE);
  const c2 = await client(OTHER_COUPLE);
  await setDoc(doc(c1.db, 'apps/w1/usage/storage'), { bytes: 300, updatedAt: now() });
  await setDoc(doc(c2.db, 'apps/w2/usage/storage'), { bytes: 700, updatedAt: now() });
  for (const who of [COUPLE, OWNER]) {
    const { db } = await client(who);
    const snap = await getDocs(collectionGroup(db, 'usage'));
    assert.equal(snap.docs.reduce((n, d) => n + d.data().bytes, 0), 1000, who);
  }
});

test('couple: "Free up space" marks photos and voice notes and removes their full versions', async () => {
  const guest = await client('guest');
  const g = writeBatch(guest.db);
  g.set(doc(guest.db, 'apps/w1/photos/p1'), { guestId: 'g1', guestName: 'Ann', thumb: 'data:image/jpeg;base64,AA', createdAt: now() });
  g.set(doc(guest.db, 'apps/w1/photoFull/p1'), { data: 'data:image/jpeg;base64,AAAA', createdAt: now() });
  g.set(doc(guest.db, 'apps/w1/guestbookAudio/e1'), { data: 'data:audio/webm;base64,AA', authorUid: guest.uid, createdAt: now() });
  g.set(doc(guest.db, 'apps/w1/guestbook/e1'), { guestId: 'g1', guestName: 'Ann', hasAudio: true, authorUid: guest.uid, createdAt: now() });
  await g.commit();

  const { db } = await client(COUPLE);
  const b = writeBatch(db);
  b.delete(doc(db, 'apps/w1/photoFull/p1'));
  b.update(doc(db, 'apps/w1/photos/p1'), { fullInDrive: true });
  b.delete(doc(db, 'apps/w1/guestbookAudio/e1'));
  b.update(doc(db, 'apps/w1/guestbook/e1'), { audioInDrive: true });
  assert.ok(await allowed(b.commit()));
  assert.equal((await getDoc(doc(db, 'apps/w1/photos/p1'))).data().fullInDrive, true);
  assert.equal((await getDoc(doc(db, 'apps/w1/photoFull/p1'))).exists(), false);
});

test('couple: "Clean up space" deletes photos, messages and notes completely', async () => {
  const guest = await client('guest');
  await setDoc(doc(guest.db, 'apps/w1/photos/p1'), { guestId: 'g1', guestName: 'Ann', thumb: 'data:image/jpeg;base64,AA', createdAt: now() });
  await setDoc(doc(guest.db, 'apps/w1/guests/g1'), { name: 'Ann', letter: 'Love you both', createdAt: now() });
  await setDoc(doc(guest.db, 'apps/w1/guestbook/e1'), { guestId: 'g1', guestName: 'Ann', message: 'Hi', authorUid: guest.uid, createdAt: now() });

  const { db } = await client(COUPLE);
  const b = writeBatch(db);
  for (const p of ['photos/p1', 'photoFull/p1', 'guestbook/e1', 'guestbookAudio/e1', 'guests/g1']) b.delete(doc(db, `apps/w1/${p}`));
  assert.ok(await allowed(b.commit()));
  assert.equal((await getDocs(collection(db, 'apps/w1/photos'))).size, 0);
});

test('couple: cannot see or change another wedding', async () => {
  const { db } = await client(COUPLE);
  assert.ok(await denied(getDocs(collection(db, 'apps/w2/photos'))));
  assert.ok(await denied(setDoc(doc(db, 'apps/w2/settings/config'), { photoLimit: 1 })));
  assert.ok(await denied(deleteDoc(doc(db, 'apps/w2/stories/s1'))));
});

// ---------- Removing a wedding ----------

// The last step of lib/wipeWedding.ts: the event's admins and the event itself, together.
async function finalRemoval(db, id) {
  const admins = await getDocs(collection(db, `apps/${id}/admins`));
  const b = writeBatch(db);
  admins.docs.forEach((d) => b.delete(d.ref));
  b.delete(doc(db, 'apps', id));
  return b.commit();
}

test('removal: a couple cannot delete their wedding unless the owner removed it', async () => {
  const { db } = await client(COUPLE);
  assert.ok(await denied(finalRemoval(db, 'w1')));
  assert.ok(await denied(setDoc(doc(db, 'apps/w1'), { deleting: true }, { merge: true })), 'only the owner may mark it');
});

test('removal: once the owner removed it, the couple finishes deleting everything', async () => {
  const owner = await client(OWNER);
  await setDoc(doc(owner.db, 'apps/w1'), { deleting: true, deleteRequestedAt: now() }, { merge: true });

  const { db } = await client(COUPLE);
  assert.equal((await getDoc(doc(db, 'apps/w1'))).data().deleting, true, 'the couple sees it is being removed');
  // Content first (as wipeWedding does), including the usage and version documents.
  await setDoc(doc(db, 'apps/w1/usage/storage'), { bytes: 5, updatedAt: now() });
  const b = writeBatch(db);
  for (const p of ['stories/s1', 'settings/config', 'settings/version', 'usage/storage']) b.delete(doc(db, `apps/w1/${p}`));
  assert.ok(await allowed(b.commit()));
  assert.ok(await allowed(finalRemoval(db, 'w1')));

  const check = await client(OWNER);
  assert.equal((await getDoc(doc(check.db, 'apps/w1'))).exists(), false);
  assert.equal((await getDocs(collection(check.db, 'apps/w1/admins'))).size, 0);
  assert.equal((await getDocs(collection(check.db, 'apps/w1/stories'))).size, 0);
  // The other wedding is untouched.
  assert.ok((await getDoc(doc(check.db, 'apps/w2'))).exists());
});

test('removal: the couple of another wedding cannot delete a removed wedding', async () => {
  const owner = await client(OWNER);
  await setDoc(doc(owner.db, 'apps/w1'), { deleting: true }, { merge: true });
  const { db } = await client(OTHER_COUPLE);
  assert.ok(await denied(deleteDoc(doc(db, 'apps/w1'))));
  assert.ok(await denied(deleteDoc(doc(db, `apps/w1/admins/${COUPLE}`))));
});

test('removal: the owner can delete a wedding without Google Drive straight away', async () => {
  const { db } = await client(OWNER);
  await setDoc(doc(db, 'apps/w2'), { deleting: true }, { merge: true });
  const b = writeBatch(db);
  for (const p of ['stories/s1', 'settings/config', 'settings/version']) b.delete(doc(db, `apps/w2/${p}`));
  await b.commit();
  assert.ok(await allowed(finalRemoval(db, 'w2')));
});

test('owner: can create a wedding with its design and version number', async () => {
  const { db } = await client(OWNER);
  await setDoc(doc(db, 'apps/w3'), { name: 'New', createdAt: now() });
  const b = writeBatch(db);
  b.set(doc(db, 'apps/w3/settings/config'), { photoLimit: 10 });
  b.set(doc(db, 'apps/w3/settings/version'), { settings: 1, stories: 1 }, { merge: true });
  assert.ok(await allowed(b.commit()));
  // A couple who is not its admin cannot change it.
  const c = await client(COUPLE);
  assert.ok(await denied(updateDoc(doc(c.db, 'apps/w3/settings/config'), { photoLimit: 1 })));
});

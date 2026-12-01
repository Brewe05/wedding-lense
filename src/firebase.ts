import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type FirestoreLocalCache,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// The Firebase web config is not a secret: it only identifies the project.
// Access is controlled by firestore.rules.
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

// A persistent cache lets guests take photos with a weak signal: writes are
// queued on the phone and uploaded automatically once the connection returns.
// It also keeps the story pictures on the phone (see lib/contentVersion), so it
// is given more room than the default 40 MB.
let localCache: FirestoreLocalCache;
try {
  localCache = persistentLocalCache({ tabManager: persistentMultipleTabManager(), cacheSizeBytes: 100 * 1024 * 1024 });
} catch {
  localCache = memoryLocalCache();
}

// Local testing only (see the end of this file); never true in the live site.
export const usingEmulator = import.meta.env.DEV && import.meta.env.VITE_EMULATOR === '1';

export const db = initializeFirestore(
  app,
  // Automated browser checks can't keep a streaming connection open, so the
  // emulator is reached with plain requests instead.
  { ignoreUndefinedProperties: true, localCache, ...(usingEmulator ? { experimentalForceLongPolling: true } : {}) },
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)',
);

// ---------- Local testing only (never in the live site) ----------
// `VITE_EMULATOR=1 npm run dev` uses the Firebase emulators on this computer
// (`npm run emulators`) instead of the real project, so nothing real is touched.
if (usingEmulator) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

/**
 * Emulator only: open the page with ?testLogin=<email> to sign in as that
 * Google account without the Google window (the emulator accepts made-up
 * accounts). Used by the automated browser checks.
 */
export async function emulatorTestLogin(): Promise<boolean> {
  if (!usingEmulator) return false;
  const email = new URLSearchParams(window.location.search).get('testLogin');
  if (!email) return false;
  const { GoogleAuthProvider, signInWithCredential } = await import('firebase/auth');
  const idToken = JSON.stringify({ sub: email, email, email_verified: true });
  await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
  return true;
}

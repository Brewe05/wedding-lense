import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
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
let localCache: FirestoreLocalCache;
try {
  localCache = persistentLocalCache({ tabManager: persistentMultipleTabManager() });
} catch {
  localCache = memoryLocalCache();
}

export const db = initializeFirestore(
  app,
  { ignoreUndefinedProperties: true, localCache },
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)',
);

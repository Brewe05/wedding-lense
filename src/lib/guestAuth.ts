/**
 * Every visitor gets a private, invisible Firebase sign-in ("anonymous" sign-in:
 * no account, no password). Their guestbook messages and voice notes are tagged
 * with it, so the security rules let only that same phone (and the event's
 * admins) read them back.
 */
import { signInAnonymously } from 'firebase/auth';
import { auth } from '../firebase';

let pending: Promise<string> | null = null;

/** The id of whoever is signed in on this phone, signing in anonymously if needed. */
export function ensureVisitorId(): Promise<string> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser.uid);
  pending ??= signInAnonymously(auth)
    .then((cred) => cred.user.uid)
    .catch((err) => {
      pending = null;
      const code = (err as { code?: string })?.code;
      if (code === 'auth/network-request-failed') {
        throw new Error('No internet connection. Please try again when you have signal.');
      }
      throw err;
    });
  return pending;
}

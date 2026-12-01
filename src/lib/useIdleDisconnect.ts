import { useEffect, useRef } from 'react';
import { disableNetwork, enableNetwork, waitForPendingWrites } from 'firebase/firestore';
import { db } from '../firebase';

// Wait this long after the app goes into the background (switching to the
// photo gallery or a quick message should not disconnect).
const GRACE_MS = 60_000;

/**
 * Disconnects from Firebase while the app is not on screen, once everything
 * the phone still had to upload (photos, messages) has arrived. Reconnects as
 * soon as the app is opened again.
 *
 * While disconnected, Firebase sends nothing, so no updates are counted as
 * reads or downloads in the background. Back within 30 minutes, Firebase only
 * sends what changed.
 *
 * `keepAlive`: stay connected anyway, e.g. a couple's dashboard that is copying
 * new photos to Google Drive in the background.
 */
export function useIdleDisconnect(keepAlive: boolean) {
  const keepAliveRef = useRef(keepAlive);
  keepAliveRef.current = keepAlive;
  const offline = useRef(false);

  useEffect(() => {
    let timer: number | undefined;
    const reconnect = () => {
      window.clearTimeout(timer);
      if (offline.current) {
        offline.current = false;
        enableNetwork(db).catch(() => undefined);
      }
    };
    const update = () => {
      if (document.visibilityState === 'visible' || keepAliveRef.current) return reconnect();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        // Never cut off an upload: wait until the server has everything.
        waitForPendingWrites(db)
          .then(() => {
            if (document.visibilityState === 'hidden' && !keepAliveRef.current && !offline.current) {
              offline.current = true;
              return disableNetwork(db);
            }
          })
          .catch(() => undefined);
      }, GRACE_MS);
    };
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
    };
  }, [keepAlive]);
}

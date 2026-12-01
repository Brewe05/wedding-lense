import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookHeart, Camera, Check, Heart, Home, Loader2, LogIn, LogOut, Mic, QrCode, Settings as SettingsIcon } from 'lucide-react';
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { bumpVersion, versionPath, type ContentVersion } from './lib/contentVersion';
import { ensureVisitorId } from './lib/guestAuth';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';

import { auth, db, emulatorTestLogin } from './firebase';
import { isOwnerEmail, resolveSettings } from './defaults';
import { applyTheme, isNightNow } from './theme';
import type { AppVersion, Guest, GuestbookEntry, LayoutConfig, Photo, Settings, Story, View } from './types';
import { cn, guestUrl, store, uid } from './lib/utils';
import { reportError, toast } from './lib/toast';
import { useDriveSync } from './lib/useDriveSync';
import { useStorageUsage } from './lib/useStorageUsage';
import { useIdleDisconnect } from './lib/useIdleDisconnect';
import { useWeddingRemoval } from './lib/useWeddingRemoval';
import { wipedEvents } from './lib/wipeWedding';
import { Toaster } from './components/Toaster';
import { QRModal } from './components/QRModal';
import { WelcomeOverlay, type InstallPromptEvent } from './components/WelcomeOverlay';
import { LandingView } from './views/LandingView';
import { CameraView } from './views/CameraView';
import { GuestbookView } from './views/GuestbookView';
import { StoryGallery } from './views/StoryGallery';

// The dashboard is only downloaded by the couple, keeping the guest app small.
const AdminDashboard = lazy(() => import('./admin/AdminDashboard'));

const VIEWS: View[] = ['landing', 'camera', 'guestbook', 'gallery', 'admin'];
const viewFromHash = (): View => {
  const h = window.location.hash.replace('#', '') as View;
  return VIEWS.includes(h) ? h : 'landing';
};
const initialAppId =new URLSearchParams(window.location.search).get('appId') || 'default';

const keys = {
  settings: (appId: string) => `wl:${appId}:settings`,
  guest: (appId: string) => `wl:${appId}:guest`,
  count: (appId: string, guestId: string) => `wl:${appId}:count:${guestId}`,
  // Which version of the design / story this phone already has a copy of.
  settingsVersion: (appId: string) => `wl:${appId}:settingsVersion`,
  storiesVersion: (appId: string) => `wl:${appId}:storiesVersion`,
};

export default function App() {
  const [appId, setAppId] = useState(initialAppId);
  const appIdRef = useRef(appId);
  const [view, setView] = useState<View>(viewFromHash);

  // Signed-in Google account. Owners are admins of every event; anyone else is an
  // admin only of the events the owners added them to (myEvents).
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminStatus, setAdminStatus] = useState<'none' | 'checking' | 'yes'>('none');
  const [myEvents, setMyEvents] = useState<string[]>([]);
  const isOwner = !!authUser && isOwnerEmail(authUser.email);
  const isAdmin = !!authUser && adminStatus === 'yes' && (isOwner || myEvents.includes(appId));
  const user = isAdmin ? authUser : null;

  // Last known settings are cached on the device so the right design shows instantly.
  const [settings, setSettings] = useState<Settings>(() => resolveSettings(store.get(keys.settings(initialAppId), null)));
  const settingsRef = useRef(settings);
  const pendingSave = useRef<{ path: string; appId: string; data: Settings; timer: number } | null>(null);

  const [stories, setStories] = useState<Story[]>([]);
  const [guestbook, setGuestbook] = useState<GuestbookEntry[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [apps, setApps] = useState<AppVersion[]>([]);
  // Whether the dashboard's lists have fully arrived from the server (for the storage estimate).
  const [loaded, setLoaded] = useState({ photos: false, guests: false, guestbook: false });

  const [guest, setGuest] = useState<Guest | null>(() => store.get(keys.guest(initialAppId), null));
  const [photoCount, setPhotoCount] = useState(0);

  const [editMode, setEditMode] = useState(false);
  const editable = isAdmin && editMode;
  const [showQR, setShowQR] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showWelcome, setShowWelcome] = useState(
    () => !store.get('wl:welcomed', false) && viewFromHash() !== 'admin' && !window.matchMedia?.('(display-mode: standalone)').matches,
  );
  const [clock, setClock] = useState(() => Date.now());

  // ---------- Navigation (works with the phone's back button) ----------
  const navigate = useCallback((v: View) => {
    setView(v);
    const hash = v === 'landing' ? '' : `#${v}`;
    if (window.location.hash !== hash) {
      window.history.pushState(null, '', window.location.pathname + window.location.search + hash);
    }
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => setView(viewFromHash());
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onPop);
    };
  }, []);

  // ---------- Auth ----------
  // Local testing only: ?testLogin=<email> signs in on the emulator (see firebase.ts).
  useEffect(() => {
    emulatorTestLogin().catch((err) => reportError(err, 'Test sign-in failed'));
  }, []);

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setAuthUser(u);
        setAuthReady(true);
      }),
    [],
  );

  // Owners are admins straight away. Anyone else is looked up in every event's
  // admins list; it is watched live, so removing someone takes effect immediately.
  useEffect(() => {
    const email = authUser?.email?.toLowerCase();
    setMyEvents([]);
    if (!authUser || !email) {
      setAdminStatus('none');
      return;
    }
    if (isOwnerEmail(email)) {
      setAdminStatus('yes');
      return;
    }
    setAdminStatus('checking');
    let wasAdmin = false;
    const deny = (message: string) => {
      setAdminStatus('none');
      setMyEvents([]);
      toast(message, 'error');
      signOut(auth).catch(() => undefined);
    };
    const denyMessage = () =>
      wasAdmin ? 'Your admin access was removed.' : `${authUser.email} is not an admin of any wedding here. Ask the owners to add you.`;
    return onSnapshot(
      query(collectionGroup(db, 'admins'), where('email', '==', email)),
      (snap) => {
        const events = snap.docs.map((d) => d.ref.parent.parent?.id).filter((id): id is string => !!id);
        if (events.length) {
          wasAdmin = true;
          setMyEvents(events);
          setAdminStatus('yes');
        } else if (!snap.metadata.fromCache) {
          // A "none" answer from the phone's cache may be out of date: wait for the server.
          deny(denyMessage());
        }
      },
      (err) => {
        if ((err as { code?: string }).code === 'permission-denied') deny(denyMessage());
        else deny('Could not check your admin access. Check your internet connection and sign in again.');
      },
    );
  }, [authUser]);

  const adminLogin = async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      navigate('admin');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      if (code === 'auth/unauthorized-domain') {
        toast(
          `This website address (${window.location.hostname}) is not allowed to sign in yet. Add it in Firebase console → Authentication → Settings → Authorized domains.`,
          'error',
        );
      } else if (code === 'auth/popup-blocked') {
        toast('The sign-in window was blocked. Allow pop-ups for this site and try again.', 'error');
      } else if (code === 'auth/operation-not-allowed') {
        toast('Google sign-in is not switched on. Enable it in Firebase console → Authentication → Sign-in method.', 'error');
      } else {
        reportError(err, 'Sign-in failed');
      }
    }
  };

  const adminLogout = () => {
    setEditMode(false);
    signOut(auth).catch((err) => reportError(err, 'Sign-out failed'));
    navigate('landing');
  };

  // ---------- Settings: live from Firestore, saved with a short delay ----------
  const flushSettings = useCallback(() => {
    const p = pendingSave.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    pendingSave.current = null;
    // Saved together with a new version number, so guests' phones know to download it again.
    const batch = writeBatch(db);
    batch.set(doc(db, p.path), p.data);
    bumpVersion(batch, p.appId, 'settings');
    batch.commit().catch((err) => reportError(err, 'Could not save your changes'));
  }, []);

  const patchSettings = useCallback(
    (fn: (s: Settings) => Settings) => {
      const next = fn(settingsRef.current);
      settingsRef.current = next;
      setSettings(next);
      const path = `apps/${appIdRef.current}/settings/config`;
      if (pendingSave.current) window.clearTimeout(pendingSave.current.timer);
      pendingSave.current = { path, appId: appIdRef.current, data: next, timer: window.setTimeout(flushSettings, 600) };
    },
    [flushSettings],
  );

  useEffect(() => {
    window.addEventListener('pagehide', flushSettings);
    return () => window.removeEventListener('pagehide', flushSettings);
  }, [flushSettings]);

  // ---------- Design & story versions (see lib/contentVersion) ----------
  // One tiny document tells every phone when the design or story has changed.
  // `appId` is kept with it so a version is never used for the wrong event.
  const [version, setVersion] = useState<{ appId: string; data: ContentVersion | null } | null>(null);
  useEffect(() => {
    setVersion(null);
    return onSnapshot(
      doc(db, versionPath(appId)),
      (snap) => {
        // "Not there" from the phone's cache may be out of date: wait for the server.
        const fromCache = snap.metadata.fromCache;
        const exists = snap.exists();
        if (!exists && fromCache) return;
        setVersion({ appId, data: exists ? (snap.data() as ContentVersion) : null });
      },
      () => setVersion({ appId, data: null }),
    );
  }, [appId]);
  // null: not known yet. Number 0: this event has no version document (older events), so always download.
  const versionData = version?.appId === appId ? version.data : undefined;
  const settingsVersion = versionData === undefined ? null : (versionData?.settings ?? 0);
  const storiesVersion = versionData === undefined ? null : (versionData?.stories ?? 0);

  // Older events have no version document yet: the couple's dashboard creates it.
  useEffect(() => {
    if (!isAdmin || version?.appId !== appId || version.data !== null || wipedEvents.has(appId)) return;
    const now = Date.now();
    setDoc(doc(db, versionPath(appId)), { settings: now, stories: now }, { merge: true }).catch(() => undefined);
  }, [isAdmin, appId, version]);

  const applyRawSettings = useCallback((id: string, raw: Record<string, unknown> | null) => {
    const next = resolveSettings(raw);
    settingsRef.current = next;
    setSettings(next);
    return store.set(keys.settings(id), raw);
  }, []);

  // The couple: the design live, so their edits show straight away.
  useEffect(() => {
    if (!isAdmin) return;
    const path = `apps/${appId}/settings/config`;
    return onSnapshot(
      doc(db, path),
      (snap) => {
        // Edits that are about to be saved win over what the server sent.
        if (pendingSave.current?.path === path) return;
        applyRawSettings(appId, snap.exists() ? snap.data() : null);
      },
      (err) => reportError(err, 'Could not load the wedding settings'),
    );
  }, [appId, isAdmin, applyRawSettings]);

  // Guests: the design is kept on the phone and only downloaded again when its
  // version changes (or this phone has no copy yet).
  useEffect(() => {
    if (isAdmin || settingsVersion === null) return;
    const have = store.get<number | null>(keys.settingsVersion(appId), null);
    if (settingsVersion !== 0 && have === settingsVersion && store.get(keys.settings(appId), null) !== null) return;
    let cancelled = false;
    getDoc(doc(db, `apps/${appId}/settings/config`))
      .then((snap) => {
        if (cancelled) return;
        const saved = applyRawSettings(appId, snap.exists() ? snap.data() : null);
        // Only remember the version if this really came from the server and was stored.
        if (saved && !snap.metadata.fromCache && settingsVersion !== 0) store.set(keys.settingsVersion(appId), settingsVersion);
      })
      .catch(() => undefined); // offline: keep showing the copy on the phone
    return () => {
      cancelled = true;
    };
  }, [appId, isAdmin, settingsVersion, applyRawSettings]);

  const updateLayout = useCallback(
    (id: string, layout: LayoutConfig | null) =>
      patchSettings((s) => {
        const next = { ...s.layout };
        if (layout) next[id] = layout;
        else delete next[id];
        return { ...s, layout: next };
      }),
    [patchSettings],
  );

  // ---------- Live data ----------
  // Only download what is on screen, so 100+ guests at once stay well inside
  // Firebase's free daily limits. The story (with its photos) loads once a
  // guest opens it, and stays loaded after that.
  const [storyOpened, setStoryOpened] = useState(view === 'gallery');
  useEffect(() => {
    if (view === 'gallery') setStoryOpened(true);
  }, [view]);
  const needStories = storyOpened || isAdmin;
  const storiesQuery = useCallback((id: string) => query(collection(db, `apps/${id}/stories`), orderBy('order', 'asc')), []);

  // The couple: the story live, so their edits show straight away.
  useEffect(() => {
    if (!isAdmin) return;
    setStories([]); // not the previous event's chapters while this one loads
    return onSnapshot(
      storiesQuery(appId),
      (snap) => setStories(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Story)),
      (err) => reportError(err, 'Could not load the story'),
    );
  }, [appId, isAdmin, storiesQuery]);

  // Guests: the story (with its pictures) is kept in the phone's Firebase cache
  // and only downloaded again when its version changes. The number of chapters
  // is remembered too, so a cache that lost some of them is noticed.
  useEffect(() => {
    if (isAdmin || !needStories || storiesVersion === null) return;
    let cancelled = false;
    const show = (docs: { id: string; data: () => object }[]) => {
      if (!cancelled) setStories(docs.map((d) => ({ id: d.id, ...d.data() }) as Story));
    };
    (async () => {
      const have = store.get<{ v: number; count: number } | null>(keys.storiesVersion(appId), null);
      if (storiesVersion !== 0 && have?.v === storiesVersion) {
        try {
          const cached = await getDocsFromCache(storiesQuery(appId));
          if (cached.size === have.count) return show(cached.docs);
        } catch {
          /* not in the cache: download below */
        }
      }
      const snap = await getDocs(storiesQuery(appId));
      show(snap.docs);
      if (!cancelled && !snap.metadata.fromCache && storiesVersion !== 0) {
        store.set(keys.storiesVersion(appId), { v: storiesVersion, count: snap.size });
      }
    })().catch((err) => reportError(err, 'Could not load the story'));
    return () => {
      cancelled = true;
    };
  }, [appId, isAdmin, needStories, storiesVersion, storiesQuery]);

  // Guestbook messages are private: a guest only gets their own (matched by this
  // phone's private sign-in id); the event's admins get all of them.
  const needGuestbook = view === 'guestbook' || isAdmin;
  const visitorUid = authUser?.uid ?? null;
  useEffect(() => {
    setGuestbook([]);
    setLoaded((l) => ({ ...l, guestbook: false }));
    if (!needGuestbook) return;
    const base = collection(db, `apps/${appId}/guestbook`);
    if (!isAdmin && !visitorUid) return; // signing in anonymously first
    const q = isAdmin ? query(base, orderBy('createdAt', 'desc')) : query(base, where('authorUid', '==', visitorUid));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as GuestbookEntry);
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setGuestbook(list);
        if (!snap.metadata.fromCache) setLoaded((l) => (l.guestbook ? l : { ...l, guestbook: true }));
      },
      (err) => reportError(err, 'Could not load the guestbook'),
    );
  }, [appId, needGuestbook, isAdmin, visitorUid]);

  // Every visitor gets a private anonymous sign-in (see lib/guestAuth), also
  // again after the couple signs out on this phone.
  useEffect(() => {
    if (authReady && !authUser) ensureVisitorId().catch(() => undefined);
  }, [authReady, authUser]);

  useEffect(() => {
    // Start empty for every event, so nothing acts on the previous event's lists
    // (storage estimate, Drive copy, removal) while the new ones load.
    setPhotos([]);
    setGuests([]);
    setLoaded((l) => ({ ...l, photos: false, guests: false }));
    if (!isAdmin) return;
    const unsubPhotos = onSnapshot(
      query(collection(db, `apps/${appId}/photos`), orderBy('createdAt', 'desc')),
      (snap) => {
        setPhotos(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Photo));
        if (!snap.metadata.fromCache) setLoaded((l) => (l.photos ? l : { ...l, photos: true }));
      },
      (err) => reportError(err, 'Could not load the photos'),
    );
    const unsubGuests = onSnapshot(
      query(collection(db, `apps/${appId}/guests`), orderBy('createdAt', 'desc')),
      (snap) => {
        setGuests(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Guest));
        if (!snap.metadata.fromCache) setLoaded((l) => (l.guests ? l : { ...l, guests: true }));
      },
      (err) => reportError(err, 'Could not load the guest notes'),
    );
    return () => {
      unsubPhotos();
      unsubGuests();
    };
  }, [appId, isAdmin]);

  // Events this person may open: all of them for owners, their own for event admins.
  const myEventsKey = myEvents.join(',');
  useEffect(() => {
    const sortApps = (list: AppVersion[]) =>
      [...list].sort((a, b) => (a.id === 'default' ? -1 : b.id === 'default' ? 1 : (a.createdAt || '').localeCompare(b.createdAt || '')));
    if (isOwner && adminStatus === 'yes') {
      return onSnapshot(
        collection(db, 'apps'),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AppVersion);
          if (!list.some((a) => a.id === 'default')) list.push({ id: 'default', name: 'Main wedding', createdAt: '' });
          setApps(sortApps(list));
        },
        (err) => reportError(err, 'Could not load the list of weddings'),
      );
    }
    const ids = myEventsKey ? myEventsKey.split(',') : [];
    if (!ids.length) {
      setApps([]);
      return;
    }
    const found = new Map<string, AppVersion>(ids.map((id) => [id, { id, name: id === 'default' ? 'Main wedding' : id, createdAt: '' }]));
    setApps(sortApps([...found.values()]));
    const unsubs = ids.map((id) =>
      onSnapshot(
        doc(db, 'apps', id),
        (snap) => {
          if (snap.exists()) found.set(id, { id, ...snap.data() } as AppVersion);
          setApps(sortApps([...found.values()]));
        },
        () => undefined,
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [isOwner, adminStatus, myEventsKey]);

  // A couple who signs in is taken to their own event (they cannot open the others).
  useEffect(() => {
    if (isOwner || !myEvents.length || myEvents.includes(appId)) return;
    if (view === 'admin') switchApp(myEvents.includes('default') ? 'default' : myEvents[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner, myEventsKey, appId, view]);

  const switchApp = (id: string) => {
    flushSettings();
    appIdRef.current = id;
    setAppId(id);
    const cached = resolveSettings(store.get(keys.settings(id), null));
    settingsRef.current = cached;
    setSettings(cached);
    const url = new URL(window.location.href);
    if (id === 'default') url.searchParams.delete('appId');
    else url.searchParams.set('appId', id);
    window.history.replaceState(null, '', url);
  };

  // ---------- Guest (remembered on this phone) ----------
  useEffect(() => {
    const g = store.get<Guest | null>(keys.guest(appId), null);
    setGuest(g);
    setPhotoCount(g ? store.get(keys.count(appId, g.id), 0) : 0);
  }, [appId]);

  const startGuest = async (name: string, letter: string) => {
    const g: Guest = { id: uid(), name: name.trim().slice(0, 100), letter: letter.trim().slice(0, 5000), createdAt: new Date().toISOString() };
    setGuest(g);
    setPhotoCount(0);
    store.set(keys.guest(appId), g);
    // Not awaited so a weak signal doesn't block the guest; it syncs when it can.
    setDoc(doc(db, `apps/${appId}/guests/${g.id}`), { name: g.name, letter: g.letter, createdAt: g.createdAt }).catch((err) =>
      reportError(err, 'Your note could not be saved'),
    );
    navigate('camera');
  };

  const switchGuest = () => {
    store.remove(keys.guest(appId));
    setGuest(null);
    setPhotoCount(0);
  };

  const changeCount = (delta: number) => {
    if (!guest) return;
    setPhotoCount((c) => {
      const n = Math.max(0, c + delta);
      store.set(keys.count(appId, guest.id), n);
      return n;
    });
  };

  // ---------- Theme ----------
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const night = isNightNow(settings.theme, new Date(clock));
  useEffect(() => applyTheme(settings, night), [settings, night]);

  // ---------- Copy photos to the couple's Google Drive (while an admin is signed in) ----------
  // The owner removed this wedding (see lib/useWeddingRemoval).
  const removingApp = !!apps.find((a) => a.id === appId)?.deleting;
  const drive = useDriveSync({
    user,
    appId,
    appName: apps.find((a) => a.id === appId)?.name ?? appId,
    photos,
    entries: guestbook,
    guests,
    settings,
    patchSettings,
    removing: removingApp,
  });

  // ---------- Disconnect from Firebase while the app is in the background ----------
  // (after uploads finish). A couple's dashboard copying to Google Drive stays connected.
  useIdleDisconnect(isAdmin && drive.canFree && (drive.window.open || removingApp));

  // ---------- A wedding the owner removed: copy it to its Google Drive, then delete it ----------
  const removal = useWeddingRemoval({
    isAdmin,
    isOwner,
    appId,
    app: apps.find((a) => a.id === appId),
    ready: isAdmin && loaded.photos && loaded.guests && loaded.guestbook,
    settings,
    drive,
    onDone: () => (isOwner ? switchApp('default') : navigate('landing')),
  });

  // ---------- Firebase storage estimate; frees up space automatically at 80% (couples and owners) ----------
  const storage = useStorageUsage({
    enabled: isAdmin,
    // No storage estimate for a wedding that is being deleted (it would be written again).
    ready: isAdmin && loaded.photos && loaded.guests && loaded.guestbook && !removingApp && !wipedEvents.has(appId),
    appId,
    photos,
    entries: guestbook,
    guests,
    stories,
    settings,
    drive,
  });

  // ---------- "Add to home screen" ----------
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const c = settings.content;
  const t = settings.theme;
  // The camera page is full screen once the guest has entered their name.
  const cameraFullScreen = view === 'camera' && (!!guest || editable);
  const navItems: { v: View; label: string; icon: typeof Heart }[] = [
    { v: 'landing', label: c.navHome, icon: Home },
    { v: 'gallery', label: c.navStory, icon: BookHeart },
    { v: 'camera', label: c.navCamera, icon: Camera },
    { v: 'guestbook', label: c.navGuestbook, icon: Mic },
    ...(isAdmin ? [{ v: 'admin' as View, label: 'Admin', icon: SettingsIcon }] : []),
  ];

  return (
    <div className="min-h-screen flex flex-col relative">
      {t.backgroundImageUrl && (
        <div
          aria-hidden
          className="fixed inset-0 z-0 transition-all duration-1000 pointer-events-none"
          style={{
            backgroundImage: `url("${t.backgroundImageUrl}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: t.backgroundBlur ? `blur(${t.backgroundBlur}px)` : undefined,
            transform: t.backgroundBlur ? 'scale(1.05)' : undefined,
            opacity: t.backgroundOpacity,
          }}
        />
      )}
      {t.backgroundImageUrl && t.backgroundVeil > 0 && (
        <div aria-hidden className="fixed inset-0 z-0 pointer-events-none bg-warm-cream" style={{ opacity: t.backgroundVeil }} />
      )}

      <header
        className={cn(
          'px-4 md:px-6 py-4 flex justify-between items-center gap-4 border-b border-warm-olive/10 bg-warm-cream/80 backdrop-blur-md sticky top-0 z-50',
          // On phones the camera takes the whole screen, like the phone's own camera app.
          cameraFullScreen && 'max-md:hidden',
        )}
      >
        <button onClick={() => navigate('landing')} className="flex items-center gap-2 min-w-0">
          <Heart className="text-warm-olive fill-warm-olive shrink-0" size={22} />
          <h1 className="text-xl md:text-2xl font-serif font-semibold tracking-tight truncate">{c.siteTitle}</h1>
        </button>

        <nav className="hidden md:flex items-center gap-6 text-xs uppercase tracking-widest font-sans font-semibold">
          {navItems
            .filter((n) => n.v !== 'landing')
            .map((n) => (
              <button
                key={n.v}
                onClick={() => navigate(n.v)}
                className={cn('hover:text-warm-olive transition-colors', view === n.v && 'text-warm-olive underline underline-offset-8')}
              >
                {n.label}
              </button>
            ))}
        </nav>

        <div className="flex items-center gap-1 shrink-0">
          <button onClick={() => setShowQR(true)} aria-label="Invite guests (QR code)" className="p-2 hover:bg-warm-olive/10 rounded-full transition-colors">
            <QrCode size={20} />
          </button>
          {isAdmin && (
            <button onClick={adminLogout} aria-label="Sign out" title="Sign out" className="p-2 hover:bg-warm-olive/10 rounded-full transition-colors">
              <LogOut size={20} />
            </button>
          )}
        </div>
      </header>

      <AnimatePresence>
        {showQR && (
          <QRModal url={guestUrl(appId)} title={c.qrTitle} text={c.qrText} isAdmin={isAdmin} onClose={() => setShowQR(false)} />
        )}
      </AnimatePresence>

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 md:px-6 pt-6 pb-32 md:pb-12 relative z-10">
        <AnimatePresence mode="wait">
          {view === 'landing' && (
            <LandingView
              key="landing"
              settings={settings}
              guest={guest}
              editable={editable}
              onStart={startGuest}
              onSwitchGuest={switchGuest}
              onNavigate={navigate}
              onUpdateLayout={updateLayout}
            />
          )}
          {view === 'camera' && (
            <CameraView
              key="camera"
              appId={appId}
              settings={settings}
              guest={guest}
              count={photoCount}
              editable={editable}
              onCountChange={changeCount}
              onNavigate={navigate}
              onUpdateLayout={updateLayout}
            />
          )}
          {view === 'guestbook' && (
            <GuestbookView
              key="guestbook"
              appId={appId}
              settings={settings}
              guest={guest}
              entries={guestbook}
              isAdmin={isAdmin}
              editable={editable}
              onNavigate={navigate}
              onUpdateLayout={updateLayout}
            />
          )}
          {view === 'gallery' && <StoryGallery key="gallery" stories={stories} settings={settings} editable={editable} onUpdateLayout={updateLayout} />}
          {view === 'admin' && (
            <motion.div key="admin" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {isAdmin && user ? (
                <Suspense fallback={<Spinner />}>
                  <AdminDashboard
                    appId={appId}
                    apps={apps}
                    settings={settings}
                    stories={stories}
                    photos={photos}
                    guests={guests}
                    guestbook={guestbook}
                    userEmail={user.email ?? ''}
                    editMode={editMode}
                    patchSettings={patchSettings}
                    onSetEditMode={setEditMode}
                    onSwitchApp={switchApp}
                    onNavigate={navigate}
                    onShowQR={() => setShowQR(true)}
                    onSignOut={adminLogout}
                    drive={drive}
                    storage={storage}
                    removalPhase={removal.phase}
                    isOwner={isOwner}
                  />
                </Suspense>
              ) : authReady && adminStatus !== 'checking' && !(adminStatus === 'yes' && myEvents.length) ? (
                <AdminLogin onLogin={adminLogin} />
              ) : (
                <Spinner />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {view !== 'admin' && !cameraFullScreen && (
          <footer className="mt-20 text-center space-y-2 text-xs font-sans text-warm-muted">
            {c.footerText && <p>{c.footerText}</p>}
            {!isAdmin && (
              <button onClick={() => navigate('admin')} className="opacity-60 hover:opacity-100 underline underline-offset-4">
                Couple login
              </button>
            )}
          </footer>
        )}
      </main>

      {editable && view !== 'admin' && (
        <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 pl-5 pr-2 py-2 rounded-full bg-warm-olive text-on-primary shadow-2xl font-sans text-xs">
          <span className="font-semibold">Visual Edit Mode: drag the outlined blocks</span>
          <button onClick={() => setEditMode(false)} className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/20 font-bold uppercase tracking-widest">
            <Check size={12} /> Done
          </button>
        </div>
      )}

      <nav
        className={cn(
          'md:hidden fixed bottom-0 left-0 right-0 backdrop-blur-md border-t flex justify-around px-2 pt-3 safe-bottom z-50',
          cameraFullScreen ? 'bg-black/45 border-white/10' : 'bg-warm-paper/90 border-warm-olive/10',
        )}
      >
        {navItems.map(({ v, label, icon: Icon }) => (
          <button
            key={v}
            onClick={() => navigate(v)}
            className={cn(
              'flex flex-col items-center gap-1 min-w-0 flex-1',
              cameraFullScreen ? (view === v ? 'text-white' : 'text-white/60') : view === v ? 'text-warm-olive' : 'text-warm-muted',
            )}
          >
            <Icon size={20} />
            <span className="text-[10px] uppercase tracking-tight font-sans truncate max-w-full">{label}</span>
          </button>
        ))}
      </nav>

      <AnimatePresence>
        {showWelcome && view !== 'admin' && (
          <WelcomeOverlay
            title={c.welcomeTitle}
            text={c.welcomeText}
            installPrompt={installPrompt}
            onDone={() => {
              store.set('wl:welcomed', true);
              setShowWelcome(false);
            }}
          />
        )}
      </AnimatePresence>

      <Toaster />
    </div>
  );
}

function Spinner() {
  return (
    <div className="flex justify-center py-20 text-warm-olive">
      <Loader2 className="animate-spin" size={32} />
    </div>
  );
}

function AdminLogin({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="max-w-md mx-auto text-center bg-warm-paper p-10 rounded-card border border-warm-olive/10 shadow-sm space-y-6 mt-8">
      <div className="w-16 h-16 bg-warm-olive/10 rounded-full flex items-center justify-center mx-auto">
        <SettingsIcon className="text-warm-olive" size={28} />
      </div>
      <h2 className="text-3xl font-serif italic">Couple Login</h2>
      <p className="text-sm text-warm-muted">Sign in with your Google account to edit the app and see all photos and messages.</p>
      <button
        onClick={onLogin}
        className="w-full bg-warm-olive text-on-primary p-4 rounded-btn font-sans font-semibold uppercase tracking-widest flex items-center justify-center gap-2 hover:opacity-90"
      >
        <LogIn size={18} /> Sign in with Google
      </button>
    </div>
  );
}

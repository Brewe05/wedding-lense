import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookHeart, Camera, Check, Heart, Home, Loader2, LogIn, LogOut, Mic, QrCode, Settings as SettingsIcon } from 'lucide-react';
import { collection, collectionGroup, doc, onSnapshot, orderBy, query, setDoc, where } from 'firebase/firestore';
import { ensureVisitorId } from './lib/guestAuth';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';

import { auth, db } from './firebase';
import { isOwnerEmail, resolveSettings } from './defaults';
import { applyTheme, isNightNow } from './theme';
import type { AppVersion, Guest, GuestbookEntry, LayoutConfig, Photo, Settings, Story, View } from './types';
import { cn, guestUrl, store, uid } from './lib/utils';
import { reportError, toast } from './lib/toast';
import { useDriveSync } from './lib/useDriveSync';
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
  const pendingSave = useRef<{ path: string; data: Settings; timer: number } | null>(null);

  const [stories, setStories] = useState<Story[]>([]);
  const [guestbook, setGuestbook] = useState<GuestbookEntry[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [apps, setApps] = useState<AppVersion[]>([]);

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
    setDoc(doc(db, p.path), p.data).catch((err) => reportError(err, 'Could not save your changes'));
  }, []);

  const patchSettings = useCallback(
    (fn: (s: Settings) => Settings) => {
      const next = fn(settingsRef.current);
      settingsRef.current = next;
      setSettings(next);
      const path = `apps/${appIdRef.current}/settings/config`;
      if (pendingSave.current) window.clearTimeout(pendingSave.current.timer);
      pendingSave.current = { path, data: next, timer: window.setTimeout(flushSettings, 600) };
    },
    [flushSettings],
  );

  useEffect(() => {
    window.addEventListener('pagehide', flushSettings);
    return () => window.removeEventListener('pagehide', flushSettings);
  }, [flushSettings]);

  useEffect(() => {
    const path = `apps/${appId}/settings/config`;
    return onSnapshot(
      doc(db, path),
      (snap) => {
        // Edits that are about to be saved win over what the server sent.
        if (pendingSave.current?.path === path) return;
        const raw = snap.exists() ? snap.data() : null;
        const next = resolveSettings(raw);
        settingsRef.current = next;
        setSettings(next);
        store.set(keys.settings(appId), raw);
      },
      (err) => reportError(err, 'Could not load the wedding settings'),
    );
  }, [appId]);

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
  useEffect(() => {
    if (!needStories) return;
    return onSnapshot(
      query(collection(db, `apps/${appId}/stories`), orderBy('order', 'asc')),
      (snap) => setStories(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Story)),
      (err) => reportError(err, 'Could not load the story'),
    );
  }, [appId, needStories]);

  // Guestbook messages are private: a guest only gets their own (matched by this
  // phone's private sign-in id); the event's admins get all of them.
  const needGuestbook = view === 'guestbook' || isAdmin;
  const visitorUid = authUser?.uid ?? null;
  useEffect(() => {
    setGuestbook([]);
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
    if (!isAdmin) {
      setPhotos([]);
      setGuests([]);
      return;
    }
    const unsubPhotos = onSnapshot(
      query(collection(db, `apps/${appId}/photos`), orderBy('createdAt', 'desc')),
      (snap) => setPhotos(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Photo)),
      (err) => reportError(err, 'Could not load the photos'),
    );
    const unsubGuests = onSnapshot(
      query(collection(db, `apps/${appId}/guests`), orderBy('createdAt', 'desc')),
      (snap) => setGuests(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Guest)),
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
  const drive = useDriveSync({
    user,
    appId,
    appName: apps.find((a) => a.id === appId)?.name ?? appId,
    photos,
    settings,
    patchSettings,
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

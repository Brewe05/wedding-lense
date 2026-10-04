import React, { useState, useEffect, useRef } from 'react';
import { 
  Camera, 
  Mic, 
  Heart, 
  Download,
  Smartphone,
  Monitor,
  Image as ImageIcon, 
  Settings as SettingsIcon, 
  LogOut, 
  Plus, 
  Trash2, 
  Check, 
  Loader2, 
  ChevronRight, 
  ChevronLeft,
  Sparkles,
  User,
  QrCode,
  Palette,
  Type as TypeIcon,
  Move,
  RotateCw,
  Maximize,
  Sun,
  Moon,
  Edit3,
  Layers,
  Save,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  DndContext, 
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { QRCodeSVG } from 'qrcode.react';
import { 
  collection, 
  addDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  doc, 
  setDoc, 
  getDoc,
  deleteDoc,
  where,
  limit,
  updateDoc
} from 'firebase/firestore';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import Markdown from 'react-markdown';

import { db, auth, storage } from './firebase';
import { cn } from './lib/utils';
import { Guest, Photo, Story, GuestbookEntry, Settings, ThemeSettings, AppVersion, LayoutConfig } from './types';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };

  // If it's a transient connection/offline error, log warning without crashing
  if (errMsg.includes('unavailable') || errMsg.includes('offline') || errMsg.includes('Failed to get document because the client is offline')) {
    console.warn('Firestore Notice (Offline/Connecting):', JSON.stringify(errInfo));
    return;
  }

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  if (operationType === OperationType.CREATE || operationType === OperationType.UPDATE || operationType === OperationType.DELETE || operationType === OperationType.WRITE) {
    throw new Error(JSON.stringify(errInfo));
  }
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, errorInfo: string | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorInfo: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, errorInfo: error.message };
  }

  render() {
    if (this.state.hasError) {
      let displayMessage = "Something went wrong.";
      try {
        const parsed = JSON.parse(this.state.errorInfo || "");
        if (parsed.error) displayMessage = `Database Error: ${parsed.error}`;
      } catch (e) {
        displayMessage = this.state.errorInfo || displayMessage;
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-warm-paper">
          <div className="bg-white p-8 rounded-[40px] shadow-xl max-w-md w-full text-center space-y-6">
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
              <X size={32} />
            </div>
            <h2 className="text-2xl font-serif italic">Oops!</h2>
            <p className="text-gray-600">{displayMessage}</p>
            <button 
              onClick={() => window.location.reload()}
              className="w-full bg-warm-olive text-white p-4 rounded-2xl font-sans font-bold uppercase tracking-widest"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const DraggableElement = ({ 
  id, 
  children, 
  isAdmin, 
  isEditMode, 
  layout, 
  onLayoutChange,
  className = ""
}: { 
  id: string; 
  children: React.ReactNode; 
  isAdmin: boolean; 
  isEditMode: boolean; 
  layout?: LayoutConfig;
  onLayoutChange: (id: string, config: LayoutConfig) => void;
  className?: string;
}) => {
  if (!isAdmin || !isEditMode) {
    return (
      <div 
        style={{
          transform: layout ? `translate(${layout.x}px, ${layout.y}px) rotate(${layout.rotation || 0}deg) scale(${layout.scale || 1})` : 'none',
          width: layout?.width ? `${layout.width}px` : 'auto',
          height: layout?.height ? `${layout.height}px` : 'auto',
          position: layout ? 'absolute' : 'relative',
          transition: 'transform 0.3s ease'
        }}
        className={className}
      >
        {children}
      </div>
    );
  }

  return (
    <motion.div
      drag
      dragMomentum={false}
      onDragEnd={(_, info) => {
        onLayoutChange(id, {
          ...(layout || { x: 0, y: 0 }),
          x: (layout?.x || 0) + info.offset.x,
          y: (layout?.y || 0) + info.offset.y
        });
      }}
      style={{
        x: layout?.x || 0,
        y: layout?.y || 0,
        rotate: layout?.rotation || 0,
        scale: layout?.scale || 1,
        width: layout?.width ? `${layout.width}px` : 'auto',
        height: layout?.height ? `${layout.height}px` : 'auto',
        position: 'absolute',
        zIndex: 50,
        cursor: 'move',
        border: '2px dashed #5A5A40',
        padding: '4px',
        borderRadius: '8px',
        backgroundColor: 'rgba(90, 90, 64, 0.05)'
      }}
      className={cn("group", className)}
    >
      {children}
      <div className="absolute -top-2 -right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onLayoutChange(id, { ...(layout || { x: 0, y: 0 }), rotation: (layout?.rotation || 0) + 15 });
          }}
          className="p-1 bg-warm-olive text-white rounded-full shadow-lg"
        >
          <RotateCw size={10} />
        </button>
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onLayoutChange(id, { ...(layout || { x: 0, y: 0 }), scale: (layout?.scale || 1) + 0.1 });
          }}
          className="p-1 bg-warm-olive text-white rounded-full shadow-lg"
        >
          <Plus size={10} />
        </button>
      </div>
    </motion.div>
  );
};

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [guest, setGuest] = useState<Guest | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [view, setView] = useState<'landing' | 'camera' | 'guestbook' | 'gallery' | 'admin'>('landing');
  const [settings, setSettings] = useState<Settings>({ 
    photoLimit: 10,
    theme: {
      primaryColor: '#5A5A40',
      backgroundColor: '#f5f5f0',
      textColor: '#1a1a1a',
      fontStyle: 'classic',
      headingUnderline: 'fancy'
    },
    galleryStyle: 'list'
  });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [guestbook, setGuestbook] = useState<GuestbookEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<string>("");
  const [showQR, setShowQR] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [isNight, setIsNight] = useState(false);
  const [currentAppId, setCurrentAppId] = useState<string>('default');
  const [apps, setApps] = useState<AppVersion[]>([]);
  const [isVisualEditMode, setIsVisualEditMode] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Load appId from URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const appId = params.get('appId');
    if (appId) {
      setCurrentAppId(appId);
    }
  }, []);

  // Time-based Theme Switching
  useEffect(() => {
    const checkTime = () => {
      const hour = new Date().getHours();
      // Night is 6 PM (18) to 6 AM (6)
      setIsNight(hour >= 18 || hour < 6);
    };
    checkTime();
    const timer = setInterval(checkTime, 60000); // Check every minute
    return () => clearInterval(timer);
  }, []);

  // Dynamic Theme Application
  useEffect(() => {
    if (settings.theme) {
      const root = document.documentElement;
      const theme = settings.theme;
      const isAutoDark = theme.autoDarkMode ?? true;
      const activeNight = isAutoDark && isNight;

      const primary = (activeNight && theme.darkPrimaryColor) ? theme.darkPrimaryColor : theme.primaryColor;
      const bg = (activeNight && theme.darkBackgroundColor) ? theme.darkBackgroundColor : theme.backgroundColor;
      const text = (activeNight && theme.darkTextColor) ? theme.darkTextColor : theme.textColor;

      root.style.setProperty('--primary-color', primary);
      root.style.setProperty('--bg-color', bg);
      root.style.setProperty('--text-color', text);
      
      const fonts = {
        classic: '"Cormorant Garamond", serif',
        modern: '"Playfair Display", serif',
        script: '"Dancing Script", cursive',
        minimal: '"Inter", sans-serif'
      };
      root.style.setProperty('--heading-font', fonts[settings.theme.fontStyle] || fonts.classic);
    }
  }, [settings.theme]);

  // Auth
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        setIsAdmin(u.email === "whatswatt.co.za@gmail.com" || u.email === "brentwelsford@gmail.com");
      } else {
        setIsAdmin(false);
      }
    });
    return unsubscribe;
  }, []);

  // Fetch Apps (Admin only)
  useEffect(() => {
    if (isAdmin) {
      const unsub = onSnapshot(collection(db, 'apps'), (snapshot) => {
        const appList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AppVersion));
        setApps(appList);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, 'apps');
      });
      return unsub;
    }
  }, [isAdmin]);

  // Fetch Data for Current App
  useEffect(() => {
    // Load Settings
    const settingsPath = `apps/${currentAppId}/settings/config`;
    const unsubSettings = onSnapshot(doc(db, settingsPath), (doc) => {
      if (doc.exists()) {
        setSettings(doc.data() as Settings);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, settingsPath);
    });

    // Load Photos
    const photosPath = `apps/${currentAppId}/photos`;
    const unsubPhotos = onSnapshot(query(collection(db, photosPath), orderBy('createdAt', 'desc')), (snap) => {
      setPhotos(snap.docs.map(d => ({ id: d.id, ...d.data() } as Photo)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, photosPath);
    });

    // Load Stories
    const storiesPath = `apps/${currentAppId}/stories`;
    const unsubStories = onSnapshot(query(collection(db, storiesPath), orderBy('order', 'asc')), (snap) => {
      setStories(snap.docs.map(d => ({ id: d.id, ...d.data() } as Story)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, storiesPath);
    });

    // Load Guestbook
    const guestbookPath = `apps/${currentAppId}/guestbook`;
    const unsubGuestbook = onSnapshot(query(collection(db, guestbookPath), orderBy('createdAt', 'desc')), (snap) => {
      setGuestbook(snap.docs.map(d => ({ id: d.id, ...d.data() } as GuestbookEntry)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, guestbookPath);
    });

    return () => {
      unsubSettings();
      unsubPhotos();
      unsubStories();
      unsubGuestbook();
    };
  }, [currentAppId]);

  // AI Challenge Generation
  const generateChallenge = async () => {
    try {
      const res = await fetch('/api/challenge');
      const data = await res.json();
      setChallenge(data.challenge || "Capture a candid moment of joy.");
    } catch (err) {
      console.error(err);
      setChallenge("Capture a candid moment of joy.");
    }
  };

  useEffect(() => {
    if (view === 'camera' && !challenge) {
      generateChallenge();
    }
  }, [view]);

  const handleUpdateLayout = async (id: string, layout: LayoutConfig) => {
    const newLayout = { ...(settings.layout || {}), [id]: layout };
    await handleUpdateSettings({ ...settings, layout: newLayout });
  };

  const handleUpdateSettings = async (s: Settings) => {
    const path = `apps/${currentAppId}/settings/config`;
    try {
      setSettings(s);
      await setDoc(doc(db, path), s);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const handleUpdateStory = async (id: string, data: any) => {
    const path = `apps/${currentAppId}/stories/${id}`;
    try {
      await updateDoc(doc(db, path), data);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleDeleteStory = async (id: string) => {
    const path = `apps/${currentAppId}/stories/${id}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleDeletePhoto = async (id: string) => {
    const path = `apps/${currentAppId}/photos/${id}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleAddStory = async (story: any) => {
    const path = `apps/${currentAppId}/stories`;
    try {
      await addDoc(collection(db, path), {
        ...story,
        createdAt: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const handleCreateApp = async (name: string) => {
    const id = Math.random().toString(36).substr(2, 9);
    const newApp: AppVersion = {
      id,
      name,
      createdAt: new Date().toISOString()
    };
    try {
      await setDoc(doc(db, 'apps', id), newApp);
      // Initialize settings
      await setDoc(doc(db, `apps/${id}/settings`, 'config'), {
        photoLimit: 5,
        galleryStyle: 'list',
        theme: {
          primaryColor: '#5A5A40',
          backgroundColor: '#f5f5f0',
          textColor: '#1a1a1a',
          fontStyle: 'classic',
          headingUnderline: 'fancy'
        }
      });
      setCurrentAppId(id);
      const url = new URL(window.location.href);
      url.searchParams.set('appId', id);
      window.history.pushState({}, '', url);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `apps/${id}`);
    }
  };

  const handleDeleteApp = async (id: string) => {
    if (id === 'default') return;
    try {
      await deleteDoc(doc(db, 'apps', id));
      if (currentAppId === id) {
        setCurrentAppId('default');
        const url = new URL(window.location.href);
        url.searchParams.set('appId', 'default');
        window.history.pushState({}, '', url);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `apps/${id}`);
    }
  };

  const handleGuestLogin = (name: string, letter: string) => {
    const newGuest: Guest = {
      id: Math.random().toString(36).substr(2, 9),
      name,
      letter,
      createdAt: new Date().toISOString()
    };
    setGuest(newGuest);
    setView('camera');
  };

  const handleAdminLogin = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      setView('admin');
    } catch (err: any) {
      if (
        err?.code === 'auth/cancelled-popup-request' ||
        err?.code === 'auth/popup-closed-by-user' ||
        err?.code === 'auth/user-cancelled'
      ) {
        // User voluntarily dismissed the login popup; no error needed
        console.log('Login popup was cancelled or dismissed.');
      } else {
        console.warn('Admin sign-in notification:', err?.message || err);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const guestPhotosCount = photos.filter(p => p.guestId === guest?.id).length;

  return (
    <div className="min-h-screen flex flex-col relative">
      {/* Dynamic Background */}
      {settings.theme?.backgroundImageUrl && (
        <div 
          className="fixed inset-0 z-0 transition-all duration-1000"
          style={{
            backgroundImage: `url(${settings.theme.backgroundImageUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: `blur(${settings.theme.backgroundBlur || 0}px)`,
            opacity: isNight && (settings.theme?.autoDarkMode ?? true) ? (settings.theme.backgroundOpacity ?? 1) * 0.6 : (settings.theme.backgroundOpacity ?? 1)
          }}
        />
      )}
      
      {/* Header */}
      <header className="p-6 flex justify-between items-center border-b border-warm-olive/10 bg-warm-cream/80 backdrop-blur-md sticky top-0 z-50">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setView('landing')}>
          <Heart className="text-warm-olive fill-warm-olive" size={24} />
          <h1 className="text-2xl font-serif font-semibold tracking-tight">The Wedding Lens</h1>
        </div>
        
        <nav className="hidden md:flex items-center gap-6 text-sm uppercase tracking-widest font-sans font-medium">
          <button onClick={() => setView('gallery')} className={cn("hover:text-warm-olive transition-colors", view === 'gallery' && "text-warm-olive underline underline-offset-8")}>Our Story</button>
          <button onClick={() => setView('camera')} className={cn("hover:text-warm-olive transition-colors", view === 'camera' && "text-warm-olive underline underline-offset-8")}>Camera</button>
          <button onClick={() => setView('guestbook')} className={cn("hover:text-warm-olive transition-colors", view === 'guestbook' && "text-warm-olive underline underline-offset-8")}>Guestbook</button>
          {isAdmin && (
            <button onClick={() => setView('admin')} className={cn("hover:text-warm-olive transition-colors", view === 'admin' && "text-warm-olive underline underline-offset-8")}>Admin</button>
          )}
        </nav>

        <div className="flex items-center gap-4">
          <button onClick={() => setShowQR(true)} className="p-2 hover:bg-warm-olive/5 rounded-full transition-colors">
            <QrCode size={20} />
          </button>
          {user ? (
            <button onClick={() => signOut(auth)} className="p-2 hover:bg-warm-olive/5 rounded-full transition-colors" title="Sign Out">
              <LogOut size={20} />
            </button>
          ) : (
            <button 
              onClick={handleAdminLogin} 
              disabled={isLoggingIn}
              className="p-2 hover:bg-warm-olive/5 rounded-full transition-colors disabled:opacity-50"
              title="Admin Login"
            >
              {isLoggingIn ? <Loader2 size={20} className="animate-spin text-warm-olive" /> : <SettingsIcon size={20} />}
            </button>
          )}
        </div>
      </header>

      {/* QR Modal */}
      <AnimatePresence>
        {showQR && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-6"
            onClick={() => setShowQR(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white p-8 rounded-[40px] text-center space-y-6 max-w-sm w-full"
              onClick={e => e.stopPropagation()}
            >
              <h3 className="text-2xl font-serif italic">Invite Guests</h3>
              <div className="bg-white p-4 rounded-3xl border-4 border-warm-cream inline-block">
                <QRCodeSVG 
                  value={`${(process.env.APP_URL || window.location.origin).replace('ais-dev-', 'ais-pre-').replace(/\/$/, '')}${window.location.pathname}?appId=${currentAppId}&source=qr`} 
                  size={200} 
                />
              </div>
              <p className="text-sm text-gray-500">Scan this code to join the wedding lens!</p>
              <button 
                onClick={() => setShowQR(false)}
                className="w-full bg-warm-olive text-white p-4 rounded-2xl font-sans font-bold uppercase tracking-widest"
              >
                Close
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl mx-auto w-full p-6 relative z-10">
        <AnimatePresence mode="wait">
          {view === 'landing' && (
            <LandingView 
              key="landing" 
              onStart={handleGuestLogin} 
              guest={guest} 
              settings={settings}
              isAdmin={isAdmin}
              isEditMode={isVisualEditMode}
              onUpdateLayout={handleUpdateLayout}
            />
          )}
          {view === 'camera' && (
            <CameraView 
              key="camera" 
              guest={guest} 
              limit={settings.photoLimit} 
              count={guestPhotosCount} 
              challenge={challenge}
              onNewChallenge={generateChallenge}
              isAdmin={isAdmin}
              isEditMode={isVisualEditMode}
              layout={settings.layout?.['camera-header']}
              onUpdateLayout={handleUpdateLayout}
              currentAppId={currentAppId}
            />
          )}
          {view === 'guestbook' && (
            <GuestbookView 
              key="guestbook" 
              guest={guest} 
              entries={guestbook}
              isAdmin={isAdmin}
              isEditMode={isVisualEditMode}
              layout={settings.layout?.['guestbook-header']}
              onUpdateLayout={handleUpdateLayout}
              currentAppId={currentAppId}
            />
          )}
          {view === 'gallery' && (
            <StoryGallery 
              key="gallery" 
              stories={stories} 
              style={settings.galleryStyle || 'list'} 
              settings={settings}
              isAdmin={isAdmin}
              isEditMode={isVisualEditMode}
              onUpdateLayout={handleUpdateLayout}
            />
          )}
          {view === 'admin' && isAdmin && (
            <AdminDashboard 
              key="admin" 
              settings={settings} 
              stories={stories} 
              photos={photos}
              apps={apps}
              currentAppId={currentAppId}
              isVisualEditMode={isVisualEditMode}
              onSetVisualEditMode={setIsVisualEditMode}
              onSwitchApp={(id) => {
                setCurrentAppId(id);
                const url = new URL(window.location.href);
                url.searchParams.set('appId', id);
                window.history.pushState({}, '', url);
              }}
              onCreateApp={handleCreateApp}
              onDeleteApp={handleDeleteApp}
              onUpdateSettings={handleUpdateSettings}
              onUpdateStory={handleUpdateStory}
              onDeleteStory={handleDeleteStory}
              onDeletePhoto={handleDeletePhoto}
              onAddStory={handleAddStory}
            />
          )}
        </AnimatePresence>
      </main>

      {/* Mobile Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-warm-paper/80 backdrop-blur-md border-t border-warm-olive/10 flex justify-around p-4 z-50">
        <button onClick={() => setView('gallery')} className={cn("flex flex-col items-center gap-1", view === 'gallery' ? "text-warm-olive" : "text-gray-400")}>
          <Heart size={20} />
          <span className="text-[10px] uppercase tracking-tighter">Story</span>
        </button>
        <button onClick={() => setView('camera')} className={cn("flex flex-col items-center gap-1", view === 'camera' ? "text-warm-olive" : "text-gray-400")}>
          <Camera size={20} />
          <span className="text-[10px] uppercase tracking-tighter">Camera</span>
        </button>
        <button onClick={() => setView('guestbook')} className={cn("flex flex-col items-center gap-1", view === 'guestbook' ? "text-warm-olive" : "text-gray-400")}>
          <Mic size={20} />
          <span className="text-[10px] uppercase tracking-tighter">Voice</span>
        </button>
      </nav>

      {/* Welcome Overlay */}
      <AnimatePresence>
        {showWelcome && (
          <WelcomeOverlay onAccept={() => setShowWelcome(false)} />
        )}
      </AnimatePresence>
    </div>
  );
}

function WelcomeOverlay({ onAccept }: { onAccept: () => void }) {
  const [step, setStep] = useState<'choice' | 'instructions'>('choice');

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-warm-olive/20 backdrop-blur-xl z-[200] flex items-center justify-center p-6"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="bg-white p-8 rounded-[40px] shadow-2xl max-w-sm w-full text-center space-y-8"
      >
        <div className="w-20 h-20 bg-warm-olive/10 rounded-full flex items-center justify-center mx-auto">
          <Heart className="text-warm-olive fill-warm-olive" size={40} />
        </div>

        <div className="space-y-2">
          <h2 className="text-3xl font-serif italic">Welcome to the Wedding</h2>
          <p className="text-sm text-gray-500">Capture and share the most beautiful moments of our special day.</p>
        </div>

        {step === 'choice' ? (
          <div className="grid gap-4">
            <button 
              onClick={() => setStep('instructions')}
              className="flex items-center gap-4 p-4 rounded-2xl bg-warm-olive text-white text-left hover:bg-warm-olive/90 transition-all"
            >
              <div className="p-2 bg-white/20 rounded-xl">
                <Download size={24} />
              </div>
              <div>
                <p className="font-bold">Download App</p>
                <p className="text-[10px] opacity-80">Add to your home screen for the best experience</p>
              </div>
            </button>

            <button 
              onClick={onAccept}
              className="flex items-center gap-4 p-4 rounded-2xl bg-warm-cream text-warm-olive text-left hover:bg-warm-olive/5 transition-all"
            >
              <div className="p-2 bg-warm-olive/10 rounded-xl">
                <Monitor size={24} />
              </div>
              <div>
                <p className="font-bold">Use in Browser</p>
                <p className="text-[10px] opacity-80">Continue without installing</p>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-4 text-left">
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-warm-olive text-white flex items-center justify-center text-xs flex-shrink-0 mt-1">1</div>
                <p className="text-sm">Tap the <strong>Share</strong> button in your browser menu.</p>
              </div>
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-warm-olive text-white flex items-center justify-center text-xs flex-shrink-0 mt-1">2</div>
                <p className="text-sm">Select <strong>'Add to Home Screen'</strong>.</p>
              </div>
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-full bg-warm-olive text-white flex items-center justify-center text-xs flex-shrink-0 mt-1">3</div>
                <p className="text-sm">Open the app from your home screen and enjoy!</p>
              </div>
            </div>
            <button 
              onClick={onAccept}
              className="w-full bg-warm-olive text-white p-4 rounded-2xl font-sans font-bold uppercase tracking-widest"
            >
              Got it!
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

// --- Views ---

function LandingView({ 
  onStart, 
  guest, 
  settings, 
  isAdmin, 
  isEditMode, 
  onUpdateLayout 
}: { 
  onStart: (name: string, letter: string) => void, 
  guest: Guest | null,
  settings: Settings,
  isAdmin: boolean,
  isEditMode: boolean,
  onUpdateLayout: (id: string, layout: LayoutConfig) => void
}) {
  const [name, setName] = useState(guest?.name || '');
  const [letter, setLetter] = useState(guest?.letter || '');

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="text-center space-y-12 py-12 relative"
    >
      <DraggableElement
        id="landing-heading"
        layout={settings.layout?.['landing-heading']}
        isAdmin={isAdmin}
        isEditMode={isEditMode}
        onLayoutChange={(id, layout) => onUpdateLayout(id, layout)}
      >
        <div className="space-y-4">
          <h2 className="text-5xl md:text-7xl font-serif italic text-warm-olive">Capture the Love</h2>
          <p className="text-lg text-gray-600 max-w-md mx-auto">Welcome to our wedding! Help us remember every moment by taking photos and leaving a message.</p>
        </div>
      </DraggableElement>

      <DraggableElement
        id="landing-form"
        layout={settings.layout?.['landing-form']}
        isAdmin={isAdmin}
        isEditMode={isEditMode}
        onLayoutChange={(id, layout) => onUpdateLayout(id, layout)}
      >
        <div className="max-w-md mx-auto bg-warm-paper p-8 rounded-[32px] shadow-sm border border-warm-olive/5 space-y-6">
          <div className="space-y-2 text-left">
            <label className="text-xs uppercase tracking-widest font-semibold text-warm-olive/60">Your Name</label>
            <input 
              type="text" 
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="How should we call you?"
              className="w-full p-4 rounded-2xl bg-warm-cream border-none focus:ring-2 focus:ring-warm-olive/20 transition-all font-sans"
            />
          </div>
          <div className="space-y-2 text-left">
            <label className="text-xs uppercase tracking-widest font-semibold text-warm-olive/60">A Note for the Couple</label>
            <textarea 
              value={letter}
              onChange={(e) => setLetter(e.target.value)}
              placeholder="Write a small wedding letter..."
              rows={4}
              className="w-full p-4 rounded-2xl bg-warm-cream border-none focus:ring-2 focus:ring-warm-olive/20 transition-all font-sans resize-none"
            />
          </div>
          <button 
            onClick={() => name && onStart(name, letter)}
            disabled={!name}
            className="w-full bg-warm-olive text-white p-4 rounded-2xl font-sans font-semibold uppercase tracking-widest hover:bg-warm-olive/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
          >
            Start Capturing <ChevronRight size={18} />
          </button>
        </div>
      </DraggableElement>

      <DraggableElement
        id="landing-icons"
        layout={settings.layout?.['landing-icons']}
        isAdmin={isAdmin}
        isEditMode={isEditMode}
        onLayoutChange={(id, layout) => onUpdateLayout(id, layout)}
      >
        <div className="flex justify-center gap-8 opacity-40">
          <div className="flex flex-col items-center gap-2">
            <Camera size={24} />
            <span className="text-[10px] uppercase tracking-widest">Photos</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <Mic size={24} />
            <span className="text-[10px] uppercase tracking-widest">Voice</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <Heart size={24} />
            <span className="text-[10px] uppercase tracking-widest">Love</span>
          </div>
        </div>
      </DraggableElement>
    </motion.div>
  );
}

function CameraView({ 
  guest, 
  limit, 
  count, 
  challenge, 
  onNewChallenge,
  isAdmin,
  isEditMode,
  layout,
  onUpdateLayout,
  currentAppId
}: { 
  guest: Guest | null, 
  limit: number, 
  count: number,
  challenge: string,
  onNewChallenge: () => void,
  isAdmin: boolean,
  isEditMode: boolean,
  layout?: LayoutConfig,
  onUpdateLayout: (id: string, layout: LayoutConfig) => void,
  currentAppId: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [success, setSuccess] = useState(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    async function setupCamera() {
      try {
        setCameraError(null);
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        setStream(s);
        if (videoRef.current) videoRef.current.srcObject = s;
      } catch (err) {
        console.warn("Camera access error or permission denied:", err);
        setCameraError(err instanceof Error ? err.message : String(err));
      }
    }
    setupCamera();
    return () => stream?.getTracks().forEach(t => t.stop());
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !guest || count >= limit) return;

    setCapturing(true);
    try {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const dataUrl = event.target?.result as string;
        if (!dataUrl) return;

        const photoId = Math.random().toString(36).substr(2, 9);
        const storageRef = ref(storage, `apps/${currentAppId}/photos/${photoId}.jpg`);
        await uploadString(storageRef, dataUrl, 'data_url');
        const downloadUrl = await getDownloadURL(storageRef);

        const photosPath = `apps/${currentAppId}/photos`;
        await addDoc(collection(db, photosPath), {
          guestId: guest.id,
          guestName: guest.name,
          url: downloadUrl,
          challenge: challenge,
          createdAt: new Date().toISOString()
        });

        setSuccess(true);
        setTimeout(() => setSuccess(false), 2000);
        onNewChallenge();
        setCapturing(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `apps/${currentAppId}/photos`);
      setCapturing(false);
    }
  };

  const takePhoto = async () => {
    if (!videoRef.current || !canvasRef.current || !guest || count >= limit) return;
    
    setCapturing(true);
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(video, 0, 0);
    
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    
    try {
      const photoId = Math.random().toString(36).substr(2, 9);
      const storageRef = ref(storage, `apps/${currentAppId}/photos/${photoId}.jpg`);
      await uploadString(storageRef, dataUrl, 'data_url');
      const downloadUrl = await getDownloadURL(storageRef);

      const photosPath = `apps/${currentAppId}/photos`;
      await addDoc(collection(db, photosPath), {
        guestId: guest.id,
        guestName: guest.name,
        url: downloadUrl,
        challenge: challenge,
        createdAt: new Date().toISOString()
      });

      setSuccess(true);
      setTimeout(() => setSuccess(false), 2000);
      onNewChallenge();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `apps/${currentAppId}/photos`);
    } finally {
      setCapturing(false);
    }
  };

  if (!guest) return <div className="text-center py-20 font-serif italic">Please enter your name first.</div>;

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-8 relative"
    >
      <DraggableElement
        id="camera-header"
        layout={layout}
        isAdmin={isAdmin}
        isEditMode={isEditMode}
        onLayoutChange={(id, config) => onUpdateLayout(id, config)}
      >
        <div className="space-y-8">
          <div className="flex justify-between items-end">
            <div className="space-y-1">
              <h2 className="text-3xl font-serif italic text-warm-olive">Lens</h2>
              <p className="text-xs uppercase tracking-widest font-semibold text-gray-400">
                {count} / {limit} Photos Taken
              </p>
            </div>
            <div className="bg-warm-olive/10 px-4 py-2 rounded-full flex items-center gap-2 text-warm-olive">
              <Sparkles size={16} />
              <span className="text-xs font-sans font-bold uppercase tracking-widest">Challenge</span>
            </div>
          </div>

          {/* Challenge Card */}
          <div className="bg-warm-paper p-6 rounded-3xl border border-warm-olive/10 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-warm-olive" />
            <p className="text-lg font-serif italic leading-relaxed">"{challenge}"</p>
          </div>

          {/* Camera Preview */}
          <div className="relative aspect-[3/4] bg-black rounded-[40px] overflow-hidden shadow-2xl border-8 border-warm-paper">
            {cameraError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white bg-neutral-900/90 space-y-4">
                <Camera size={40} className="text-warm-olive" />
                <p className="text-sm font-sans font-medium">Camera access is disabled or unavailable.</p>
                <p className="text-xs text-gray-400">You can still snap or upload a photo directly from your gallery!</p>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={capturing || count >= limit}
                  className="px-6 py-3 bg-warm-olive text-white rounded-2xl text-xs uppercase font-bold tracking-wider hover:bg-warm-olive/90 transition-all flex items-center gap-2"
                >
                  <ImageIcon size={18} /> Upload Photo
                </button>
              </div>
            ) : (
              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                className="w-full h-full object-cover"
              />
            )}
            <canvas ref={canvasRef} className="hidden" />
            <input 
              ref={fileInputRef} 
              type="file" 
              accept="image/*" 
              className="hidden" 
              onChange={handleFileUpload}
            />
            
            <div className="absolute inset-0 pointer-events-none border-[20px] border-black/10" />
            
            <AnimatePresence>
              {success && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 flex items-center justify-center bg-warm-olive/40 backdrop-blur-sm z-10"
                >
                  <div className="bg-white p-6 rounded-full shadow-xl">
                    <Check className="text-warm-olive" size={48} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="absolute bottom-8 left-0 right-0 flex justify-center items-center gap-6 z-10">
              {!cameraError && (
                <button 
                  onClick={takePhoto}
                  disabled={capturing || count >= limit}
                  className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center group disabled:opacity-50"
                  title="Take Photo"
                >
                  <div className="w-16 h-16 rounded-full bg-white group-active:scale-90 transition-transform flex items-center justify-center">
                    {capturing ? <Loader2 className="animate-spin text-warm-olive" /> : <div className="w-14 h-14 rounded-full border border-warm-olive/20" />}
                  </div>
                </button>
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={capturing || count >= limit}
                className="p-3 rounded-full bg-white/20 backdrop-blur-md text-white border border-white/30 hover:bg-white/30 transition-all disabled:opacity-50"
                title="Upload Photo from Device"
              >
                <ImageIcon size={20} />
              </button>
            </div>
          </div>
        </div>
      </DraggableElement>

      {count >= limit && (
        <p className="text-center text-sm font-serif italic text-warm-olive">You've used all your film! Thank you for sharing these moments.</p>
      )}
    </motion.div>
  );
}

function GuestbookView({ 
  guest, 
  entries, 
  isAdmin, 
  isEditMode, 
  layout, 
  onUpdateLayout,
  currentAppId
}: { 
  guest: Guest | null, 
  entries: GuestbookEntry[],
  isAdmin: boolean,
  isEditMode: boolean,
  layout?: LayoutConfig,
  onUpdateLayout: (id: string, layout: LayoutConfig) => void,
  currentAppId: string
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [audioChunks, setAudioChunks] = useState<Blob[]>([]);
  const [loading, setLoading] = useState(false);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      setMediaRecorder(recorder);
      
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) setAudioChunks(prev => [...prev, e.data]);
      };

      recorder.onstop = async () => {
        // Handle upload and transcription in stop
      };

      recorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error(err);
    }
  };

  const stopRecording = async () => {
    if (!mediaRecorder || !guest) return;
    
    setLoading(true);
    mediaRecorder.stop();
    setIsRecording(false);
    
    // Wait for chunks to be ready
    setTimeout(async () => {
      const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        const base64Audio = (reader.result as string).split(',')[1];
        
        try {
          // Transcribe with Gemini via server API
          let transcription = "Audio message recorded.";
          try {
            const res = await fetch('/api/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64: base64Audio, mimeType: 'audio/webm' })
            });
            const data = await res.json();
            if (data.transcription) transcription = data.transcription;
          } catch (trErr) {
            console.error("Transcription error:", trErr);
          }

          // Upload audio to storage
          const audioId = Math.random().toString(36).substr(2, 9);
          const audioRef = ref(storage, `apps/${currentAppId}/audio/${audioId}.webm`);
          await uploadString(audioRef, reader.result as string, 'data_url');
          const audioUrl = await getDownloadURL(audioRef);

          const guestbookPath = `apps/${currentAppId}/guestbook`;
          await addDoc(collection(db, guestbookPath), {
            guestId: guest.id,
            guestName: guest.name,
            audioUrl,
            transcription,
            createdAt: new Date().toISOString()
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `apps/${currentAppId}/guestbook`);
        } finally {
          setLoading(false);
          setAudioChunks([]);
        }
      };
    }, 100);
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-12 relative"
    >
      <DraggableElement
        id="guestbook-header"
        layout={layout}
        isAdmin={isAdmin}
        isEditMode={isEditMode}
        onLayoutChange={(id, config) => onUpdateLayout(id, config)}
      >
        <div className="space-y-12">
          <div className="text-center space-y-4">
            <h2 className="text-4xl font-serif italic text-warm-olive">Voice Guestbook</h2>
            <p className="text-sm text-gray-500 max-w-xs mx-auto">Leave a heartfelt message for the couple. We'll transcribe it for their digital album.</p>
          </div>

          <div className="flex justify-center">
            <button 
              onMouseDown={startRecording}
              onMouseUp={stopRecording}
              onTouchStart={startRecording}
              onTouchEnd={stopRecording}
              disabled={!guest || loading}
              className={cn(
                "w-32 h-32 rounded-full flex flex-col items-center justify-center gap-2 transition-all shadow-lg border-4",
                isRecording ? "bg-red-50 border-red-200 scale-110" : "bg-warm-paper border-warm-olive/10 hover:border-warm-olive/30",
                loading && "opacity-50"
              )}
            >
              {loading ? (
                <Loader2 className="animate-spin text-warm-olive" size={32} />
              ) : (
                <>
                  <Mic className={cn(isRecording ? "text-red-500 animate-pulse" : "text-warm-olive")} size={32} />
                  <span className="text-[10px] uppercase tracking-widest font-bold">
                    {isRecording ? "Recording..." : "Hold to Talk"}
                  </span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-6">
            <h3 className="text-xs uppercase tracking-widest font-bold text-warm-olive/40 border-b border-warm-olive/10 pb-2">Recent Messages</h3>
            <div className="grid gap-4">
              {entries.map(entry => (
                <motion.div 
                  key={entry.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="bg-warm-paper p-6 rounded-3xl border border-warm-olive/5 shadow-sm space-y-3"
                >
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-serif italic font-bold text-warm-olive">{entry.guestName}</span>
                    <span className="text-[10px] text-gray-400">{new Date(entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <p className="text-sm text-gray-600 leading-relaxed italic">"{entry.transcription}"</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </DraggableElement>
    </motion.div>
  );
}

function StoryGallery({ 
  stories, 
  style, 
  settings,
  isAdmin,
  isEditMode,
  onUpdateLayout
}: { 
  stories: Story[], 
  style: 'list' | 'slideshow', 
  settings: Settings,
  isAdmin: boolean,
  isEditMode: boolean,
  onUpdateLayout: (id: string, layout: LayoutConfig) => void
}) {
  const [currentIdx, setCurrentIdx] = useState(0);

  useEffect(() => {
    if (style === 'slideshow' && stories.length > 0) {
      const timer = setInterval(() => {
        setCurrentIdx(prev => (prev + 1) % stories.length);
      }, 5000);
      return () => clearInterval(timer);
    }
  }, [style, stories.length]);

  const headingClass = cn(
    "text-6xl font-serif italic text-warm-olive",
    settings.theme?.headingUnderline === 'fancy' && "underline-fancy",
    settings.theme?.headingUnderline === 'double' && "underline-double",
    settings.theme?.headingUnderline === 'wave' && "underline-wave"
  );

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-16 py-8 relative"
    >
      <DraggableElement
        id="gallery-header"
        layout={settings.layout?.['gallery-header']}
        isAdmin={isAdmin}
        isEditMode={isEditMode}
        onLayoutChange={(id, config) => onUpdateLayout(id, config)}
      >
        <div className="text-center space-y-4">
          <h2 className={headingClass}>Our Journey</h2>
          {settings.theme?.headingUnderline === 'none' && <div className="w-12 h-px bg-warm-olive mx-auto opacity-30" />}
        </div>
      </DraggableElement>

      {style === 'slideshow' && stories.length > 0 ? (
        <div className="relative aspect-[4/5] md:aspect-video rounded-[40px] overflow-hidden shadow-2xl bg-black">
          <AnimatePresence mode="wait">
            <motion.div
              key={stories[currentIdx].id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1 }}
              className="absolute inset-0"
            >
              <img 
                src={stories[currentIdx].imageUrl} 
                className="w-full h-full object-cover opacity-60"
                style={{
                  transform: `rotate(${stories[currentIdx].rotation || 0}deg) scale(${stories[currentIdx].scale || 1})`
                }}
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 flex items-center justify-center p-12 text-center">
                <motion.p 
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.5 }}
                  className="text-white text-2xl md:text-4xl font-serif italic leading-relaxed drop-shadow-lg"
                >
                  {stories[currentIdx].text}
                </motion.p>
              </div>
            </motion.div>
          </AnimatePresence>
          
          <div className="absolute bottom-8 left-0 right-0 flex justify-center gap-2">
            {stories.map((_, i) => (
              <div key={i} className={cn("w-2 h-2 rounded-full transition-all", i === currentIdx ? "bg-white w-6" : "bg-white/30")} />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-24">
          {stories.map((story, idx) => (
            <motion.div 
              key={story.id}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className={cn(
                "flex flex-col gap-8 items-center",
                idx % 2 === 0 ? "md:flex-row" : "md:flex-row-reverse"
              )}
            >
              <div className="w-full md:w-1/2 aspect-[4/5] rounded-[40px] overflow-hidden shadow-xl border-8 border-warm-paper">
                <img 
                  src={story.imageUrl} 
                  alt="Story" 
                  className="w-full h-full object-cover"
                  style={{
                    transform: `rotate(${story.rotation || 0}deg) scale(${story.scale || 1})`
                  }}
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="w-full md:w-1/2 space-y-6 text-center md:text-left px-4">
                <span className="text-[10px] uppercase tracking-[0.3em] font-bold text-warm-olive/40">Chapter {idx + 1}</span>
                <p className="text-xl md:text-2xl font-serif italic leading-relaxed text-warm-ink/80">
                  {story.text}
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {stories.length === 0 && (
        <div className="text-center py-20 font-serif italic text-gray-400">The story is just beginning...</div>
      )}
    </motion.div>
  );
}

function AdminDashboard({ 
  settings, 
  stories, 
  photos, 
  apps,
  currentAppId,
  isVisualEditMode,
  onSetVisualEditMode,
  onSwitchApp,
  onCreateApp,
  onDeleteApp,
  onUpdateSettings, 
  onUpdateStory,
  onDeleteStory,
  onDeletePhoto,
  onAddStory
}: { 
  settings: Settings, 
  stories: Story[], 
  photos: Photo[],
  apps: AppVersion[],
  currentAppId: string,
  isVisualEditMode: boolean,
  onSetVisualEditMode: (v: boolean) => void,
  onSwitchApp: (id: string) => void,
  onCreateApp: (name: string) => void,
  onDeleteApp: (id: string) => void,
  onUpdateSettings: (s: Settings) => void,
  onUpdateStory: (id: string, data: any) => void,
  onDeleteStory: (id: string) => void,
  onDeletePhoto: (id: string) => void,
  onAddStory: (story: any) => void
}) {
  const [newStoryText, setNewStoryText] = useState('');
  const [newStoryImage, setNewStoryImage] = useState('');
  const [uploading, setUploading] = useState(false);
  const [newAppName, setNewAppName] = useState('');
  const [showAppManager, setShowAppManager] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = stories.findIndex(s => s.id === active.id);
      const newIndex = stories.findIndex(s => s.id === over.id);
      const newStories = arrayMove(stories, oldIndex, newIndex);
      // Update order in Firestore
      newStories.forEach((s, i) => {
        onUpdateStory(s.id, { order: i });
      });
    }
  };

  const handleAddStory = async () => {
    if (!newStoryText || !newStoryImage) return;
    setUploading(true);
    try {
      await onAddStory({
        text: newStoryText,
        imageUrl: newStoryImage,
        order: stories.length,
        rotation: 0,
        scale: 1
      });
      setNewStoryText('');
      setNewStoryImage('');
    } catch (err) {
      console.error(err);
    } finally {
      setUploading(false);
    }
  };

  const updateTheme = (key: keyof ThemeSettings, value: any) => {
    const newTheme = { ...(settings.theme || {
      primaryColor: '#5A5A40',
      backgroundColor: '#f5f5f0',
      textColor: '#1a1a1a',
      fontStyle: 'classic',
      headingUnderline: 'fancy',
      backgroundBlur: 0,
      backgroundOpacity: 1
    }), [key]: value };
    onUpdateSettings({ ...settings, theme: newTheme as ThemeSettings });
  };

  const weddingPresets = [
    { name: 'Classic White', url: 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&q=80&w=1000' },
    { name: 'Rustic Floral', url: 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&q=80&w=1000' },
    { name: 'Elegant Gold', url: 'https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?auto=format&fit=crop&q=80&w=1000' },
    { name: 'Boho Garden', url: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&q=80&w=1000' },
    { name: 'Minimalist', url: 'https://images.unsplash.com/photo-1522673607200-1648832cee98?auto=format&fit=crop&q=80&w=1000' }
  ];

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-12 pb-20"
    >
      <div className="flex justify-between items-center">
        <div className="space-y-1">
          <h2 className="text-4xl font-serif italic text-warm-olive">Dashboard</h2>
          <p className="text-[10px] uppercase tracking-widest font-bold text-gray-400">App ID: {currentAppId}</p>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => onSetVisualEditMode(!isVisualEditMode)}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all",
              isVisualEditMode ? "bg-warm-olive text-white" : "bg-warm-olive/10 text-warm-olive"
            )}
          >
            <Edit3 size={14} /> {isVisualEditMode ? "Exit Edit Mode" : "Visual Edit Mode"}
          </button>
          <button 
            onClick={() => setShowAppManager(!showAppManager)}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-warm-olive/10 text-warm-olive text-xs font-bold uppercase tracking-widest"
          >
            <Layers size={14} /> Versions
          </button>
        </div>
      </div>

      {/* App Manager */}
      <AnimatePresence>
        {showAppManager && (
          <motion.section 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-warm-paper p-8 rounded-[32px] border border-warm-olive/10 shadow-sm space-y-6">
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-serif font-bold">App Versions</h3>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    placeholder="New Wedding Name"
                    value={newAppName}
                    onChange={(e) => setNewAppName(e.target.value)}
                    className="p-2 rounded-lg bg-warm-cream text-xs font-sans border-none"
                  />
                  <button 
                    onClick={() => {
                      if (newAppName) {
                        onCreateApp(newAppName);
                        setNewAppName('');
                      }
                    }}
                    className="p-2 bg-warm-olive text-white rounded-lg text-xs font-bold"
                  >
                    Create
                  </button>
                </div>
              </div>
              <div className="grid gap-2">
                {apps.map(app => (
                  <div key={app.id} className="flex justify-between items-center p-4 rounded-2xl bg-warm-cream/50">
                    <div>
                      <p className="font-bold text-sm">{app.name}</p>
                      <p className="text-[10px] text-gray-400">ID: {app.id}</p>
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => onSwitchApp(app.id)}
                        disabled={currentAppId === app.id}
                        className={cn(
                          "px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all",
                          currentAppId === app.id ? "bg-warm-olive text-white" : "bg-white text-warm-olive border border-warm-olive/10"
                        )}
                      >
                        {currentAppId === app.id ? "Active" : "Switch"}
                      </button>
                      {app.id !== 'default' && (
                        <button 
                          onClick={() => onDeleteApp(app.id)}
                          className="p-1 text-red-400 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Customization */}
      <section className="bg-warm-paper p-8 rounded-[32px] border border-warm-olive/10 shadow-sm space-y-8">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-serif font-bold flex items-center gap-2">
            <Palette size={20} className="text-warm-olive" /> Visual Identity
          </h3>
          {!settings.photoLimit && (
            <button 
              onClick={() => onUpdateSettings({ 
                photoLimit: 10, 
                theme: { 
                  primaryColor: '#5A5A40', 
                  backgroundColor: '#f5f5f0', 
                  textColor: '#1a1a1a', 
                  fontStyle: 'classic', 
                  headingUnderline: 'fancy',
                  backgroundImageUrl: 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&q=80&w=1000',
                  backgroundBlur: 4,
                  backgroundOpacity: 0.8,
                  darkPrimaryColor: '#A3A375',
                  darkBackgroundColor: '#1a1a1a',
                  darkTextColor: '#f5f5f0',
                  autoDarkMode: true
                }, 
                galleryStyle: 'list' 
              })}
              className="text-[10px] uppercase tracking-widest font-bold text-warm-olive bg-warm-olive/5 px-3 py-1 rounded-full"
            >
              Initialize
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-2 gap-8">
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h4 className="text-xs uppercase tracking-widest font-bold text-warm-olive/40 flex items-center gap-2">
                <Sun size={14} /> Day Theme
              </h4>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Primary</label>
                <input type="color" value={settings.theme?.primaryColor} onChange={e => updateTheme('primaryColor', e.target.value)} className="w-full h-10 rounded-lg cursor-pointer" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Background</label>
                <input type="color" value={settings.theme?.backgroundColor} onChange={e => updateTheme('backgroundColor', e.target.value)} className="w-full h-10 rounded-lg cursor-pointer" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Text</label>
                <input type="color" value={settings.theme?.textColor} onChange={e => updateTheme('textColor', e.target.value)} className="w-full h-10 rounded-lg cursor-pointer" />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h4 className="text-xs uppercase tracking-widest font-bold text-warm-olive/40 flex items-center gap-2">
                <Moon size={14} /> Night Theme
              </h4>
              <button 
                onClick={() => updateTheme('autoDarkMode', !(settings.theme?.autoDarkMode ?? true))}
                className={cn(
                  "text-[10px] uppercase tracking-widest font-bold px-3 py-1 rounded-full transition-all",
                  (settings.theme?.autoDarkMode ?? true) ? "bg-warm-olive text-white" : "bg-gray-100 text-gray-400"
                )}
              >
                {(settings.theme?.autoDarkMode ?? true) ? "Auto On" : "Auto Off"}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Primary</label>
                <input type="color" value={settings.theme?.darkPrimaryColor || '#A3A375'} onChange={e => updateTheme('darkPrimaryColor', e.target.value)} className="w-full h-10 rounded-lg cursor-pointer" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Background</label>
                <input type="color" value={settings.theme?.darkBackgroundColor || '#1a1a1a'} onChange={e => updateTheme('darkBackgroundColor', e.target.value)} className="w-full h-10 rounded-lg cursor-pointer" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Text</label>
                <input type="color" value={settings.theme?.darkTextColor || '#f5f5f0'} onChange={e => updateTheme('darkTextColor', e.target.value)} className="w-full h-10 rounded-lg cursor-pointer" />
              </div>
            </div>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-8 pt-4 border-t border-warm-olive/5">
          <div className="space-y-4">
            <h4 className="text-xs uppercase tracking-widest font-bold text-warm-olive/40">Typography</h4>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Heading Font</label>
                <select 
                  value={settings.theme?.fontStyle} 
                  onChange={e => updateTheme('fontStyle', e.target.value as any)}
                  className="w-full p-2 rounded-lg bg-warm-cream text-xs font-sans"
                >
                  <option value="classic">Classic Serif</option>
                  <option value="modern">Modern Serif</option>
                  <option value="script">Elegant Script</option>
                  <option value="minimal">Clean Sans</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-tighter">Underline Style</label>
                <select 
                  value={settings.theme?.headingUnderline} 
                  onChange={e => updateTheme('headingUnderline', e.target.value as any)}
                  className="w-full p-2 rounded-lg bg-warm-cream text-xs font-sans"
                >
                  <option value="none">None</option>
                  <option value="fancy">Fancy Line</option>
                  <option value="double">Double Line</option>
                  <option value="wave">Wavy Line</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-4 border-t border-warm-olive/5">
          <h4 className="text-xs uppercase tracking-widest font-bold text-warm-olive/40 flex items-center gap-2">
            <ImageIcon size={14} /> Background Image
          </h4>
          <div className="grid md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <input 
                type="text" 
                placeholder="Custom Background URL"
                value={settings.theme?.backgroundImageUrl || ''}
                onChange={e => updateTheme('backgroundImageUrl', e.target.value)}
                className="w-full p-3 rounded-xl bg-warm-cream text-xs font-sans border-none focus:ring-1 focus:ring-warm-olive/20"
              />
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] uppercase tracking-widest font-bold flex items-center gap-1">
                    Blur ({settings.theme?.backgroundBlur || 0}px)
                  </label>
                  <input 
                    type="range" 
                    min="0" 
                    max="20" 
                    value={settings.theme?.backgroundBlur || 0}
                    onChange={e => updateTheme('backgroundBlur', parseInt(e.target.value))}
                    className="w-full accent-warm-olive"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] uppercase tracking-widest font-bold flex items-center gap-1">
                    Opacity ({Math.round((settings.theme?.backgroundOpacity ?? 1) * 100)}%)
                  </label>
                  <input 
                    type="range" 
                    min="0" 
                    max="1" 
                    step="0.1"
                    value={settings.theme?.backgroundOpacity ?? 1}
                    onChange={e => updateTheme('backgroundOpacity', parseFloat(e.target.value))}
                    className="w-full accent-warm-olive"
                  />
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] uppercase tracking-widest font-bold">Wedding Presets</label>
              <div className="flex flex-wrap gap-2">
                {weddingPresets.map(preset => (
                  <button
                    key={preset.name}
                    onClick={() => updateTheme('backgroundImageUrl', preset.url)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all",
                      settings.theme?.backgroundImageUrl === preset.url 
                        ? "bg-warm-olive text-white border-warm-olive" 
                        : "bg-white text-gray-500 border-gray-100 hover:border-warm-olive/30"
                    )}
                  >
                    {preset.name}
                  </button>
                ))}
                <button
                  onClick={() => updateTheme('backgroundImageUrl', '')}
                  className="px-3 py-1.5 rounded-lg text-[10px] font-bold border bg-white text-red-400 border-red-50 hover:bg-red-50"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-warm-olive/5 flex justify-between items-center">
          <div className="space-y-1">
            <h4 className="text-sm font-bold">Gallery Display Style</h4>
            <p className="text-[10px] text-gray-400">Choose how your story is presented to guests.</p>
          </div>
          <div className="flex bg-warm-cream p-1 rounded-xl">
            <button 
              onClick={() => onUpdateSettings({ ...settings, galleryStyle: 'list' })}
              className={cn("px-4 py-2 rounded-lg text-xs font-bold transition-all", settings.galleryStyle === 'list' ? "bg-white shadow-sm text-warm-olive" : "text-gray-400")}
            >
              List
            </button>
            <button 
              onClick={() => onUpdateSettings({ ...settings, galleryStyle: 'slideshow' })}
              className={cn("px-4 py-2 rounded-lg text-xs font-bold transition-all", settings.galleryStyle === 'slideshow' ? "bg-white shadow-sm text-warm-olive" : "text-gray-400")}
            >
              Slideshow
            </button>
          </div>
        </div>
      </section>

      {/* Settings */}
      <section className="bg-warm-paper p-8 rounded-[32px] border border-warm-olive/10 shadow-sm space-y-6">
        <h3 className="text-lg font-serif font-bold flex items-center gap-2">
          <SettingsIcon size={20} className="text-warm-olive" /> Guest Limits
        </h3>
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <label className="text-sm font-sans font-medium">Photo Limit per Guest</label>
              <p className="text-[10px] text-gray-400">Guests can take up to this many photos.</p>
            </div>
            <div className="flex items-center gap-4">
              <input 
                type="number" 
                min="1" 
                value={settings.photoLimit}
                onChange={(e) => onUpdateSettings({ ...settings, photoLimit: parseInt(e.target.value) || 1 })}
                className="w-24 p-3 rounded-2xl bg-warm-cream text-center font-bold font-sans focus:ring-2 focus:ring-warm-olive/20 transition-all"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Story Management */}
      <section className="space-y-6">
        <h3 className="text-lg font-serif font-bold flex items-center gap-2">
          <Plus size={20} className="text-warm-olive" /> Manage Our Story
        </h3>
        
        <div className="bg-warm-paper p-8 rounded-[32px] border border-warm-olive/10 shadow-sm space-y-4">
          <input 
            type="text" 
            placeholder="Image URL (e.g. from Unsplash or Picsum)"
            value={newStoryImage}
            onChange={(e) => setNewStoryImage(e.target.value)}
            className="w-full p-4 rounded-2xl bg-warm-cream border-none focus:ring-2 focus:ring-warm-olive/20 transition-all font-sans"
          />
          <textarea 
            placeholder="Tell the story of this moment..."
            value={newStoryText}
            onChange={(e) => setNewStoryText(e.target.value)}
            rows={3}
            className="w-full p-4 rounded-2xl bg-warm-cream border-none focus:ring-2 focus:ring-warm-olive/20 transition-all font-sans resize-none"
          />
          <button 
            onClick={handleAddStory}
            disabled={uploading || !newStoryImage || !newStoryText}
            className="w-full bg-warm-olive text-white p-4 rounded-2xl font-sans font-semibold uppercase tracking-widest hover:bg-warm-olive/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
          >
            {uploading ? <Loader2 className="animate-spin" /> : "Add to Gallery"}
          </button>
        </div>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={stories.map(s => s.id)} strategy={verticalListSortingStrategy}>
            <div className="grid gap-4">
              {stories.map(story => (
                <SortableStoryItem 
                  key={story.id} 
                  story={story} 
                  onDelete={() => onDeleteStory(story.id)} 
                  onUpdate={(data) => onUpdateStory(story.id, data)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </section>

      {/* Photo Stream */}
      <section className="space-y-6">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-serif font-bold flex items-center gap-2">
            <ImageIcon size={20} className="text-warm-olive" /> Guest Photo Stream
          </h3>
          <span className="text-[10px] uppercase tracking-widest font-bold text-gray-400">Showing last 50 images</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {photos.slice(0, 50).map(photo => (
            <div key={photo.id} className="group relative aspect-square rounded-2xl overflow-hidden shadow-sm">
              <img src={photo.url} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity p-4 flex flex-col justify-between text-white">
                <div className="flex justify-between items-start">
                  <span className="text-[10px] font-bold uppercase tracking-widest">{photo.guestName}</span>
                  <button onClick={() => onDeletePhoto(photo.id)} className="text-red-400 hover:text-red-300">
                    <Trash2 size={16} />
                  </button>
                </div>
                <p className="text-[10px] italic line-clamp-2">"{photo.challenge}"</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </motion.div>
  );
}

function SortableStoryItem({ story, onDelete, onUpdate }: { story: Story, onDelete: () => void, onUpdate: (data: any) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: story.id });
  const [isEditing, setIsEditing] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} className="bg-warm-paper p-4 rounded-2xl border border-warm-olive/10 flex flex-col gap-4 shadow-sm">
      <div className="flex gap-4 items-center">
        <button {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-2 text-gray-400 hover:text-warm-olive">
          <Move size={18} />
        </button>
        <img src={story.imageUrl} className="w-16 h-16 rounded-xl object-cover" referrerPolicy="no-referrer" />
        <div className="flex-1">
          <p className="text-sm line-clamp-1 italic font-serif">"{story.text}"</p>
          <div className="flex gap-4 mt-1">
            <button onClick={() => setIsEditing(!isEditing)} className="text-[10px] uppercase tracking-widest font-bold text-warm-olive hover:underline">
              {isEditing ? "Close Controls" : "Edit Layout"}
            </button>
          </div>
        </div>
        <button onClick={onDelete} className="p-2 text-red-400 hover:bg-red-50 rounded-lg transition-colors">
          <Trash2 size={18} />
        </button>
      </div>

      <AnimatePresence>
        {isEditing && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-warm-olive/5 pt-4 space-y-4"
          >
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-widest font-bold flex items-center gap-1">
                  <RotateCw size={12} /> Rotation ({story.rotation || 0}°)
                </label>
                <input 
                  type="range" 
                  min="-45" 
                  max="45" 
                  value={story.rotation || 0}
                  onChange={e => onUpdate({ rotation: parseInt(e.target.value) })}
                  className="w-full accent-warm-olive"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-widest font-bold flex items-center gap-1">
                  <Maximize size={12} /> Scale ({story.scale || 1}x)
                </label>
                <input 
                  type="range" 
                  min="0.5" 
                  max="1.5" 
                  step="0.1"
                  value={story.scale || 1}
                  onChange={e => onUpdate({ scale: parseFloat(e.target.value) })}
                  className="w-full accent-warm-olive"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { Check, ImagePlus, Loader2, RefreshCw, RotateCcw, Shuffle, Sparkles, SwitchCamera, Upload } from 'lucide-react';
import { db } from '../firebase';
import { DraggableElement } from '../components/DraggableElement';
import type { Guest, LayoutConfig, Settings, View } from '../types';
import { compressToDataUrl, fileToDataUrl, makeThumb } from '../lib/media';
import { reportError, toast } from '../lib/toast';
import { cn } from '../lib/utils';

interface Props {
  appId: string;
  settings: Settings;
  guest: Guest | null;
  count: number;
  editable: boolean;
  onCountChange: (delta: number) => void;
  onNavigate: (v: View) => void;
  onUpdateLayout: (id: string, layout: LayoutConfig | null) => void;
}

function randomIndex(length: number, not = -1) {
  if (length <= 1) return 0;
  let i = not;
  while (i === not) i = Math.floor(Math.random() * length);
  return i;
}

export function CameraView({ appId, settings, guest, count, editable, onCountChange, onNavigate, onUpdateLayout }: Props) {
  const c = settings.content;
  const limit = settings.photoLimit;
  const outOfFilm = count >= limit;

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [ready, setReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const [success, setSuccess] = useState(false);
  // A just-taken photo waiting for the guest to press Upload or Retake.
  const [pending, setPending] = useState<{ dataUrl: string; challenge: string } | null>(null);

  const challenges = useMemo(() => c.challenges.map((s) => s.trim()).filter(Boolean), [c.challenges]);
  const [challengeIdx, setChallengeIdx] = useState(() => randomIndex(challenges.length));
  const challenge = settings.showChallenges && challenges.length ? challenges[challengeIdx % challenges.length] : '';
  const nextChallenge = () => setChallengeIdx((i) => randomIndex(challenges.length, i % Math.max(1, challenges.length)));

  const cameraWanted = !!guest && !editable && !outOfFilm;

  // Start the camera; always stop it again when leaving the page or flipping.
  useEffect(() => {
    if (!cameraWanted) return;
    let cancelled = false;
    setReady(false);
    setCameraError(null);

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('This browser cannot open the camera. You can still upload a photo below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
      } catch (err) {
        if (cancelled) return;
        const name = (err as Error)?.name;
        setCameraError(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'Camera access was blocked. Allow the camera for this site in your browser settings, or upload a photo instead.'
            : 'Could not open the camera. You can upload a photo instead.',
        );
      }
    })();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [cameraWanted, facing, retry]);

  // The full-screen camera never scrolls (also stops the phone's bounce-scroll).
  const fullScreen = !!guest || editable;
  useEffect(() => {
    if (!fullScreen) return;
    const html = document.documentElement;
    const body = document.body;
    const prev = [html.style.overflow, body.style.overflow, body.style.overscrollBehavior];
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    return () => {
      [html.style.overflow, body.style.overflow, body.style.overscrollBehavior] = prev;
    };
  }, [fullScreen]);

  const save = (dataUrl: string, thumb: string, challenge: string) => {
    if (!guest) return;
    onCountChange(1);
    const photoRef = doc(collection(db, `apps/${appId}/photos`));
    const createdAt = new Date().toISOString();
    // The small preview and the full photo are saved together (both or neither).
    // Not awaited on purpose: with a weak signal the photo is queued on the
    // phone and uploads automatically when the connection comes back.
    const batch = writeBatch(db);
    batch.set(photoRef, { guestId: guest.id, guestName: guest.name, thumb, challenge, createdAt, fullSize: dataUrl.length });
    batch.set(doc(db, `apps/${appId}/photoFull/${photoRef.id}`), { data: dataUrl, createdAt });
    batch.commit().catch((err) => {
      onCountChange(-1);
      reportError(err, 'A photo could not be uploaded');
    });
    // The couple's dashboard copies it to their Google Drive (see lib/useDriveSync).
    if (!navigator.onLine) {
      toast("You're offline. Your photo is saved on this phone and will upload when you have signal.", 'info');
    }
    setSuccess(true);
    setTimeout(() => setSuccess(false), 1500);
    nextChallenge();
  };

  const takePhoto = () => {
    const video = videoRef.current;
    if (!video || !guest || outOfFilm || busy || !video.videoWidth) return;
    setBusy(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 150);
    try {
      setPending({ dataUrl: compressToDataUrl(video, video.videoWidth, video.videoHeight, { mirror: facing === 'user' }), challenge });
    } catch (err) {
      reportError(err, 'Could not take the photo');
    } finally {
      setBusy(false);
    }
  };

  const uploadFile = async (file: File | undefined) => {
    if (!file || outOfFilm) return;
    setBusy(true);
    try {
      setPending({ dataUrl: await fileToDataUrl(file), challenge });
    } catch (err) {
      reportError(err, 'Could not use that picture');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmUpload = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const thumb = await makeThumb(pending.dataUrl);
      save(pending.dataUrl, thumb, pending.challenge);
      setPending(null);
    } catch (err) {
      reportError(err, 'Could not upload the photo');
    } finally {
      setBusy(false);
    }
  };

  if (!guest && !editable) {
    return (
      <div className="text-center py-20 space-y-6">
        <p className="font-serif italic text-2xl">Please tell us your name first.</p>
        <button
          onClick={() => onNavigate('landing')}
          className="bg-warm-olive text-on-primary px-8 py-4 rounded-btn font-sans font-semibold uppercase tracking-widest"
        >
          Let's go
        </button>
      </div>
    );
  }

  const drag = (id: string, label: string) => ({
    id,
    label,
    editable,
    layout: settings.layout[id],
    onLayoutChange: onUpdateLayout,
  });

  // Controls sit just above the app's bottom menu on phones (no menu bar on computers).
  const aboveNav = 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-8';
  const roundBtn = 'w-12 h-12 rounded-full bg-black/40 text-white backdrop-blur-md flex items-center justify-center active:scale-95 transition-transform disabled:opacity-40';

  return (
    // Full-screen camera, like the phone's own camera app. Fixed to the screen, so the page never scrolls.
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-40 bg-black text-white overflow-hidden select-none touch-manipulation"
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        onLoadedMetadata={() => setReady(true)}
        className={cn('absolute inset-0 w-full h-full object-cover', facing === 'user' && '-scale-x-100')}
      />

      {cameraWanted && !ready && !cameraError && (
        <div className="absolute inset-0 flex items-center justify-center text-white/70">
          <Loader2 className="animate-spin" size={36} />
        </div>
      )}

      {(cameraError || outOfFilm) && (
        <div className="absolute inset-0 flex items-center justify-center p-8">
          <div className="max-w-sm text-center space-y-4 bg-black/50 backdrop-blur-md rounded-3xl p-6">
            <p className="font-serif italic text-xl leading-snug">{outOfFilm ? c.outOfFilmMessage : cameraError}</p>
            {cameraError && !outOfFilm && (
              <button
                onClick={() => setRetry((r) => r + 1)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/20 text-xs font-sans font-bold uppercase tracking-widest"
              >
                <RefreshCw size={14} /> Try again
              </button>
            )}
          </div>
        </div>
      )}

      {/* Soft shading so the top and bottom controls are readable on bright scenes. */}
      <div className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-black/55 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />

      {/* Top: photo counter and the challenge bubble. */}
      <div className="absolute inset-x-0 top-0 z-10 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-24 space-y-3 max-w-xl mx-auto">
        <DraggableElement {...drag('camera-header', 'Counter')}>
          <div className="flex justify-center">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/40 backdrop-blur-md text-[11px] font-sans font-bold uppercase tracking-widest">
              <span className="font-serif normal-case italic text-sm tracking-normal">{c.cameraTitle}</span>
              <span className="opacity-60">·</span>
              {Math.min(count, limit)} / {limit}
            </span>
          </div>
        </DraggableElement>

        {challenge && (
          <DraggableElement {...drag('camera-challenge', 'Challenge')}>
            <div className="flex items-start gap-3 bg-white/90 text-neutral-900 backdrop-blur-md rounded-3xl shadow-lg px-4 py-3">
              <div className="flex-1 min-w-0">
                <p className="text-[10px] uppercase tracking-[0.2em] font-sans font-bold text-warm-olive flex items-center gap-1.5">
                  <Sparkles size={11} /> {c.challengeLabel}
                </p>
                <p className="font-serif italic text-base leading-snug mt-0.5">"{challenge}"</p>
              </div>
              <button
                onClick={nextChallenge}
                aria-label={`New ${c.challengeLabel}`}
                title={`New ${c.challengeLabel}`}
                className="shrink-0 w-9 h-9 rounded-full bg-neutral-900/10 flex items-center justify-center active:scale-95"
              >
                <Shuffle size={16} />
              </button>
            </div>
          </DraggableElement>
        )}
      </div>

      {flash && <div className="absolute inset-0 bg-white z-30" />}

      <AnimatePresence>
        {success && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none"
          >
            <div className="bg-warm-paper p-6 rounded-full shadow-xl">
              <Check className="text-warm-olive" size={48} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom: gallery · shutter · flip, just above the menu bar. */}
      {!outOfFilm && !pending && (
        <div className={cn('absolute inset-x-0 z-10 px-10', aboveNav)}>
          <div className="max-w-sm mx-auto flex items-center justify-between">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0])} />
            <button onClick={() => fileRef.current?.click()} disabled={busy || editable} aria-label="Upload a photo from your gallery" className={roundBtn}>
              <ImagePlus size={22} />
            </button>
            <button
              onClick={takePhoto}
              disabled={busy || !ready || !!cameraError}
              aria-label="Take photo"
              className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center group disabled:opacity-50"
            >
              <div className="w-16 h-16 rounded-full bg-white group-active:scale-90 transition-transform flex items-center justify-center">
                {busy && <Loader2 className="animate-spin text-black" />}
              </div>
            </button>
            <button
              onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
              disabled={!!cameraError || editable}
              aria-label="Switch camera"
              className={roundBtn}
            >
              <SwitchCamera size={22} />
            </button>
          </div>
        </div>
      )}

      {/* The photo just taken, full screen, with Retake / Upload. */}
      {pending && (
        <div className="absolute inset-0 z-20 bg-black">
          <img src={pending.dataUrl} alt="Your photo" className="absolute inset-0 w-full h-full object-contain" />
          <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
          <div className={cn('absolute inset-x-0 px-5 space-y-3 text-center', aboveNav)}>
            <p className="font-serif italic text-lg drop-shadow">{c.confirmPhotoText}</p>
            <div className="max-w-sm mx-auto flex gap-3">
              <button
                onClick={() => setPending(null)}
                disabled={busy}
                className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-full bg-white/20 backdrop-blur-md text-xs font-sans font-bold uppercase tracking-widest"
              >
                <RotateCcw size={16} /> {c.retakePhotoLabel}
              </button>
              <button
                onClick={() => void confirmUpload()}
                disabled={busy}
                className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-full bg-warm-olive text-on-primary text-xs font-sans font-bold uppercase tracking-widest disabled:opacity-60"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {c.uploadPhotoLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

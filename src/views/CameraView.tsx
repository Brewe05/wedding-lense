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

  const save = (dataUrl: string, thumb: string, challenge: string) => {
    if (!guest) return;
    onCountChange(1);
    const photoRef = doc(collection(db, `apps/${appId}/photos`));
    const createdAt = new Date().toISOString();
    // The small preview and the full photo are saved together (both or neither).
    // Not awaited on purpose: with a weak signal the photo is queued on the
    // phone and uploads automatically when the connection comes back.
    const batch = writeBatch(db);
    batch.set(photoRef, { guestId: guest.id, guestName: guest.name, thumb, challenge, createdAt });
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

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-8 max-w-xl mx-auto">
      <DraggableElement {...drag('camera-header', 'Title')}>
        <div className="flex justify-between items-end">
          <div className="space-y-1">
            <h2 className="text-4xl font-serif italic text-warm-olive">{c.cameraTitle}</h2>
            <p className="text-xs uppercase tracking-widest font-sans font-semibold text-warm-muted">
              {Math.min(count, limit)} / {limit} photos taken
            </p>
          </div>
          {challenge && (
            <button
              onClick={nextChallenge}
              className="bg-warm-olive/10 px-4 py-2 rounded-full flex items-center gap-2 text-warm-olive"
              title="New challenge"
            >
              <Shuffle size={14} />
              <span className="text-xs font-sans font-bold uppercase tracking-widest">New {c.challengeLabel}</span>
            </button>
          )}
        </div>
      </DraggableElement>

      {challenge && (
        <DraggableElement {...drag('camera-challenge', 'Challenge')}>
          <div className="bg-warm-paper p-6 rounded-card border border-warm-olive/10 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-warm-olive" />
            <p className="text-[10px] uppercase tracking-[0.25em] font-sans font-bold text-warm-olive flex items-center gap-2 mb-2">
              <Sparkles size={12} /> {c.challengeLabel}
            </p>
            <p className="text-lg font-serif italic leading-relaxed">"{challenge}"</p>
          </div>
        </DraggableElement>
      )}

      <DraggableElement {...drag('camera-viewfinder', 'Camera')}>
        <div className="relative aspect-[3/4] bg-black rounded-card overflow-hidden shadow-2xl border-8 border-warm-paper">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => setReady(true)}
            className={cn('w-full h-full object-cover', facing === 'user' && '-scale-x-100')}
          />

          {!ready && !cameraError && !outOfFilm && (
            <div className="absolute inset-0 flex items-center justify-center text-white/70">
              <Loader2 className="animate-spin" size={32} />
            </div>
          )}

          {(cameraError || outOfFilm) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-center text-white">
              <p className="font-serif italic text-lg">{outOfFilm ? c.outOfFilmMessage : cameraError}</p>
              {cameraError && !outOfFilm && (
                <button
                  onClick={() => setRetry((r) => r + 1)}
                  className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/20 text-xs font-sans font-bold uppercase tracking-widest"
                >
                  <RefreshCw size={14} /> Try again
                </button>
              )}
            </div>
          )}

          <div className="absolute inset-0 pointer-events-none border-[20px] border-black/10" />
          {flash && <div className="absolute inset-0 bg-white z-20" />}

          <AnimatePresence>
            {success && (
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 flex items-center justify-center bg-warm-olive/40 backdrop-blur-sm z-10"
              >
                <div className="bg-warm-paper p-6 rounded-full shadow-xl">
                  <Check className="text-warm-olive" size={48} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {pending && (
            <div className="absolute inset-0 z-30 bg-black flex flex-col">
              <img src={pending.dataUrl} alt="Your photo" className="flex-1 min-h-0 w-full object-contain" />
              <div className="p-4 space-y-3 bg-black/80 text-white text-center">
                <p className="font-serif italic text-lg">{c.confirmPhotoText}</p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setPending(null)}
                    className="flex-1 flex items-center justify-center gap-2 py-3 rounded-full bg-white/15 text-xs font-sans font-bold uppercase tracking-widest"
                  >
                    <RotateCcw size={16} /> {c.retakePhotoLabel}
                  </button>
                  <button
                    onClick={() => void confirmUpload()}
                    disabled={busy}
                    className="flex-1 flex items-center justify-center gap-2 py-3 rounded-full bg-warm-olive text-on-primary text-xs font-sans font-bold uppercase tracking-widest disabled:opacity-60"
                  >
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {c.uploadPhotoLabel}
                  </button>
                </div>
              </div>
            </div>
          )}

          {!outOfFilm && !cameraError && !pending && (
            <div className="absolute bottom-8 left-0 right-0 flex justify-center items-center">
              <button
                onClick={takePhoto}
                disabled={busy || !ready}
                aria-label="Take photo"
                className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center group disabled:opacity-50"
              >
                <div className="w-16 h-16 rounded-full bg-white group-active:scale-90 transition-transform flex items-center justify-center">
                  {busy ? <Loader2 className="animate-spin text-black" /> : <div className="w-14 h-14 rounded-full border border-black/10" />}
                </div>
              </button>
              <button
                onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
                aria-label="Switch camera"
                className="absolute right-8 p-3 rounded-full bg-black/40 text-white backdrop-blur"
              >
                <SwitchCamera size={22} />
              </button>
            </div>
          )}
        </div>
      </DraggableElement>

      {!outOfFilm && (
        <div className="text-center">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0])} />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy || editable || !!pending}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-full border border-warm-olive/30 text-warm-olive text-xs font-sans font-bold uppercase tracking-widest hover:bg-warm-olive/5 disabled:opacity-50"
          >
            <ImagePlus size={16} /> Upload a photo instead
          </button>
        </div>
      )}
    </motion.div>
  );
}

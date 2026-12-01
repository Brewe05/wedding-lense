import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { Loader2, Lock, Mic, RotateCcw, Send, Square } from 'lucide-react';
import { ensureVisitorId } from '../lib/guestAuth';
import { db } from '../firebase';
import { DraggableElement } from '../components/DraggableElement';
import { VoiceNote } from '../components/VoiceNote';
import { MAX_DATA_URL_CHARS, MAX_VOICE_SECONDS } from '../defaults';
import type { Guest, GuestbookEntry, LayoutConfig, Settings, View } from '../types';
import { blobToDataUrl, pickAudioMimeType } from '../lib/media';
import { reportError, toast } from '../lib/toast';
import { cn, formatDateTime } from '../lib/utils';

interface Props {
  appId: string;
  settings: Settings;
  guest: Guest | null;
  entries: GuestbookEntry[];
  isAdmin: boolean;
  editable: boolean;
  onNavigate: (v: View) => void;
  onUpdateLayout: (id: string, layout: LayoutConfig | null) => void;
}

type Phase = 'idle' | 'starting' | 'recording' | 'review';

export function GuestbookView({ appId, settings, guest, entries, isAdmin, editable, onNavigate, onUpdateLayout }: Props) {
  const c = settings.content;
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const [audio, setAudio] = useState<{ blob: Blob; url: string } | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };

  // Release the microphone if the guest leaves mid-recording.
  useEffect(
    () => () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      stopTracks();
    },
    [],
  );

  useEffect(() => () => {
    if (audio) URL.revokeObjectURL(audio.url);
  }, [audio]);

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
  };

  const startRecording = async () => {
    if (phase !== 'idle') return;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast("This browser can't record audio. You can still write a message below.", 'info');
      return;
    }
    setPhase('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
      recorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stopTracks();
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || mimeType || 'audio/webm' });
        chunksRef.current = [];
        if (blob.size === 0) {
          toast('Nothing was recorded. Please try again.', 'info');
          setPhase('idle');
          return;
        }
        setAudio({ blob, url: URL.createObjectURL(blob) });
        setPhase('review');
      };
      rec.start(1000);
      setSeconds(0);
      setPhase('recording');
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_VOICE_SECONDS) stopRecording();
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      stopTracks();
      setPhase('idle');
      const name = (err as Error)?.name;
      toast(
        name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow the microphone for this site in your browser settings.'
          : 'Could not start recording.',
        'error',
      );
    }
  };

  const discard = () => {
    setAudio(null);
    setPhase('idle');
    setSeconds(0);
  };

  const send = async () => {
    if (!guest || sending || (!audio && !message.trim())) return;
    setSending(true);
    try {
      // Private id of this phone: only it (and the couple) can read the message back.
      const authorUid = await ensureVisitorId();
      const entryRef = doc(collection(db, `apps/${appId}/guestbook`));
      const createdAt = new Date().toISOString();
      const batch = writeBatch(db);
      let mimeType: string | undefined;
      let audioSize: number | undefined;
      if (audio) {
        const dataUrl = await blobToDataUrl(audio.blob);
        if (dataUrl.length > MAX_DATA_URL_CHARS) {
          toast('That voice note is too long. Please record a shorter one.', 'error');
          return;
        }
        mimeType = audio.blob.type;
        audioSize = dataUrl.length;
        batch.set(doc(db, `apps/${appId}/guestbookAudio/${entryRef.id}`), { data: dataUrl, authorUid, createdAt });
      }
      batch.set(entryRef, {
        guestId: guest.id,
        guestName: guest.name,
        message: message.trim(),
        hasAudio: !!audio,
        mimeType,
        audioSize,
        authorUid,
        createdAt,
      });
      // Not awaited: offline messages are queued and sent when the signal returns.
      batch.commit().catch((err) => reportError(err, 'Your message could not be sent'));
      toast(navigator.onLine ? 'Thank you! Your message was sent.' : 'Saved! It will be sent when you have signal.', 'success');
      setMessage('');
      discard();
    } catch (err) {
      reportError(err, 'Your message could not be sent');
    } finally {
      setSending(false);
    }
  };

  const drag = (id: string, label: string) => ({
    id,
    label,
    editable,
    layout: settings.layout[id],
    onLayoutChange: onUpdateLayout,
  });

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  // Guests only ever receive their own messages (enforced by the security rules);
  // admins receive everyone's.
  const showList = isAdmin || entries.length > 0;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-12 max-w-xl mx-auto">
      <DraggableElement {...drag('guestbook-header', 'Title')}>
        <div className="text-center space-y-4">
          <h2 className="text-4xl md:text-5xl font-serif italic text-warm-olive">{c.guestbookTitle}</h2>
          <p className="text-sm text-warm-muted max-w-sm mx-auto whitespace-pre-line">{c.guestbookSubtitle}</p>
        </div>
      </DraggableElement>

      <DraggableElement {...drag('guestbook-recorder', 'Recorder')}>
        {!guest && !editable ? (
          <div className="text-center space-y-4 bg-warm-paper p-8 rounded-card border border-warm-olive/10">
            <p className="font-serif italic text-xl">Please tell us your name first.</p>
            <button
              onClick={() => onNavigate('landing')}
              className="bg-warm-olive text-on-primary px-8 py-3 rounded-btn font-sans font-semibold uppercase tracking-widest"
            >
              Let's go
            </button>
          </div>
        ) : (
          <div className="bg-warm-paper p-8 rounded-card border border-warm-olive/10 shadow-sm space-y-6">
            <div className="flex flex-col items-center gap-3">
              {phase === 'review' && audio ? (
                <div className="w-full space-y-3">
                  <audio controls src={audio.url} className="w-full h-10" />
                  <button
                    onClick={discard}
                    className="mx-auto flex items-center gap-2 text-xs font-sans font-bold uppercase tracking-widest text-warm-muted"
                  >
                    <RotateCcw size={14} /> Record again
                  </button>
                </div>
              ) : (
                <>
                  <button
                    onClick={phase === 'recording' ? stopRecording : startRecording}
                    disabled={phase === 'starting' || !guest}
                    aria-label={phase === 'recording' ? 'Stop recording' : 'Start recording'}
                    className={cn(
                      'w-32 h-32 rounded-full flex flex-col items-center justify-center gap-2 transition-all shadow-lg border-4',
                      phase === 'recording'
                        ? 'bg-red-50 border-red-300 scale-110 text-red-600'
                        : 'bg-warm-cream border-warm-olive/20 hover:border-warm-olive/50 text-warm-olive',
                    )}
                  >
                    {phase === 'starting' ? (
                      <Loader2 className="animate-spin" size={32} />
                    ) : phase === 'recording' ? (
                      <>
                        <Square className="animate-pulse fill-current" size={28} />
                        <span className="text-[11px] uppercase tracking-widest font-sans font-bold">{mmss(seconds)}</span>
                      </>
                    ) : (
                      <>
                        <Mic size={32} />
                        <span className="text-[10px] uppercase tracking-widest font-sans font-bold">Tap to record</span>
                      </>
                    )}
                  </button>
                  <p className="text-[11px] font-sans text-warm-muted">
                    {phase === 'recording' ? `Tap to stop · max ${mmss(MAX_VOICE_SECONDS)}` : `Voice notes up to ${MAX_VOICE_SECONDS} seconds`}
                  </p>
                </>
              )}
            </div>

            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={5000}
              rows={3}
              placeholder="...and/or write a message"
              className="w-full p-4 rounded-btn bg-warm-cream border-none outline-none focus:ring-2 focus:ring-warm-olive/30 font-sans resize-none"
            />

            <button
              onClick={send}
              disabled={sending || phase === 'recording' || phase === 'starting' || (!audio && !message.trim())}
              className="w-full bg-warm-olive text-on-primary p-4 rounded-btn font-sans font-semibold uppercase tracking-widest hover:opacity-90 disabled:opacity-40 transition-all flex items-center justify-center gap-2"
            >
              {sending ? <Loader2 size={18} className="animate-spin" /> : <><Send size={16} /> Send to the couple</>}
            </button>
          </div>
        )}
      </DraggableElement>

      {showList && (
        <div className="space-y-6">
          <div className="border-b border-warm-olive/10 pb-2 space-y-1">
            <h3 className="text-xs uppercase tracking-widest font-sans font-bold text-warm-muted">
              {isAdmin ? 'All messages' : 'Your messages'} {entries.length > 0 && `(${entries.length})`}
            </h3>
            <p className="text-[11px] font-sans text-warm-muted flex items-center gap-1.5">
              <Lock size={11} />{' '}
              {isAdmin ? 'Each guest only sees their own messages. You see them all.' : 'Only you and the couple can see these.'}
            </p>
          </div>
          {entries.length === 0 && <p className="text-center font-serif italic text-warm-muted py-6">No messages yet.</p>}
          <div className="grid gap-4">
            {entries.map((entry) => {
              const text = entry.message || entry.transcription;
              return (
                <motion.div
                  key={entry.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-warm-paper p-6 rounded-card border border-warm-olive/10 shadow-sm space-y-3"
                >
                  <div className="flex justify-between items-center gap-4">
                    <span className="text-base font-serif italic font-bold text-warm-olive">{entry.guestName}</span>
                    <span className="text-[10px] font-sans text-warm-muted">{formatDateTime(entry.createdAt)}</span>
                  </div>
                  {text && <p className="text-sm leading-relaxed whitespace-pre-line">"{text}"</p>}
                  <VoiceNote appId={appId} entry={entry} />
                </motion.div>
              );
            })}
          </div>
        </div>
      )}
    </motion.div>
  );
}

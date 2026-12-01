import { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Loader2, Play } from 'lucide-react';
import { db } from '../firebase';
import type { GuestbookEntry } from '../types';
import { reportError, toast } from '../lib/toast';

/** Load a voice note's audio from Firestore. Returns null if it is not uploaded yet. */
export async function loadVoiceNote(appId: string, entry: GuestbookEntry): Promise<string | null> {
  if (entry.audioUrl) return entry.audioUrl;
  if (entry.audioInDrive) throw new Error("This voice note was moved to the couple's Google Drive to free up space.");
  const snap = await getDoc(doc(db, `apps/${appId}/guestbookAudio/${entry.id}`));
  return snap.exists() ? (snap.data().data as string) : null;
}

/**
 * Voice notes are stored separately from the message list and only fetched
 * when someone presses play, so the guestbook stays light on phone data.
 */
export function VoiceNote({ appId, entry }: { appId: string; entry: GuestbookEntry }) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!entry.hasAudio && !entry.audioUrl) return null;

  const load = async () => {
    setLoading(true);
    try {
      const data = await loadVoiceNote(appId, entry);
      if (data) setSrc(data);
      else toast('This voice note is still uploading. Try again in a moment.', 'info');
    } catch (err) {
      reportError(err, 'Could not load the voice note');
    } finally {
      setLoading(false);
    }
  };

  if (src) return <audio controls autoPlay src={src} className="w-full h-10" />;

  return (
    <button
      onClick={load}
      disabled={loading}
      className="flex items-center gap-2 px-4 py-2 rounded-full bg-warm-olive/10 text-warm-olive text-xs font-sans font-bold uppercase tracking-widest disabled:opacity-60"
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Play voice note
    </button>
  );
}

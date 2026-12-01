import { deleteDoc, doc } from 'firebase/firestore';
import { Download, Mail, MessageSquare, Trash2 } from 'lucide-react';
import { db } from '../firebase';
import { loadVoiceNote, VoiceNote } from '../components/VoiceNote';
import type { Guest, GuestbookEntry } from '../types';
import { downloadBlob, downloadUrl, extensionForMime } from '../lib/media';
import { reportError, toast } from '../lib/toast';
import { cn, formatDateTime, safeFileName } from '../lib/utils';
import { Card, ConfirmButton, smallBtn } from './fields';

interface Props {
  appId: string;
  guests: Guest[];
  entries: GuestbookEntry[];
}

export function MessagesTab({ appId, guests, entries }: Props) {
  const notes = guests.filter((g) => g.letter?.trim());

  const exportText = () => {
    const lines: string[] = ['NOTES FOR THE COUPLE', '='.repeat(40), ''];
    for (const g of [...notes].reverse()) {
      lines.push(`${g.name} (${formatDateTime(g.createdAt)})`, g.letter.trim(), '');
    }
    lines.push('', 'GUESTBOOK MESSAGES', '='.repeat(40), '');
    for (const e of [...entries].reverse()) {
      const text = e.message || e.transcription || '';
      lines.push(`${e.guestName} (${formatDateTime(e.createdAt)})${e.hasAudio || e.audioUrl ? ' [voice note]' : ''}`);
      if (text) lines.push(text);
      lines.push('');
    }
    downloadBlob(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), 'wedding-messages.txt');
  };

  const downloadVoice = async (e: GuestbookEntry) => {
    try {
      const data = await loadVoiceNote(appId, e);
      if (!data) return toast('This voice note has not finished uploading yet.', 'info');
      const mime = e.mimeType || data.slice(5, data.indexOf(';'));
      await downloadUrl(data, `voice-${safeFileName(e.guestName)}-${e.createdAt.slice(0, 10)}.${extensionForMime(mime)}`);
    } catch (err) {
      reportError(err, 'Could not download the voice note');
    }
  };

  const removeEntry = (e: GuestbookEntry) => {
    deleteDoc(doc(db, `apps/${appId}/guestbook/${e.id}`)).catch((err) => reportError(err, 'Could not delete the message'));
    if (e.hasAudio && !e.audioInDrive) deleteDoc(doc(db, `apps/${appId}/guestbookAudio/${e.id}`)).catch(() => undefined);
  };

  const removeNote = (g: Guest) =>
    deleteDoc(doc(db, `apps/${appId}/guests/${g.id}`)).catch((err) => reportError(err, 'Could not delete the note'));

  return (
    <div className="space-y-8">
      <div className="flex justify-end">
        <button onClick={exportText} disabled={!notes.length && !entries.length} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
          <Download size={14} /> Download all written messages (.txt)
        </button>
      </div>

      <Card title={`Guestbook (${entries.length})`} icon={<MessageSquare size={20} />}>
        {entries.length === 0 ? (
          <p className="text-sm font-sans text-warm-muted">No guestbook messages yet.</p>
        ) : (
          <div className="grid gap-3">
            {entries.map((e) => {
              const text = e.message || e.transcription;
              return (
                <div key={e.id} className="p-4 rounded-btn bg-warm-cream space-y-3">
                  <div className="flex justify-between items-start gap-3">
                    <div>
                      <p className="font-serif italic font-bold text-warm-olive text-lg">{e.guestName}</p>
                      <p className="text-[10px] font-sans text-warm-muted">{formatDateTime(e.createdAt)}</p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {(e.hasAudio || e.audioUrl) && (
                        <button onClick={() => downloadVoice(e)} className="p-2 text-warm-olive hover:bg-warm-olive/10 rounded-lg" title="Download voice note">
                          <Download size={16} />
                        </button>
                      )}
                      <ConfirmButton onConfirm={() => removeEntry(e)} confirmLabel="Delete?" className="p-2 text-red-400 hover:bg-red-50 rounded-lg" title="Delete">
                        <Trash2 size={16} />
                      </ConfirmButton>
                    </div>
                  </div>
                  {text && <p className="text-sm whitespace-pre-line">{text}</p>}
                  <VoiceNote appId={appId} entry={e} />
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title={`Notes for the Couple (${notes.length})`} icon={<Mail size={20} />}>
        <p className="text-xs font-sans text-warm-muted -mt-3">
          Written by guests on the home page when they join. Only you can see these. {guests.length} {guests.length === 1 ? 'guest has' : 'guests have'} joined so far.
        </p>
        {notes.length === 0 ? (
          <p className="text-sm font-sans text-warm-muted">No notes yet.</p>
        ) : (
          <div className="grid gap-3">
            {notes.map((g) => (
              <div key={g.id} className="p-4 rounded-btn bg-warm-cream space-y-2">
                <div className="flex justify-between items-start gap-3">
                  <div>
                    <p className="font-serif italic font-bold text-warm-olive text-lg">{g.name}</p>
                    <p className="text-[10px] font-sans text-warm-muted">{formatDateTime(g.createdAt)}</p>
                  </div>
                  <ConfirmButton onConfirm={() => removeNote(g)} confirmLabel="Delete?" className="p-2 text-red-400 hover:bg-red-50 rounded-lg" title="Delete">
                    <Trash2 size={16} />
                  </ConfirmButton>
                </div>
                <p className="text-sm whitespace-pre-line">{g.letter}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

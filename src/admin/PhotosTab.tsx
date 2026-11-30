import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { deleteDoc, doc } from 'firebase/firestore';
import { Download, HardDrive, Image as ImageIcon, Loader2, Trash2, X } from 'lucide-react';
import { db } from '../firebase';
import type { DriveSettings, Photo } from '../types';
import { callDrive, driveFileName, driveReady, uploadToDrive } from '../lib/drive';
import { dataUrlToBase64, downloadBlob, downloadUrl } from '../lib/media';
import { reportError, toast } from '../lib/toast';
import { cn, formatDateTime, safeFileName } from '../lib/utils';
import { Card, ConfirmButton, smallBtn } from './fields';

const PAGE = 60;

function photoFileName(p: Photo, i: number) {
  const stamp = (p.createdAt || '').replace(/[:T]/g, '-').slice(0, 19);
  return `${String(i + 1).padStart(4, '0')}_${safeFileName(p.guestName)}_${stamp}.jpg`;
}

export function PhotosTab({ appId, photos, drive }: { appId: string; photos: Photo[]; drive: DriveSettings }) {
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Photo | null>(null);
  const [zipping, setZipping] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);

  const syncDrive = async () => {
    if (!driveReady(drive)) return;
    setSyncing('Checking Drive...');
    let copied = 0;
    let failed = 0;
    try {
      const { names = [] } = await callDrive(drive.url, { action: 'list', key: drive.key, event: appId });
      const missing = photos.filter((p) => p.url.startsWith('data:') && !names.some((n) => n.includes(p.id)));
      for (let i = 0; i < missing.length; i++) {
        const p = missing[i];
        setSyncing(`Copying ${i + 1} / ${missing.length}`);
        try {
          await uploadToDrive(drive, {
            id: p.id,
            event: appId,
            name: driveFileName(p),
            data: p.url,
            description: [p.guestName, p.challenge].filter(Boolean).join(' · '),
          });
          copied++;
        } catch (err) {
          failed++;
          console.warn('Drive copy failed', p.id, err);
        }
      }
      toast(
        missing.length === 0
          ? 'Google Drive already has every photo.'
          : `Copied ${copied} photo${copied === 1 ? '' : 's'} to Google Drive${failed ? `, ${failed} failed (press again to retry)` : ''}.`,
        failed ? 'error' : 'success',
      );
    } catch (err) {
      reportError(err, 'Could not reach Google Drive');
    } finally {
      setSyncing(null);
    }
  };

  const remove = (p: Photo) => {
    if (open?.id === p.id) setOpen(null);
    deleteDoc(doc(db, `apps/${appId}/photos/${p.id}`)).catch((err) => reportError(err, 'Could not delete the photo'));
  };

  const downloadOne = (p: Photo, i: number) =>
    downloadUrl(p.url, photoFileName(p, i)).catch((err) => reportError(err, 'Could not download the photo'));

  const downloadAll = async () => {
    if (!photos.length) return;
    setZipping('Preparing...');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      // Oldest first, so file numbers follow the order of the day.
      const ordered = [...photos].reverse();
      for (let i = 0; i < ordered.length; i++) {
        const p = ordered[i];
        if (p.url.startsWith('data:')) {
          zip.file(photoFileName(p, i), dataUrlToBase64(p.url), { base64: true });
        } else {
          try {
            zip.file(photoFileName(p, i), await (await fetch(p.url)).blob());
          } catch {
            /* skip photos that can no longer be fetched */
          }
        }
        if (i % 20 === 0) setZipping(`Adding ${i + 1} / ${ordered.length}`);
      }
      setZipping('Compressing...');
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `wedding-photos-${new Date().toISOString().slice(0, 10)}.zip`);
      toast(`Downloaded ${ordered.length} photos`, 'success');
    } catch (err) {
      reportError(err, 'Could not create the zip file');
    } finally {
      setZipping(null);
    }
  };

  const guests = new Set(photos.map((p) => p.guestId)).size;

  return (
    <div className="space-y-8">
      <Card
        title={`Guest Photos (${photos.length})`}
        icon={<ImageIcon size={20} />}
        actions={
          <>
          {driveReady(drive) && (
            <button onClick={syncDrive} disabled={!photos.length || !!syncing} className={cn(smallBtn, 'bg-warm-cream text-warm-olive border border-warm-olive/20')}>
              {syncing ? <Loader2 size={14} className="animate-spin" /> : <HardDrive size={14} />} {syncing ?? 'Copy missing to Drive'}
            </button>
          )}
          <button onClick={downloadAll} disabled={!photos.length || !!zipping} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
            {zipping ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {zipping ?? 'Download all (.zip)'}
          </button>
          </>
        }
      >
        <p className="text-xs font-sans text-warm-muted -mt-3">
          {photos.length} {photos.length === 1 ? 'photo' : 'photos'} from {guests} {guests === 1 ? 'guest' : 'guests'}. Tap a photo to see it large. Download everything after the wedding to keep a copy.
        </p>
        {photos.length === 0 ? (
          <p className="text-center font-serif italic text-warm-muted py-10">No photos yet. They will appear here live.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {photos.slice(0, shown).map((p, i) => (
              <div key={p.id} className="group relative aspect-square rounded-btn overflow-hidden bg-black/5">
                <button onClick={() => setOpen(p)} className="w-full h-full">
                  <img src={p.url} alt="" loading="lazy" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </button>
                <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/70 to-transparent text-white flex items-end justify-between gap-2 pointer-events-none">
                  <span className="text-[10px] font-sans font-bold truncate">{p.guestName}</span>
                </div>
                <div className="absolute top-2 right-2 flex gap-1">
                  <button
                    onClick={() => downloadOne(p, photos.length - 1 - i)}
                    aria-label="Download"
                    className="p-1.5 rounded-full bg-black/50 text-white"
                  >
                    <Download size={12} />
                  </button>
                  <ConfirmButton onConfirm={() => remove(p)} confirmLabel="Delete?" className="p-1.5 rounded-full bg-black/50 text-white" title="Delete">
                    <Trash2 size={12} />
                  </ConfirmButton>
                </div>
              </div>
            ))}
          </div>
        )}
        {photos.length > shown && (
          <button onClick={() => setShown((n) => n + PAGE)} className={cn(smallBtn, 'w-full bg-warm-cream text-warm-olive')}>
            Show more ({photos.length - shown} left)
          </button>
        )}
      </Card>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[150] bg-black/90 flex flex-col items-center justify-center p-4 gap-4"
            onClick={() => setOpen(null)}
          >
            <button className="absolute top-4 right-4 p-2 text-white" aria-label="Close">
              <X size={24} />
            </button>
            <img src={open.url} alt="" className="max-h-[75vh] max-w-full rounded-xl shadow-2xl" referrerPolicy="no-referrer" />
            <div className="text-center text-white space-y-1 font-sans" onClick={(e) => e.stopPropagation()}>
              <p className="font-bold">{open.guestName}</p>
              <p className="text-xs opacity-70">{formatDateTime(open.createdAt)}</p>
              {open.challenge && <p className="text-sm italic opacity-80">"{open.challenge}"</p>}
              <button
                onClick={() => downloadOne(open, photos.length - 1 - photos.indexOf(open))}
                className={cn(smallBtn, 'mt-2 bg-white text-black')}
              >
                <Download size={14} /> Download
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

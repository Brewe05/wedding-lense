import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Image as ImageIcon, Loader2, Trash2, X } from 'lucide-react';
import type { Photo } from '../types';
import { deletePhoto, loadFullPhoto, previewOf } from '../lib/photos';
import { dataUrlToBase64, downloadBlob, downloadUrl } from '../lib/media';
import { reportError, toast } from '../lib/toast';
import { cn, formatDateTime, safeFileName } from '../lib/utils';
import { Card, ConfirmButton, smallBtn } from './fields';

const PAGE = 60;

function photoFileName(p: Photo, i: number) {
  const stamp = (p.createdAt || '').replace(/[:T]/g, '-').slice(0, 19);
  return `${String(i + 1).padStart(4, '0')}_${safeFileName(p.guestName)}_${stamp}.jpg`;
}

export function PhotosTab({ appId, photos }: { appId: string; photos: Photo[] }) {
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Photo | null>(null);
  const [zipping, setZipping] = useState<string | null>(null);
  // The full-size version of the photo open in the large view.
  const [full, setFull] = useState<{ id: string; url: string } | null>(null);

  const openPhoto = (p: Photo) => {
    setOpen(p);
    setFull(p.url ? { id: p.id, url: p.url } : null);
    if (!p.url && !p.fullInDrive)
      loadFullPhoto(appId, p)
        .then((url) => setFull({ id: p.id, url }))
        .catch((err) => reportError(err, 'Could not load the photo'));
  };

  const remove = (p: Photo) => {
    if (open?.id === p.id) setOpen(null);
    deletePhoto(appId, p.id).catch((err) => reportError(err, 'Could not delete the photo'));
  };

  const downloadOne = (p: Photo, i: number) =>
    loadFullPhoto(appId, p)
      .then((url) => downloadUrl(url, photoFileName(p, i)))
      .catch((err) => reportError(err, 'Could not download the photo'));

  const downloadAll = async () => {
    if (!photos.length) return;
    setZipping('Preparing...');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      // Oldest first, so file numbers follow the order of the day.
      const ordered = [...photos].reverse();
      let done = 0;
      let skipped = 0;
      let inDrive = 0;
      // Fetch a few photos at a time (fast, without overloading a phone).
      const addOne = async (i: number) => {
        const p = ordered[i];
        try {
          if (p.fullInDrive) {
            inDrive++; // only in Google Drive now
            done++;
            return;
          }
          const url = await loadFullPhoto(appId, p);
          if (url.startsWith('data:')) zip.file(photoFileName(p, i), dataUrlToBase64(url), { base64: true });
          else zip.file(photoFileName(p, i), await (await fetch(url)).blob());
        } catch {
          skipped++; // still uploading, or an old link that no longer works
        }
        done++;
        if (done % 10 === 0) setZipping(`Adding ${done} / ${ordered.length}`);
      };
      let next = 0;
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          while (next < ordered.length) await addOne(next++);
        }),
      );
      setZipping('Compressing...');
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `wedding-photos-${new Date().toISOString().slice(0, 10)}.zip`);
      const notes = [skipped ? `${skipped} skipped, try again later` : '', inDrive ? `${inDrive} only in your Google Drive` : ''].filter(Boolean).join('; ');
      toast(`Downloaded ${ordered.length - skipped - inDrive} photos${notes ? ` (${notes})` : ''}`, notes ? 'info' : 'success');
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
          <button onClick={downloadAll} disabled={!photos.length || !!zipping} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
            {zipping ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {zipping ?? 'Download all (.zip)'}
          </button>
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
                <button onClick={() => openPhoto(p)} className="w-full h-full">
                  <img src={previewOf(p)} alt="" loading="lazy" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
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
            <div className="relative">
              <img
                src={full?.id === open.id ? full.url : previewOf(open)}
                alt=""
                className="max-h-[75vh] max-w-full min-w-[60vw] md:min-w-0 rounded-xl shadow-2xl object-contain"
                referrerPolicy="no-referrer"
              />
              {full?.id !== open.id && !open.fullInDrive && <Loader2 className="absolute top-3 right-3 animate-spin text-white" size={20} />}
            </div>
            <div className="text-center text-white space-y-1 font-sans" onClick={(e) => e.stopPropagation()}>
              <p className="font-bold">{open.guestName}</p>
              <p className="text-xs opacity-70">{formatDateTime(open.createdAt)}</p>
              {open.challenge && <p className="text-sm italic opacity-80">"{open.challenge}"</p>}
              {open.fullInDrive && <p className="text-xs opacity-70">Small preview: the full photo is in your Google Drive.</p>}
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

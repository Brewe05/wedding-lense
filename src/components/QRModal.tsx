import { useRef } from 'react';
import { motion } from 'motion/react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, X } from 'lucide-react';
import { toast } from '../lib/toast';

interface Props {
  url: string;
  title: string;
  text: string;
  isAdmin: boolean;
  onClose: () => void;
}

export function QRModal({ url, title, text, isAdmin, onClose }: Props) {
  const printRef = useRef<HTMLCanvasElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied', 'success');
    } catch {
      toast('Could not copy. Press and hold the link to copy it.', 'info');
    }
  };

  const downloadPng = () => {
    const canvas = printRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'wedding-lens-qr.png';
    a.click();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-6"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="relative bg-warm-paper p-8 rounded-card text-center space-y-5 max-w-sm w-full shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 p-2 text-warm-muted hover:text-warm-ink">
          <X size={18} />
        </button>
        <h3 className="text-2xl font-serif italic">{title}</h3>
        <div className="bg-white p-4 rounded-btn inline-block">
          <QRCodeCanvas value={url} size={200} marginSize={1} />
        </div>
        {/* High-resolution copy for printing on table cards. */}
        <QRCodeCanvas ref={printRef} value={url} size={1024} marginSize={4} className="hidden" />
        <p className="text-sm text-warm-muted">{text}</p>
        <button onClick={copy} className="w-full text-xs font-sans text-warm-olive break-all flex items-center justify-center gap-2">
          <Copy size={12} className="shrink-0" /> {url}
        </button>
        {isAdmin && (
          <button
            onClick={downloadPng}
            className="w-full flex items-center justify-center gap-2 border border-warm-olive/30 text-warm-olive p-3 rounded-btn font-sans text-xs font-bold uppercase tracking-widest"
          >
            <Download size={14} /> Download QR for printing
          </button>
        )}
        <button
          onClick={onClose}
          className="w-full bg-warm-olive text-on-primary p-4 rounded-btn font-sans font-bold uppercase tracking-widest"
        >
          Close
        </button>
      </motion.div>
    </motion.div>
  );
}

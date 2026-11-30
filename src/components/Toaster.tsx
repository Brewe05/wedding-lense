import { AnimatePresence, motion } from 'motion/react';
import { Check, Info, X } from 'lucide-react';
import { dismissToast, useToasts } from '../lib/toast';
import { cn } from '../lib/utils';

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[300] w-[min(92vw,420px)] space-y-2 pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex items-start gap-3 p-4 rounded-btn shadow-xl font-sans text-sm border',
              t.kind === 'error' && 'bg-red-50 text-red-800 border-red-200',
              t.kind === 'success' && 'bg-warm-paper text-warm-ink border-warm-olive/30',
              t.kind === 'info' && 'bg-warm-paper text-warm-ink border-warm-olive/10',
            )}
          >
            <span className="mt-0.5 shrink-0">
              {t.kind === 'error' ? <X size={16} /> : t.kind === 'success' ? <Check size={16} className="text-warm-olive" /> : <Info size={16} className="text-warm-olive" />}
            </span>
            <p className="flex-1 leading-snug">{t.message}</p>
            <button onClick={() => dismissToast(t.id)} aria-label="Dismiss" className="opacity-50 hover:opacity-100">
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

import { useState } from 'react';
import { motion } from 'motion/react';
import { BookHeart, Camera, ChevronRight, Heart, Loader2, Mic } from 'lucide-react';
import { DraggableElement } from '../components/DraggableElement';
import type { Guest, LayoutConfig, Settings, View } from '../types';
import { cn } from '../lib/utils';

interface Props {
  settings: Settings;
  guest: Guest | null;
  editable: boolean;
  onStart: (name: string, letter: string) => Promise<void>;
  onSwitchGuest: () => void;
  onNavigate: (v: View) => void;
  onUpdateLayout: (id: string, layout: LayoutConfig | null) => void;
}

export function headingUnderlineClass(settings: Settings) {
  const u = settings.theme.headingUnderline;
  return cn(u === 'fancy' && 'underline-fancy', u === 'double' && 'underline-double', u === 'wave' && 'underline-wave');
}

export function LandingView({ settings, guest, editable, onStart, onSwitchGuest, onNavigate, onUpdateLayout }: Props) {
  const c = settings.content;
  const [name, setName] = useState('');
  const [letter, setLetter] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onStart(name, letter);
    } finally {
      setBusy(false);
    }
  };

  const drag = (id: string, label: string) => ({
    id,
    label,
    editable,
    layout: settings.layout[id],
    onLayoutChange: onUpdateLayout,
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="text-center space-y-12 py-8 md:py-12"
    >
      <DraggableElement {...drag('landing-heading', 'Heading')}>
        <div className="space-y-4">
          {(c.coupleNames || c.weddingDate) && (
            <p className="text-xs uppercase tracking-[0.3em] font-sans font-semibold text-warm-muted">
              {c.coupleNames}
              {c.coupleNames && c.weddingDate && ' · '}
              {c.weddingDate}
            </p>
          )}
          <h2 className={cn('text-5xl md:text-7xl font-serif italic text-warm-olive leading-tight', headingUnderlineClass(settings))}>
            {c.landingTitle}
          </h2>
          <p className="text-lg text-warm-muted max-w-md mx-auto pt-2 whitespace-pre-line">{c.landingSubtitle}</p>
        </div>
      </DraggableElement>

      <DraggableElement {...drag('landing-form', 'Form')}>
        {guest && !editable ? (
          <div className="max-w-md mx-auto bg-warm-paper p-8 rounded-card shadow-sm border border-warm-olive/10 space-y-6">
            <p className="text-2xl font-serif italic">Welcome back, {guest.name}!</p>
            <div className="grid grid-cols-3 gap-3">
              {[
                { v: 'camera' as View, icon: Camera, label: c.navCamera },
                { v: 'guestbook' as View, icon: Mic, label: c.navGuestbook },
                { v: 'gallery' as View, icon: BookHeart, label: c.navStory },
              ].map(({ v, icon: Icon, label }) => (
                <button
                  key={v}
                  onClick={() => onNavigate(v)}
                  className="flex flex-col items-center gap-2 p-4 rounded-btn bg-warm-cream hover:bg-warm-olive/10 transition-colors"
                >
                  <Icon size={22} className="text-warm-olive" />
                  <span className="text-[11px] font-sans font-semibold uppercase tracking-wider">{label}</span>
                </button>
              ))}
            </div>
            <button onClick={onSwitchGuest} className="text-xs font-sans text-warm-muted underline underline-offset-4">
              Not {guest.name}? Switch guest
            </button>
          </div>
        ) : (
          <form
            onSubmit={submit}
            className="max-w-md mx-auto bg-warm-paper p-8 rounded-card shadow-sm border border-warm-olive/10 space-y-6"
          >
            <div className="space-y-2 text-left">
              <label htmlFor="guest-name" className="text-xs uppercase tracking-widest font-sans font-semibold text-warm-olive">
                {c.nameLabel}
              </label>
              <input
                id="guest-name"
                type="text"
                value={name}
                maxLength={100}
                autoComplete="name"
                onChange={(e) => setName(e.target.value)}
                placeholder={c.namePlaceholder}
                className="w-full p-4 rounded-btn bg-warm-cream border-none outline-none focus:ring-2 focus:ring-warm-olive/30 transition-all font-sans"
              />
            </div>
            <div className="space-y-2 text-left">
              <label htmlFor="guest-note" className="text-xs uppercase tracking-widest font-sans font-semibold text-warm-olive">
                {c.noteLabel}
              </label>
              <textarea
                id="guest-note"
                value={letter}
                maxLength={5000}
                onChange={(e) => setLetter(e.target.value)}
                placeholder={c.notePlaceholder}
                rows={4}
                className="w-full p-4 rounded-btn bg-warm-cream border-none outline-none focus:ring-2 focus:ring-warm-olive/30 transition-all font-sans resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={!name.trim() || busy}
              className="w-full bg-warm-olive text-on-primary p-4 rounded-btn font-sans font-semibold uppercase tracking-widest hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <>{c.startButton} <ChevronRight size={18} /></>}
            </button>
          </form>
        )}
      </DraggableElement>

      <DraggableElement {...drag('landing-icons', 'Icons')}>
        <div className="flex justify-center gap-8 opacity-50">
          {[
            { icon: Camera, label: 'Photos' },
            { icon: Mic, label: 'Voice' },
            { icon: Heart, label: 'Love' },
          ].map(({ icon: Icon, label }) => (
            <div key={label} className="flex flex-col items-center gap-2">
              <Icon size={24} />
              <span className="text-[10px] uppercase tracking-widest font-sans">{label}</span>
            </div>
          ))}
        </div>
      </DraggableElement>
    </motion.div>
  );
}

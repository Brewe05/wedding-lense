import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DraggableElement } from '../components/DraggableElement';
import type { LayoutConfig, Settings, Story } from '../types';
import { cn } from '../lib/utils';
import { headingUnderlineClass } from './LandingView';

interface Props {
  stories: Story[];
  settings: Settings;
  editable: boolean;
  onUpdateLayout: (id: string, layout: LayoutConfig | null) => void;
}

export function StoryGallery({ stories, settings, editable, onUpdateLayout }: Props) {
  const c = settings.content;
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = stories.length;
  const current = count ? stories[Math.min(idx, count - 1)] : null;

  // Keep the index valid when stories are added or removed.
  useEffect(() => {
    if (idx >= count && count > 0) setIdx(0);
  }, [count, idx]);

  useEffect(() => {
    if (settings.galleryStyle !== 'slideshow' || count < 2 || paused) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % count), settings.slideshowSeconds * 1000);
    return () => clearInterval(t);
  }, [settings.galleryStyle, settings.slideshowSeconds, count, paused]);

  const go = (delta: number) => {
    setPaused(true);
    setIdx((i) => (i + delta + count) % count);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-16 py-8">
      <DraggableElement
        id="gallery-header"
        label="Title"
        editable={editable}
        layout={settings.layout['gallery-header']}
        onLayoutChange={onUpdateLayout}
      >
        <div className="text-center space-y-4">
          <h2 className={cn('text-5xl md:text-6xl font-serif italic text-warm-olive', headingUnderlineClass(settings))}>
            {c.galleryTitle}
          </h2>
          {settings.theme.headingUnderline === 'none' && <div className="w-12 h-px bg-warm-olive mx-auto opacity-30" />}
        </div>
      </DraggableElement>

      {count === 0 && <div className="text-center py-20 font-serif italic text-warm-muted text-xl">{c.galleryEmpty}</div>}

      {settings.galleryStyle === 'slideshow' && current ? (
        <div className="relative aspect-[4/5] md:aspect-video rounded-card overflow-hidden shadow-2xl bg-black">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8 }}
              className="absolute inset-0"
            >
              <img
                src={current.imageUrl}
                alt=""
                className="w-full h-full object-cover opacity-60"
                style={{ transform: `rotate(${current.rotation || 0}deg) scale(${current.scale || 1})` }}
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 flex items-center justify-center p-12 text-center">
                <motion.p
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.4 }}
                  className="text-white text-2xl md:text-4xl font-serif italic leading-relaxed drop-shadow-lg whitespace-pre-line"
                >
                  {current.text}
                </motion.p>
              </div>
            </motion.div>
          </AnimatePresence>

          {count > 1 && (
            <>
              <button onClick={() => go(-1)} aria-label="Previous" className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/30 text-white">
                <ChevronLeft size={22} />
              </button>
              <button onClick={() => go(1)} aria-label="Next" className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/30 text-white">
                <ChevronRight size={22} />
              </button>
              <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-2">
                {stories.map((s, i) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setPaused(true);
                      setIdx(i);
                    }}
                    aria-label={`Chapter ${i + 1}`}
                    className={cn('h-2 rounded-full transition-all', i === idx ? 'bg-white w-6' : 'bg-white/40 w-2')}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-24">
          {stories.map((story, i) => (
            <motion.div
              key={story.id}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className={cn('flex flex-col gap-8 items-center', i % 2 === 0 ? 'md:flex-row' : 'md:flex-row-reverse')}
            >
              <div className="w-full md:w-1/2 aspect-[4/5] rounded-card overflow-hidden shadow-xl border-8 border-warm-paper bg-warm-paper">
                <img
                  src={story.imageUrl}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover"
                  style={{ transform: `rotate(${story.rotation || 0}deg) scale(${story.scale || 1})` }}
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="w-full md:w-1/2 space-y-6 text-center md:text-left px-4">
                <span className="text-[10px] uppercase tracking-[0.3em] font-sans font-bold text-warm-muted">Chapter {i + 1}</span>
                <p className="text-xl md:text-2xl font-serif italic leading-relaxed whitespace-pre-line">{story.text}</p>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

import { useRef, useState } from 'react';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { BookHeart, GripVertical, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { db } from '../firebase';
import type { Story } from '../types';
import { fileToDataUrl } from '../lib/media';
import { bumpVersion } from '../lib/contentVersion';
import { reportError, toast } from '../lib/toast';
import { cn } from '../lib/utils';
import { Card, ConfirmButton, inputClass, labelClass, RangeField, useDraft } from './fields';

export function StoryTab({ appId, stories }: { appId: string; stories: Story[] }) {
  const [text, setText] = useState('');
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const pickFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      setImage(await fileToDataUrl(file, 1600));
    } catch (err) {
      reportError(err, 'Could not use that picture');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const add = async () => {
    if (!image.trim() || !text.trim()) return;
    setBusy(true);
    try {
      const order = stories.length ? Math.max(...stories.map((s) => s.order ?? 0)) + 1 : 0;
      // Saved with a new story version, so guests' phones know to download the story again.
      const batch = writeBatch(db);
      batch.set(doc(collection(db, `apps/${appId}/stories`)), {
        imageUrl: image.trim(),
        text: text.trim(),
        order,
        rotation: 0,
        scale: 1,
        createdAt: new Date().toISOString(),
      });
      bumpVersion(batch, appId, 'stories');
      await batch.commit();
      setText('');
      setImage('');
      toast('Chapter added', 'success');
    } catch (err) {
      reportError(err, 'Could not add the chapter');
    } finally {
      setBusy(false);
    }
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = stories.findIndex((s) => s.id === active.id);
    const to = stories.findIndex((s) => s.id === over.id);
    const reordered = arrayMove(stories, from, to);
    const batch = writeBatch(db);
    reordered.forEach((s, i) => batch.update(doc(db, `apps/${appId}/stories/${s.id}`), { order: i }));
    bumpVersion(batch, appId, 'stories');
    try {
      await batch.commit();
    } catch (err) {
      reportError(err, 'Could not change the order');
    }
  };

  return (
    <div className="space-y-8">
      <Card title="Add a Chapter" icon={<Plus size={20} />}>
        <div className="grid md:grid-cols-[160px_1fr] gap-6">
          <div className="space-y-2">
            <span className={labelClass}>Picture</span>
            <button
              onClick={() => fileRef.current?.click()}
              className="w-full aspect-[4/5] rounded-btn bg-warm-cream border-2 border-dashed border-warm-olive/20 flex flex-col items-center justify-center gap-2 overflow-hidden text-warm-muted hover:border-warm-olive/50"
            >
              {image ? (
                <img src={image} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              ) : busy ? (
                <Loader2 className="animate-spin" />
              ) : (
                <>
                  <Upload size={20} />
                  <span className="text-[10px] font-sans font-bold uppercase tracking-widest">Upload</span>
                </>
              )}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
          </div>
          <div className="space-y-4">
            <label className="space-y-2 block">
              <span className={labelClass}>...or paste a picture link</span>
              <input
                type="text"
                placeholder="https://..."
                value={image.startsWith('data:') ? '' : image}
                onChange={(e) => setImage(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-2 block">
              <span className={labelClass}>Story text</span>
              <textarea
                placeholder="Tell the story of this moment..."
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                className={cn(inputClass, 'resize-y')}
              />
            </label>
            <button
              onClick={add}
              disabled={busy || !image.trim() || !text.trim()}
              className="w-full bg-warm-olive text-on-primary p-4 rounded-btn font-sans font-semibold uppercase tracking-widest hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 className="animate-spin" size={18} /> : 'Add to Our Story'}
            </button>
          </div>
        </div>
      </Card>

      <Card title={`Chapters (${stories.length})`} icon={<BookHeart size={20} />}>
        {stories.length === 0 ? (
          <p className="text-sm font-sans text-warm-muted">No chapters yet. Add your first one above.</p>
        ) : (
          <>
            <p className="text-[11px] font-sans text-warm-muted -mt-3">Drag the ⋮⋮ handle to change the order.</p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={stories.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                <div className="grid gap-4">
                  {stories.map((story, i) => (
                    <StoryItem key={story.id} appId={appId} story={story} index={i} />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </>
        )}
      </Card>
    </div>
  );
}

function StoryItem({ appId, story, index }: { appId: string; story: Story; index: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: story.id });
  const path = `apps/${appId}/stories/${story.id}`;
  // Every change also gets a new story version (see lib/contentVersion).
  const commit = (change: (batch: ReturnType<typeof writeBatch>) => void) => {
    const batch = writeBatch(db);
    change(batch);
    bumpVersion(batch, appId, 'stories');
    return batch.commit();
  };
  const save = (data: Partial<Story>) => commit((b) => b.update(doc(db, path), data)).catch((err) => reportError(err, 'Could not save the chapter'));

  const [text, setText] = useDraft(story.text, (v) => v.trim() && save({ text: v }), 700);
  const [rotation, setRotation] = useDraft(story.rotation ?? 0, (v) => save({ rotation: v }), 300);
  const [scale, setScale] = useDraft(story.scale ?? 1, (v) => save({ scale: v }), 300);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('bg-warm-cream p-4 rounded-btn border border-warm-olive/10 space-y-4', isDragging && 'shadow-2xl z-10 relative')}
    >
      <div className="flex gap-4 items-start">
        <button {...attributes} {...listeners} aria-label="Drag to reorder" className="cursor-grab active:cursor-grabbing p-2 text-warm-muted hover:text-warm-olive touch-none">
          <GripVertical size={18} />
        </button>
        <div className="w-20 h-24 rounded-xl overflow-hidden shrink-0 bg-black/5">
          <img
            src={story.imageUrl}
            alt=""
            className="w-full h-full object-cover"
            style={{ transform: `rotate(${rotation}deg) scale(${scale})` }}
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          <span className="text-[10px] uppercase tracking-widest font-sans font-bold text-warm-muted">Chapter {index + 1}</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            className="w-full p-2 rounded-lg bg-warm-paper text-sm border border-warm-olive/10 outline-none focus:ring-2 focus:ring-warm-olive/30 resize-y"
          />
        </div>
        <ConfirmButton
          onConfirm={() => commit((b) => b.delete(doc(db, path))).catch((err) => reportError(err, 'Could not delete the chapter'))}
          confirmLabel="Delete?"
          className="p-2 text-red-400 hover:bg-red-50 rounded-lg shrink-0"
          title="Delete chapter"
        >
          <Trash2 size={18} />
        </ConfirmButton>
      </div>
      <div className="grid grid-cols-2 gap-4 pl-12">
        <RangeField
          label="Rotate"
          value={rotation}
          min={-45}
          max={45}
          format={(v) => `${v}°`}
          onChange={setRotation}
        />
        <RangeField label="Zoom" value={scale} min={0.5} max={2} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={setScale} />
      </div>
    </div>
  );
}

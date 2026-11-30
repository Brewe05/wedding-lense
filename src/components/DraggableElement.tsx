import React from 'react';
import { motion } from 'motion/react';
import { Minus, Plus, RotateCcw, RotateCw, Undo2 } from 'lucide-react';
import type { LayoutConfig } from '../types';
import { cn } from '../lib/utils';

interface Props {
  id: string;
  label?: string;
  children: React.ReactNode;
  /** True when the admin has "Visual Edit Mode" switched on. */
  editable: boolean;
  layout?: LayoutConfig;
  onLayoutChange: (id: string, config: LayoutConfig | null) => void;
  className?: string;
}

/**
 * Wraps a block of the page so the admin can nudge, rotate and resize it.
 * Positions are stored as an offset from the block's normal place, so the
 * page keeps its natural flow on every screen size.
 */
export function DraggableElement({ id, label, children, editable, layout, onLayoutChange, className }: Props) {
  const x = layout?.x ?? 0;
  const y = layout?.y ?? 0;
  const rotation = layout?.rotation ?? 0;
  const scale = layout?.scale ?? 1;
  const moved = x !== 0 || y !== 0 || rotation !== 0 || scale !== 1;

  if (!editable) {
    return (
      <div
        className={cn('relative', className)}
        style={moved ? { transform: `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(${scale})` } : undefined}
      >
        {children}
      </div>
    );
  }

  const update = (patch: Partial<LayoutConfig>) =>
    onLayoutChange(id, { x, y, rotation, scale, ...patch });

  const stop = (e: React.PointerEvent) => e.stopPropagation();
  const toolBtn = 'p-1.5 bg-warm-olive text-on-primary rounded-full shadow-lg hover:opacity-90';

  return (
    <motion.div
      drag
      dragMomentum={false}
      onDragEnd={(_, info) => update({ x: Math.round(x + info.offset.x), y: Math.round(y + info.offset.y) })}
      style={{ x, y, rotate: rotation, scale }}
      className={cn(
        'relative z-40 cursor-move rounded-btn outline-2 outline-dashed outline-warm-olive outline-offset-8 touch-none',
        className,
      )}
    >
      <div className="absolute -top-12 right-0 flex items-center gap-1 z-50" onPointerDown={stop}>
        {label && (
          <span className="mr-1 px-2 py-1 rounded-full bg-warm-olive text-on-primary text-[10px] font-sans font-bold uppercase tracking-widest">
            {label}
          </span>
        )}
        <button className={toolBtn} title="Rotate left" onClick={() => update({ rotation: rotation - 5 })}>
          <RotateCcw size={12} />
        </button>
        <button className={toolBtn} title="Rotate right" onClick={() => update({ rotation: rotation + 5 })}>
          <RotateCw size={12} />
        </button>
        <button className={toolBtn} title="Smaller" onClick={() => update({ scale: Math.max(0.3, +(scale - 0.05).toFixed(2)) })}>
          <Minus size={12} />
        </button>
        <button className={toolBtn} title="Bigger" onClick={() => update({ scale: Math.min(3, +(scale + 0.05).toFixed(2)) })}>
          <Plus size={12} />
        </button>
        <button className={toolBtn} title="Reset position" onClick={() => onLayoutChange(id, null)}>
          <Undo2 size={12} />
        </button>
      </div>
      {/* Content is not clickable while editing, so the whole block can be dragged. */}
      <div className="pointer-events-none select-none">{children}</div>
    </motion.div>
  );
}

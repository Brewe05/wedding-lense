import React, { useEffect, useRef, useState } from 'react';
import { cn } from '../lib/utils';

export const inputClass =
  'w-full p-3 rounded-btn bg-warm-cream text-sm font-sans border border-warm-olive/10 outline-none focus:ring-2 focus:ring-warm-olive/30';
export const labelClass = 'text-[11px] uppercase tracking-widest font-sans font-bold text-warm-muted';
export const smallBtn =
  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full text-xs font-sans font-bold uppercase tracking-widest transition-all disabled:opacity-50';

export function Card({
  title,
  icon,
  actions,
  children,
  className,
}: {
  title: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('bg-warm-paper p-6 md:p-8 rounded-card border border-warm-olive/10 shadow-sm space-y-6', className)}>
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h3 className="text-xl font-serif font-bold flex items-center gap-2">
          {icon && <span className="text-warm-olive">{icon}</span>}
          {title}
        </h3>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="space-y-2 block">
      <span className={labelClass}>{label}</span>
      <div className="flex items-center gap-2 p-1.5 rounded-btn bg-warm-cream border border-warm-olive/10">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className="w-9 h-9 rounded-lg cursor-pointer border-none bg-transparent shrink-0"
        />
        <input
          type="text"
          value={text}
          maxLength={7}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value);
          }}
          className="w-full min-w-0 bg-transparent text-xs font-mono outline-none uppercase"
        />
      </div>
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  multiline,
  placeholder,
  rows = 3,
  hint,
  mono,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
  rows?: number;
  hint?: string;
  mono?: boolean;
}) {
  return (
    <label className="space-y-2 block">
      <span className={labelClass}>{label}</span>
      {multiline ? (
        <textarea
          value={value}
          rows={rows}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={cn(inputClass, 'resize-y', mono && 'font-mono text-xs')}
          spellCheck={!mono}
        />
      ) : (
        <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={inputClass} />
      )}
      {hint && <p className="text-[11px] font-sans text-warm-muted">{hint}</p>}
    </label>
  );
}

export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="space-y-2 block">
      <span className={labelClass}>{label}</span>
      <select
        value={String(value)}
        onChange={(e) => {
          const opt = options.find((o) => String(o.value) === e.target.value);
          if (opt) onChange(opt.value);
        }}
        className={inputClass}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  format = (v) => String(v),
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="space-y-2 block">
      <span className={labelClass}>
        {label} <span className="normal-case tracking-normal text-warm-olive">({format(value)})</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-warm-olive"
      />
    </label>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="w-full flex items-center justify-between gap-4 text-left">
      <span className="space-y-1">
        <span className="block text-sm font-sans font-semibold">{label}</span>
        {description && <span className="block text-[11px] font-sans text-warm-muted">{description}</span>}
      </span>
      <span
        role="switch"
        aria-checked={checked}
        className={cn('relative w-12 h-7 rounded-full transition-colors shrink-0', checked ? 'bg-warm-olive' : 'bg-warm-muted/30')}
      >
        <span className={cn('absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all', checked ? 'left-6' : 'left-1')} />
      </span>
    </button>
  );
}

/** Button that asks for a second tap before doing something destructive. */
export function ConfirmButton({
  onConfirm,
  children,
  confirmLabel = 'Tap again to confirm',
  className,
  title,
}: {
  onConfirm: () => void;
  children: React.ReactNode;
  confirmLabel?: string;
  className?: string;
  title?: string;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);
  return (
    <button
      type="button"
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
          timer.current = window.setTimeout(() => setArmed(false), 3500);
        }
      }}
      className={cn(className, armed && '!bg-red-600 !text-white !border-red-600')}
    >
      {armed ? <span className="text-[10px] font-sans font-bold uppercase tracking-wider px-1">{confirmLabel}</span> : children}
    </button>
  );
}

/** Keeps a local copy of a value while the user edits, and commits after a pause. */
export function useDraft<T>(value: T, commit: (v: T) => void, delay = 500): [T, (v: T) => void] {
  const [draft, setDraft] = useState(value);
  const timer = useRef<number | null>(null);
  const editing = useRef(false);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const latest = useRef(value);

  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);

  // Leaving the page with an unsaved edit: save it straight away.
  useEffect(() => () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      commitRef.current(latest.current);
    }
  }, []);

  const update = (v: T) => {
    setDraft(v);
    latest.current = v;
    editing.current = true;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      editing.current = false;
      commitRef.current(v);
    }, delay);
  };
  return [draft, update];
}

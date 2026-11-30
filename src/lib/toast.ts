import { useSyncExternalStore } from 'react';

export type ToastKind = 'info' | 'success' | 'error';
export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toast(message: string, kind: ToastKind = 'info', ms = kind === 'error' ? 9000 : 4000) {
  const id = nextId++;
  // Don't stack the same message over and over.
  toasts = [...toasts.filter((t) => t.message !== message), { id, message, kind }].slice(-4);
  emit();
  setTimeout(() => dismissToast(id), ms);
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => toasts,
  );
}

/** Log an error and tell the user what went wrong in plain words. */
export function reportError(err: unknown, what: string) {
  console.error(what, err);
  const code = (err as { code?: string })?.code || '';
  let detail = '';
  if (code.includes('permission-denied')) {
    detail = 'permission denied. Make sure the Firestore rules from this project are published (see README).';
  } else if (code.includes('unavailable')) {
    detail = 'no connection right now. Please try again in a moment.';
  } else if (code.includes('resource-exhausted')) {
    detail = 'the free database quota for today has been reached.';
  } else if (err instanceof Error && err.message) {
    detail = err.message;
  }
  toast(detail ? `${what}: ${detail}` : what, 'error');
}

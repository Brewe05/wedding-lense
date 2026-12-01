import { Database, Loader2, Sparkles } from 'lucide-react';
import type { AppVersion } from '../types';
import type { DriveSync } from '../lib/useDriveSync';
import type { StorageUsage } from '../lib/useStorageUsage';
import { AUTO_CLEAN_AT, formatBytes, FREE_STORAGE_BYTES } from '../lib/storageUsage';
import { cn } from '../lib/utils';
import { ConfirmButton, smallBtn } from './fields';

interface Props {
  usage: StorageUsage;
  drive: DriveSync;
  appId: string;
  apps: AppVersion[];
  isOwner: boolean;
  onOpenSettings: () => void;
}

/** Firebase storage (free plan: 1 GB for all weddings) and freeing up space. Shown to couples and owners. */
export function StorageCard({ usage, drive: d, appId, apps, isOwner, onOpenSettings }: Props) {
  const pct = Math.round(usage.share * 100);
  const level = usage.share >= AUTO_CLEAN_AT ? 'bg-red-500' : usage.share >= 0.6 ? 'bg-amber-500' : 'bg-warm-olive';
  const nameOf = (id: string) => apps.find((a) => a.id === id)?.name ?? (id === 'default' ? 'Main wedding' : id);
  const events = [...usage.byEvent].sort((a, b) => b.bytes - a.bytes);

  return (
    <div className="p-4 rounded-card bg-warm-paper border border-warm-olive/10 font-sans space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Database size={16} className="text-warm-olive" /> Firebase storage
        </span>
        <span className="text-xs text-warm-muted">
          about {formatBytes(usage.total)} of {formatBytes(FREE_STORAGE_BYTES)} used ({pct}%)
        </span>
      </div>
      <div className="h-2 rounded-full bg-warm-olive/10 overflow-hidden" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn('h-full rounded-full transition-all', level)} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>

      {isOwner && events.length > 1 && (
        <ul className="text-[11px] text-warm-muted space-y-0.5">
          {events.map((e) => (
            <li key={e.appId} className="flex justify-between gap-3">
              <span className={cn('truncate', e.appId === appId && 'font-bold text-warm-olive')}>{nameOf(e.appId)}</span>
              <span>{formatBytes(e.bytes)}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] text-warm-muted">
        The free plan holds 1 GB for all weddings together (an estimate; Firebase console → Usage shows the exact figure a day later). At{' '}
        {Math.round(AUTO_CLEAN_AT * 100)}% the full photos and voice notes already copied to Google Drive are removed from Firebase automatically, while a
        dashboard with Google Drive connected is open. Previews and written messages stay here.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {d.canFree ? (
          d.freeable > 0 || d.freeing ? (
            <ConfirmButton onConfirm={() => void d.freeUp()} confirmLabel={`Remove ${d.freeable} from Firebase?`} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
              {d.freeing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Free up space now ({d.freeable})
            </ConfirmButton>
          ) : (
            <span className="text-[11px] text-warm-muted">Nothing to free up yet: items are removed only once they are in Google Drive.</span>
          )
        ) : (
          <>
            <span className="text-[11px] text-warm-muted">Connect Google Drive first, so everything is safely copied before anything is removed.</span>
            <button onClick={onOpenSettings} className={cn(smallBtn, 'bg-warm-cream text-warm-olive')}>
              Google Drive settings
            </button>
          </>
        )}
      </div>
    </div>
  );
}

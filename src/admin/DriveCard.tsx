import { CheckCircle2, ExternalLink, HardDrive, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import type { DriveSync } from '../lib/useDriveSync';
import { cn } from '../lib/utils';
import { Card, ConfirmButton, smallBtn } from './fields';

function progress(d: DriveSync) {
  return `${d.copied} of ${d.total} item${d.total === 1 ? '' : 's'} in Drive`;
}

/** Settings → Google Drive. */
export function DriveCard({ drive: d }: { drive: DriveSync }) {
  const connectBtn = (label: string) => (
    <button onClick={() => void d.connect()} disabled={d.connecting} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
      {d.connecting ? <Loader2 size={14} className="animate-spin" /> : <HardDrive size={14} />} {label}
    </button>
  );

  return (
    <Card title="Google Drive" icon={<HardDrive size={20} />}>
      <p className="text-xs font-sans text-warm-muted -mt-3">
        Every photo, voice note and message guests leave is also copied into the Google Drive of the couple account you are signed in with: a folder for
        the wedding, inside it <b>a folder per guest</b> with their photos (named after <b>the challenge</b>, with the time), voice notes, guestbook messages
        and their note for the couple. The app can only see the files it puts there, nothing else in your Drive. You can rename the folders; nothing is
        copied twice.
      </p>

      {d.status === 'off' && (
        <div className="space-y-3">
          <p className="text-sm font-sans">
            Press the button and allow Google Drive access for <b>{d.myEmail}</b>.
          </p>
          {connectBtn('Connect Google Drive')}
        </div>
      )}

      {d.status === 'other-account' && (
        <div className="space-y-3">
          <p className="text-sm font-sans">
            Photos are copied to <b>{d.account}</b>'s Google Drive. Copying happens while <b>{d.account}</b> has this dashboard open.
          </p>
          <ConfirmButton onConfirm={() => void d.connect()} confirmLabel={`Use ${d.myEmail}'s Drive?`} className={cn(smallBtn, 'bg-warm-cream text-warm-olive border border-warm-olive/20')}>
            <HardDrive size={14} /> Use my Drive instead
          </ConfirmButton>
        </div>
      )}

      {d.status === 'needs-access' && (
        <div className="space-y-3">
          <p className="text-sm font-sans">
            Copying to <b>{d.account}</b>'s Drive is <b>paused</b>. For safety Google only gives a website access for about an hour at a time. Press reconnect
            to continue; photos already in Drive are skipped.
          </p>
          {connectBtn('Reconnect Google Drive')}
        </div>
      )}

      {(d.status === 'syncing' || d.status === 'done' || d.status === 'error') && (
        <div className="space-y-2">
          <p className="text-sm font-sans flex items-center gap-2">
            {d.status === 'syncing' ? <Loader2 size={16} className="animate-spin text-warm-olive" /> : <CheckCircle2 size={16} className="text-warm-olive" />}
            <span>
              Connected to <b>{d.account}</b>: {progress(d)}
              {d.status === 'syncing' && ', copying...'}
            </span>
          </p>
          {d.status === 'error' && <p className="text-xs font-sans text-red-500">Last try failed: {d.error}. Trying again in a minute.</p>}
        </div>
      )}

      {(d.status === 'done' || d.status === 'error' || d.freeing) && d.freeable > 0 && (
        <div className="space-y-2 p-4 rounded-btn bg-warm-cream">
          <p className="text-sm font-sans font-semibold">Free up Firebase space</p>
          <p className="text-xs font-sans text-warm-muted">
            {d.freeable} full {d.freeable === 1 ? 'photo or voice note is' : 'photos and voice notes are'} safely in Google Drive. Removing them from Firebase
            makes room on the free plan (1 GB) for more photos or your next wedding. Google Drive is checked again first, and only what it has is removed. Small
            previews and written messages stay here; the full versions are then only in Google Drive, so don't delete them there.
          </p>
          <ConfirmButton
            onConfirm={() => void d.freeUp()}
            confirmLabel={`Remove ${d.freeable} from Firebase?`}
            className={cn(smallBtn, 'bg-warm-olive text-on-primary')}
          >
            {d.freeing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Free up Firebase space
          </ConfirmButton>
        </div>
      )}

      {d.status !== 'off' && (
        <div className="flex flex-wrap gap-2 pt-4 border-t border-warm-olive/10">
          {d.folderLink && (
            <a href={d.folderLink} target="_blank" rel="noreferrer" className={cn(smallBtn, 'bg-warm-cream text-warm-olive')}>
              <ExternalLink size={14} /> Open folder
            </a>
          )}
          <ConfirmButton onConfirm={d.stop} confirmLabel="Stop copying?" className={cn(smallBtn, 'bg-warm-cream text-red-500 border border-red-200')}>
            Stop copying to Drive
          </ConfirmButton>
        </div>
      )}

      <p className="text-[11px] font-sans text-warm-muted">
        Copying runs while a couple's dashboard is open (on any device); anything missed is copied the next time. Everything is also kept here in the
        dashboard until you use Free up Firebase space.
      </p>
    </Card>
  );
}

/** Small status line at the top of the dashboard, so a pause is noticed. */
export function DriveBanner({ drive: d, onOpenSettings }: { drive: DriveSync; onOpenSettings: () => void }) {
  if (d.status === 'needs-access') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-card bg-warm-paper border border-warm-olive/20 font-sans text-sm">
        <span className="flex items-center gap-2">
          <HardDrive size={16} className="text-warm-olive" /> Copying to {d.account}'s Google Drive is paused.
        </span>
        <button onClick={() => void d.connect()} disabled={d.connecting} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
          {d.connecting ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Reconnect
        </button>
      </div>
    );
  }
  if (d.status === 'syncing' || d.status === 'error') {
    return (
      <button
        onClick={onOpenSettings}
        className="w-full flex items-center gap-2 p-3 rounded-card bg-warm-paper border border-warm-olive/10 font-sans text-xs text-warm-muted text-left"
      >
        {d.status === 'syncing' ? <Loader2 size={14} className="animate-spin text-warm-olive" /> : <HardDrive size={14} className="text-red-500" />}
        {d.status === 'syncing' ? `Copying to Google Drive: ${progress(d)}` : `Google Drive copy problem: ${d.error}`}
      </button>
    );
  }
  return null;
}

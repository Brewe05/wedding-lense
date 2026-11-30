import { useState } from 'react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Layers, Link2, LogOut, QrCode, Settings as SettingsIcon, Trash2 } from 'lucide-react';
import { db } from '../firebase';
import { DEFAULT_SETTINGS } from '../defaults';
import type { AppVersion, Settings } from '../types';
import type { DriveSync } from '../lib/useDriveSync';
import { reportError, toast } from '../lib/toast';
import { cn, guestUrl, uid } from '../lib/utils';
import { Card, ConfirmButton, inputClass, smallBtn, Toggle, useDraft } from './fields';
import { AdminsCard } from './AdminsCard';
import { DriveCard } from './DriveCard';

interface Props {
  appId: string;
  apps: AppVersion[];
  settings: Settings;
  userEmail: string;
  patchSettings: (fn: (s: Settings) => Settings) => void;
  onSwitchApp: (id: string) => void;
  onShowQR: () => void;
  onSignOut: () => void;
  drive: DriveSync;
}

export function SettingsTab({ appId, apps, settings, userEmail, patchSettings, onSwitchApp, onShowQR, onSignOut, drive }: Props) {
  const [newName, setNewName] = useState('');
  const [limit, setLimit] = useDraft(String(settings.photoLimit), (v) => {
    const n = parseInt(v, 10);
    if (n >= 1) patchSettings((s) => ({ ...s, photoLimit: Math.min(1000, n) }));
  });
  const link = guestUrl(appId);

  const createApp = async () => {
    const name = newName.trim();
    if (!name) return;
    const id = uid().slice(0, 10).toLowerCase();
    try {
      await setDoc(doc(db, 'apps', id), { name, createdAt: new Date().toISOString() });
      await setDoc(doc(db, `apps/${id}/settings/config`), DEFAULT_SETTINGS);
      setNewName('');
      onSwitchApp(id);
      toast(`Created "${name}" and switched to it`, 'success');
    } catch (err) {
      reportError(err, 'Could not create the wedding');
    }
  };

  const removeApp = (id: string) =>
    deleteDoc(doc(db, 'apps', id))
      .then(() => {
        if (id === appId) onSwitchApp('default');
      })
      .catch((err) => reportError(err, 'Could not remove the wedding'));

  return (
    <div className="space-y-8">
      <Card title="Guests" icon={<SettingsIcon size={20} />}>
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-sans font-semibold">Photos per guest</p>
            <p className="text-[11px] font-sans text-warm-muted">Like a disposable camera: each guest can take this many.</p>
          </div>
          <input
            type="number"
            min={1}
            max={1000}
            inputMode="numeric"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            className="w-24 p-3 rounded-btn bg-warm-cream text-center font-bold font-sans border border-warm-olive/10"
          />
        </div>
        <div className="pt-4 border-t border-warm-olive/10">
          <Toggle
            label="Guests can see each other's guestbook messages"
            description="When off, only you can see the guestbook messages (here in the dashboard)."
            checked={settings.guestbookPublic}
            onChange={(v) => patchSettings((s) => ({ ...s, guestbookPublic: v }))}
          />
        </div>
      </Card>

      <DriveCard drive={drive} />

      <AdminsCard userEmail={userEmail} />

      <Card title="Invite Link" icon={<Link2 size={20} />}>
        <div className="flex flex-wrap gap-2 items-center">
          <input readOnly value={link} className={cn(inputClass, 'flex-1 min-w-[200px] font-mono text-xs')} onFocus={(e) => e.target.select()} />
          <button onClick={onShowQR} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
            <QrCode size={14} /> QR code
          </button>
        </div>
        <p className="text-[11px] font-sans text-warm-muted">Print the QR code on table cards so guests can join with their phone camera.</p>
      </Card>

      <Card title="Separate Weddings / Events" icon={<Layers size={20} />}>
        <p className="text-xs font-sans text-warm-muted -mt-3">
          Each one has its own photos, messages, story and design, with its own invite link. Most couples only need the main one.
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="New event name (e.g. Rehearsal Dinner)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className={cn(inputClass, 'flex-1')}
          />
          <button onClick={createApp} disabled={!newName.trim()} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
            Create
          </button>
        </div>
        <div className="grid gap-2">
          {apps.map((a) => (
            <div key={a.id} className="flex justify-between items-center gap-3 p-4 rounded-btn bg-warm-cream">
              <div className="min-w-0">
                <p className="font-sans font-bold text-sm truncate">{a.name}</p>
                <p className="text-[10px] font-sans text-warm-muted">ID: {a.id}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  onClick={() => onSwitchApp(a.id)}
                  disabled={appId === a.id}
                  className={cn(
                    'px-3 py-1 rounded-lg text-[10px] font-sans font-bold uppercase tracking-widest',
                    appId === a.id ? 'bg-warm-olive text-on-primary' : 'bg-warm-paper text-warm-olive border border-warm-olive/20',
                  )}
                >
                  {appId === a.id ? 'Active' : 'Switch'}
                </button>
                {a.id !== 'default' && (
                  <ConfirmButton onConfirm={() => removeApp(a.id)} confirmLabel="Remove?" className="p-1 text-red-400 hover:bg-red-50 rounded-lg" title="Remove from list">
                    <Trash2 size={16} />
                  </ConfirmButton>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap justify-between items-center gap-4 text-xs font-sans text-warm-muted">
        <span>Signed in as {userEmail}</span>
        <button onClick={onSignOut} className={cn(smallBtn, 'bg-warm-cream text-warm-ink border border-warm-olive/10')}>
          <LogOut size={14} /> Sign out
        </button>
      </div>
    </div>
  );
}

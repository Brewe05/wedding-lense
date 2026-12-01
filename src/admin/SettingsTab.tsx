import { useState } from 'react';
import { collection, deleteDoc, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { bumpVersion } from '../lib/contentVersion';
import { Layers, Link2, LogOut, QrCode, Settings as SettingsIcon, Trash2 } from 'lucide-react';
import { db } from '../firebase';
import { DEFAULT_SETTINGS } from '../defaults';
import type { AppVersion, Settings } from '../types';
import type { DriveSync } from '../lib/useDriveSync';
import { reportError, toast } from '../lib/toast';
import { cn, guestUrl, uid } from '../lib/utils';
import { Card, ConfirmButton, inputClass, smallBtn, useDraft } from './fields';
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
  isOwner: boolean;
}

const EMAIL_RE = /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/;

export function SettingsTab({ appId, apps, settings, userEmail, patchSettings, onSwitchApp, onShowQR, onSignOut, drive, isOwner }: Props) {
  const [newName, setNewName] = useState('');
  const [newAdmin, setNewAdmin] = useState('');
  const newAdminEmail = newAdmin.trim().toLowerCase();
  const newAdminOk = !newAdminEmail || EMAIL_RE.test(newAdminEmail);
  const appName = apps.find((a) => a.id === appId)?.name ?? (appId === 'default' ? 'Main wedding' : appId);
  const [limit, setLimit] = useDraft(String(settings.photoLimit), (v) => {
    const n = parseInt(v, 10);
    if (n >= 1) patchSettings((s) => ({ ...s, photoLimit: Math.min(1000, n) }));
  });
  const link = guestUrl(appId);

  const createApp = async () => {
    const name = newName.trim();
    if (!name || !newAdminOk) return;
    const id = uid().slice(0, 10).toLowerCase();
    try {
      const now = new Date().toISOString();
      await setDoc(doc(db, 'apps', id), { name, createdAt: now });
      const batch = writeBatch(db);
      batch.set(doc(db, `apps/${id}/settings/config`), DEFAULT_SETTINGS);
      bumpVersion(batch, id, 'settings', 'stories');
      await batch.commit();
      if (newAdminEmail) {
        await setDoc(doc(db, `apps/${id}/admins/${newAdminEmail}`), { email: newAdminEmail, addedBy: userEmail.toLowerCase(), addedAt: now });
      }
      setNewName('');
      setNewAdmin('');
      onSwitchApp(id);
      toast(`Created "${name}" and switched to it${newAdminEmail ? `. ${newAdminEmail} can now sign in to manage it.` : ''}`, 'success');
    } catch (err) {
      reportError(err, 'Could not create the wedding');
    }
  };

  // Removing an event also removes its admins, so the couple loses access to it.
  const removeApp = async (id: string) => {
    try {
      const admins = await getDocs(collection(db, `apps/${id}/admins`));
      await Promise.all(admins.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, 'apps', id));
      if (id === appId) onSwitchApp('default');
    } catch (err) {
      reportError(err, 'Could not remove the wedding');
    }
  };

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
        <p className="pt-4 border-t border-warm-olive/10 text-[11px] font-sans text-warm-muted">
          Guestbook messages and voice notes are private: each guest only sees their own, and only the admins of this event see them all
          (Messages tab).
        </p>
      </Card>

      <DriveCard drive={drive} />

      <AdminsCard appId={appId} appName={appName} userEmail={userEmail} isOwner={isOwner} />

      <Card title="Invite Link" icon={<Link2 size={20} />}>
        <div className="flex flex-wrap gap-2 items-center">
          <input readOnly value={link} className={cn(inputClass, 'flex-1 min-w-[200px] font-mono text-xs')} onFocus={(e) => e.target.select()} />
          <button onClick={onShowQR} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
            <QrCode size={14} /> QR code
          </button>
        </div>
        <p className="text-[11px] font-sans text-warm-muted">Print the QR code on table cards so guests can join with their phone camera.</p>
      </Card>

      {(isOwner || apps.length > 1) && (
      <Card title={isOwner ? 'Weddings / Events' : 'Your Events'} icon={<Layers size={20} />}>
        <p className="text-xs font-sans text-warm-muted -mt-3">
          {isOwner
            ? "Each event has its own photos, messages, story, design, Google Drive and invite link. Only you (the owners) can see this list. Add the couple's Google email so they can sign in and manage their own event."
            : 'You are an admin of these events. Switch to edit another one.'}
        </p>
        {isOwner && (
          <div className="space-y-2">
            <input
              type="text"
              placeholder="New event name (e.g. Sarah & Tom's Wedding)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={inputClass}
            />
            <div className="flex flex-wrap gap-2">
              <input
                type="email"
                inputMode="email"
                placeholder="Couple's Google email (optional, can add later)"
                value={newAdmin}
                onChange={(e) => setNewAdmin(e.target.value)}
                className={cn(inputClass, 'flex-1 min-w-[220px]')}
              />
              <button onClick={createApp} disabled={!newName.trim() || !newAdminOk} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
                Create event
              </button>
            </div>
            {!newAdminOk && <p className="text-[11px] font-sans text-red-500">Type a full email address.</p>}
          </div>
        )}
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
                {isOwner && a.id !== 'default' && (
                  <ConfirmButton onConfirm={() => removeApp(a.id)} confirmLabel="Remove?" className="p-1 text-red-400 hover:bg-red-50 rounded-lg" title="Remove from list">
                    <Trash2 size={16} />
                  </ConfirmButton>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
      )}

      <div className="flex flex-wrap justify-between items-center gap-4 text-xs font-sans text-warm-muted">
        <span>Signed in as {userEmail}</span>
        <button onClick={onSignOut} className={cn(smallBtn, 'bg-warm-cream text-warm-ink border border-warm-olive/10')}>
          <LogOut size={14} /> Sign out
        </button>
      </div>
    </div>
  );
}

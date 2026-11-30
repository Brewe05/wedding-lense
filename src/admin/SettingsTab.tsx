import { useState } from 'react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Check, Copy, ExternalLink, HardDrive, Layers, Link2, Loader2, LogOut, QrCode, Settings as SettingsIcon, Trash2 } from 'lucide-react';
import driveScript from '../../google-drive/Code.gs?raw';
import { db } from '../firebase';
import { DEFAULT_SETTINGS } from '../defaults';
import type { AppVersion, DriveSettings, Settings } from '../types';
import { callDrive } from '../lib/drive';
import { reportError, toast } from '../lib/toast';
import { cn, guestUrl, uid } from '../lib/utils';
import { Card, ConfirmButton, inputClass, smallBtn, Toggle, useDraft } from './fields';
import { AdminsCard } from './AdminsCard';

interface Props {
  appId: string;
  apps: AppVersion[];
  settings: Settings;
  userEmail: string;
  patchSettings: (fn: (s: Settings) => Settings) => void;
  onSwitchApp: (id: string) => void;
  onShowQR: () => void;
  onSignOut: () => void;
}

export function SettingsTab({ appId, apps, settings, userEmail, patchSettings, onSwitchApp, onShowQR, onSignOut }: Props) {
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

      <AdminsCard userEmail={userEmail} />

      <DriveCard settings={settings} patchSettings={patchSettings} />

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

function DriveCard({ settings, patchSettings }: { settings: Settings; patchSettings: (fn: (s: Settings) => Settings) => void }) {
  const d = settings.drive;
  const setDrive = (patch: Partial<DriveSettings>) => patchSettings((s) => ({ ...s, drive: { ...s.drive, ...patch } }));
  const [url, setUrl] = useDraft(d.url, (v) => setDrive({ url: v.trim() }));
  const [testing, setTesting] = useState(false);
  const [folder, setFolder] = useState<{ name: string; url: string } | null>(null);

  const copyScript = async () => {
    let key = d.key;
    if (!key) {
      key = uid().slice(0, 16);
      setDrive({ key });
    }
    const code = driveScript.replace("var SECRET_KEY = 'change-me';", `var SECRET_KEY = '${key}';`);
    try {
      await navigator.clipboard.writeText(code);
      toast('Script copied (with your secret key inside). Paste it into script.google.com.', 'success');
    } catch {
      toast('Could not copy automatically. The script is in the google-drive folder of the project.', 'error');
    }
  };

  const test = async () => {
    setTesting(true);
    setFolder(null);
    try {
      const res = await callDrive(url, { action: 'ping', key: d.key }, 30_000);
      setFolder({ name: res.folder ?? 'Wedding Lens Photos', url: res.url ?? '' });
      toast('Connected to Google Drive!', 'success');
    } catch (err) {
      toast(`Google Drive test failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setTesting(false);
    }
  };

  const urlLooksRight = /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url.trim());
  const steps = [
    <>Press <b>Copy setup script</b> below.</>,
    <>
      Open{' '}
      <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer" className="underline text-warm-olive">
        script.google.com
      </a>{' '}
      (signed in with the Google account whose Drive should get the photos). Delete what is in the editor and paste.
    </>,
    <>Click <b>Deploy → New deployment</b>, pick type <b>Web app</b>, set <b>Execute as: Me</b> and <b>Who has access: Anyone</b>, then <b>Deploy</b> and allow the permissions.</>,
    <>Copy the <b>Web app URL</b> (ends with <code>/exec</code>), paste it below and press <b>Test connection</b>.</>,
    <>Switch on <b>Copy new photos to Google Drive</b>.</>,
  ];

  return (
    <Card title="Google Drive" icon={<HardDrive size={20} />}>
      <p className="text-xs font-sans text-warm-muted -mt-3">
        Every photo guests take is also saved (already compressed) into a <b>Wedding Lens Photos</b> folder in your Google Drive. Free, no
        API keys. Photos stay in the dashboard too, as a backup.
      </p>
      <ol className="space-y-2 text-sm font-sans list-decimal pl-5">
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button onClick={copyScript} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
          <Copy size={14} /> Copy setup script
        </button>
      </div>
      <label className="space-y-2 block">
        <span className="text-[11px] uppercase tracking-widest font-sans font-bold text-warm-muted">Web app URL</span>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://script.google.com/macros/s/.../exec"
          className={cn(inputClass, 'font-mono text-xs')}
        />
        {url && !urlLooksRight && <span className="block text-[11px] font-sans text-red-500">This should start with https://script.google.com/macros/s/ and end with /exec</span>}
      </label>
      <p className="text-[11px] font-sans text-warm-muted">
        Secret key: <code className="font-mono">{d.key || '(created when you copy the script)'}</code>. It is already inside the copied script, so there is
        nothing to type.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={test} disabled={!urlLooksRight || !d.key || testing} className={cn(smallBtn, 'bg-warm-cream text-warm-olive border border-warm-olive/20')}>
          {testing ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Test connection
        </button>
        {folder?.url && (
          <a href={folder.url} target="_blank" rel="noreferrer" className={cn(smallBtn, 'bg-warm-cream text-warm-olive')}>
            <ExternalLink size={14} /> Open "{folder.name}"
          </a>
        )}
      </div>
      <div className="pt-4 border-t border-warm-olive/10">
        <Toggle
          label="Copy new photos to Google Drive"
          description="Phones without signal keep the photo and send it later. Use Photos → Copy missing to Drive to fill any gaps."
          checked={d.enabled}
          onChange={(v) => {
            if (v && (!urlLooksRight || !d.key)) {
              toast('Paste the Web app URL (and copy the script) first.', 'info');
              return;
            }
            setDrive({ enabled: v });
          }}
        />
      </div>
    </Card>
  );
}

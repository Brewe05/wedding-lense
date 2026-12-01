import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { BookHeart, Image as ImageIcon, MessageSquare, Palette, Settings as SettingsIcon, Type } from 'lucide-react';
import type { AppVersion, Guest, GuestbookEntry, Photo, Settings, Story, View } from '../types';
import { cn, store } from '../lib/utils';
import type { DriveSync } from '../lib/useDriveSync';
import type { StorageUsage } from '../lib/useStorageUsage';
import type { RemovalPhase } from '../lib/useWeddingRemoval';
import { StorageCard } from './StorageCard';
import { DriveBanner } from './DriveCard';
import { DesignTab } from './DesignTab';
import { MessagesTab } from './MessagesTab';
import { PhotosTab } from './PhotosTab';
import { SettingsTab } from './SettingsTab';
import { StoryTab } from './StoryTab';
import { TextTab } from './TextTab';

export interface AdminProps {
  appId: string;
  apps: AppVersion[];
  settings: Settings;
  stories: Story[];
  photos: Photo[];
  guests: Guest[];
  guestbook: GuestbookEntry[];
  userEmail: string;
  editMode: boolean;
  patchSettings: (fn: (s: Settings) => Settings) => void;
  onSetEditMode: (v: boolean) => void;
  onSwitchApp: (id: string) => void;
  onNavigate: (v: View) => void;
  onShowQR: () => void;
  onSignOut: () => void;
  drive: DriveSync;
  storage: StorageUsage;
  removalPhase: RemovalPhase;
  /** Owners manage events and each event's admins; event admins only see their own event. */
  isOwner: boolean;
}

type Tab = 'design' | 'text' | 'story' | 'photos' | 'messages' | 'settings';

export default function AdminDashboard(props: AdminProps) {
  const [tab, setTabState] = useState<Tab>(() => store.get<Tab>('wl:adminTab', 'design'));
  const setTab = (t: Tab) => {
    setTabState(t);
    store.set('wl:adminTab', t);
  };
  const appName = props.apps.find((a) => a.id === props.appId)?.name ?? props.appId;

  const tabs: { id: Tab; label: string; icon: ReactNode; badge?: number }[] = [
    { id: 'design', label: 'Design', icon: <Palette size={16} /> },
    { id: 'text', label: 'Text', icon: <Type size={16} /> },
    { id: 'story', label: 'Story', icon: <BookHeart size={16} />, badge: props.stories.length },
    { id: 'photos', label: 'Photos', icon: <ImageIcon size={16} />, badge: props.photos.length },
    { id: 'messages', label: 'Messages', icon: <MessageSquare size={16} />, badge: props.guestbook.length },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon size={16} /> },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-8 pb-12">
      <div className="space-y-1">
        <h2 className="text-4xl font-serif italic text-warm-olive">Dashboard</h2>
        <p className="text-[11px] uppercase tracking-widest font-sans font-bold text-warm-muted">Editing: {appName}</p>
      </div>

      {props.removalPhase !== 'none' && (
        <div className="p-4 rounded-card bg-red-50 border border-red-200 font-sans text-sm space-y-1 text-red-800">
          <p className="font-bold">This wedding is being removed by the owner.</p>
          {props.removalPhase === 'waiting-drive' && (
            <p className="text-xs">
              First everything is copied to {props.settings.drive.account}'s Google Drive. Sign in as {props.settings.drive.account} and connect Google
              Drive (Settings → Google Drive) on this dashboard to continue. Nothing is deleted before that.
            </p>
          )}
          {props.removalPhase === 'copying' && (
            <p className="text-xs">
              Copying everything to Google Drive ({props.drive.copied} of {props.drive.total}). Keep this page open: once Google Drive has it all, the
              wedding is deleted from the app.
            </p>
          )}
          {props.removalPhase === 'deleting' && <p className="text-xs">Everything is in Google Drive. Deleting the wedding from the app...</p>}
        </div>
      )}

      <DriveBanner drive={props.drive} onOpenSettings={() => setTab('settings')} />
      <StorageCard
        usage={props.storage}
        drive={props.drive}
        appId={props.appId}
        apps={props.apps}
        isOwner={props.isOwner}
        onOpenSettings={() => setTab('settings')}
      />

      <div className="sticky top-[76px] z-30 -mx-2 px-2 py-2 bg-warm-cream/90 backdrop-blur-md overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex gap-2 w-max">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-full text-xs font-sans font-bold uppercase tracking-widest transition-all whitespace-nowrap',
                tab === t.id ? 'bg-warm-olive text-on-primary shadow' : 'bg-warm-paper text-warm-muted hover:text-warm-olive',
              )}
            >
              {t.icon} {t.label}
              {!!t.badge && <span className="opacity-70">{t.badge}</span>}
            </button>
          ))}
        </div>
      </div>

      {tab === 'design' && (
        <DesignTab
          settings={props.settings}
          patchSettings={props.patchSettings}
          editMode={props.editMode}
          onSetEditMode={props.onSetEditMode}
          onNavigate={props.onNavigate}
        />
      )}
      {tab === 'text' && <TextTab settings={props.settings} patchSettings={props.patchSettings} />}
      {tab === 'story' && <StoryTab appId={props.appId} stories={props.stories} />}
      {tab === 'photos' && <PhotosTab appId={props.appId} photos={props.photos} />}
      {tab === 'messages' && <MessagesTab appId={props.appId} guests={props.guests} entries={props.guestbook} />}
      {tab === 'settings' && (
        <SettingsTab
          appId={props.appId}
          apps={props.apps}
          settings={props.settings}
          userEmail={props.userEmail}
          patchSettings={props.patchSettings}
          onSwitchApp={props.onSwitchApp}
          onShowQR={props.onShowQR}
          onSignOut={props.onSignOut}
          drive={props.drive}
          isOwner={props.isOwner}
        />
      )}
    </motion.div>
  );
}

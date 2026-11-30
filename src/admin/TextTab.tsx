import type React from 'react';
import { BookHeart, Camera, Home, MessageSquare, Navigation, QrCode, RotateCcw, Sparkles, Type } from 'lucide-react';
import { DEFAULT_CHALLENGES, DEFAULT_CONTENT } from '../defaults';
import type { ContentSettings, Settings } from '../types';
import { cn } from '../lib/utils';
import { Card, ConfirmButton, smallBtn, TextField, Toggle } from './fields';

interface Props {
  settings: Settings;
  patchSettings: (fn: (s: Settings) => Settings) => void;
}

type Field = [keyof ContentSettings, string, boolean?];

const groups: { title: string; icon: React.ReactNode; fields: Field[] }[] = [
  {
    title: 'General',
    icon: <Type size={20} />,
    fields: [
      ['siteTitle', 'App name (top of every page)'],
      ['coupleNames', 'Couple names (e.g. Anna & Ben)'],
      ['weddingDate', 'Wedding date (e.g. 14 February 2027)'],
      ['footerText', 'Footer text'],
    ],
  },
  {
    title: 'Home Page',
    icon: <Home size={20} />,
    fields: [
      ['landingTitle', 'Big heading'],
      ['landingSubtitle', 'Welcome text', true],
      ['nameLabel', 'Name label'],
      ['namePlaceholder', 'Name hint'],
      ['noteLabel', 'Note label'],
      ['notePlaceholder', 'Note hint'],
      ['startButton', 'Start button'],
    ],
  },
  {
    title: 'Menu Labels',
    icon: <Navigation size={20} />,
    fields: [
      ['navHome', 'Home'],
      ['navStory', 'Our Story'],
      ['navCamera', 'Camera'],
      ['navGuestbook', 'Guestbook'],
    ],
  },
  {
    title: 'Camera Page',
    icon: <Camera size={20} />,
    fields: [
      ['cameraTitle', 'Heading'],
      ['challengeLabel', 'Challenge label'],
      ['outOfFilmMessage', 'Message when a guest has used all photos', true],
      ['confirmPhotoText', 'Question shown over a photo before it is uploaded'],
      ['uploadPhotoLabel', 'Upload button'],
      ['retakePhotoLabel', 'Retake button'],
    ],
  },
  {
    title: 'Guestbook Page',
    icon: <MessageSquare size={20} />,
    fields: [
      ['guestbookTitle', 'Heading'],
      ['guestbookSubtitle', 'Intro text', true],
    ],
  },
  {
    title: 'Story Page',
    icon: <BookHeart size={20} />,
    fields: [
      ['galleryTitle', 'Heading'],
      ['galleryEmpty', 'Text shown before any story is added'],
    ],
  },
  {
    title: 'Pop-ups',
    icon: <QrCode size={20} />,
    fields: [
      ['welcomeTitle', 'First-visit welcome heading'],
      ['welcomeText', 'First-visit welcome text', true],
      ['qrTitle', 'QR code heading'],
      ['qrText', 'QR code text'],
    ],
  },
];

export function TextTab({ settings, patchSettings }: Props) {
  const c = settings.content;
  const setContent = (patch: Partial<ContentSettings>) => patchSettings((s) => ({ ...s, content: { ...s.content, ...patch } }));

  return (
    <div className="space-y-8">
      <div className="grid lg:grid-cols-2 gap-8">
        {groups.map((g) => (
          <Card key={g.title} title={g.title} icon={g.icon}>
            <div className="space-y-4">
              {g.fields.map(([key, label, multiline]) => (
                <TextField
                  key={key}
                  label={label}
                  multiline={multiline}
                  value={c[key] as string}
                  onChange={(v) => setContent({ [key]: v })}
                />
              ))}
            </div>
          </Card>
        ))}
      </div>

      <Card
        title="Photo Challenges"
        icon={<Sparkles size={20} />}
        actions={
          <button onClick={() => setContent({ challenges: DEFAULT_CHALLENGES })} className={cn(smallBtn, 'bg-warm-cream text-warm-muted')}>
            <RotateCcw size={12} /> Use suggestions
          </button>
        }
      >
        <Toggle
          label="Show a photo challenge on the camera page"
          description="A random challenge is picked for each photo. Guests can shuffle to a new one."
          checked={settings.showChallenges}
          onChange={(v) => patchSettings((s) => ({ ...s, showChallenges: v }))}
        />
        <TextField
          label={`Challenges, one per line (${c.challenges.filter((x) => x.trim()).length})`}
          multiline
          rows={10}
          value={c.challenges.join('\n')}
          onChange={(v) => setContent({ challenges: v.split('\n') })}
        />
      </Card>

      <div className="flex justify-end">
        <ConfirmButton
          onConfirm={() => patchSettings((s) => ({ ...s, content: { ...DEFAULT_CONTENT } }))}
          confirmLabel="Tap again to reset all text"
          className={cn(smallBtn, 'bg-warm-cream text-red-500 border border-red-200')}
        >
          <RotateCcw size={14} /> Reset all text to defaults
        </ConfirmButton>
      </div>
    </div>
  );
}

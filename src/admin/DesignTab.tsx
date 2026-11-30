import { useRef, useState } from 'react';
import { Code2, Edit3, Image as ImageIcon, LayoutTemplate, Loader2, Moon, Palette, RotateCcw, Sun, Type, Upload } from 'lucide-react';
import { BACKGROUND_PRESETS, DEFAULT_THEME, FONTS, THEME_PRESETS } from '../defaults';
import type { FontKey, Settings, ThemeSettings, View } from '../types';
import { fileToDataUrl } from '../lib/media';
import { reportError } from '../lib/toast';
import { cn } from '../lib/utils';
import { Card, ColorField, ConfirmButton, RangeField, SelectField, smallBtn, TextField, useDraft } from './fields';

interface Props {
  settings: Settings;
  patchSettings: (fn: (s: Settings) => Settings) => void;
  editMode: boolean;
  onSetEditMode: (v: boolean) => void;
  onNavigate: (v: View) => void;
}

const fontOptions = (Object.keys(FONTS) as FontKey[]).map((k) => ({ value: k, label: FONTS[k].label }));
const hours = Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${String(h).padStart(2, '0')}:00` }));

export function DesignTab({ settings, patchSettings, editMode, onSetEditMode, onNavigate }: Props) {
  const t = settings.theme;
  const setTheme = (patch: Partial<ThemeSettings>) => patchSettings((s) => ({ ...s, theme: { ...s.theme, ...patch } }));
  const [bgUploading, setBgUploading] = useState(false);
  const bgFile = useRef<HTMLInputElement>(null);
  const [css, setCss] = useDraft(t.customCss, (v) => setTheme({ customCss: v }), 800);
  const [bgUrl, setBgUrl] = useDraft(t.backgroundImageUrl.startsWith('data:') ? '' : t.backgroundImageUrl, (v) =>
    setTheme({ backgroundImageUrl: v.trim() }),
  );

  const uploadBackground = async (file?: File) => {
    if (!file) return;
    setBgUploading(true);
    try {
      setTheme({ backgroundImageUrl: await fileToDataUrl(file, 1600) });
    } catch (err) {
      reportError(err, 'Could not use that picture');
    } finally {
      setBgUploading(false);
      if (bgFile.current) bgFile.current.value = '';
    }
  };

  const palette = (night: boolean) => {
    const p = night ? 'dark' : '';
    const key = (name: string) => (night ? `${p}${name[0].toUpperCase()}${name.slice(1)}` : name) as keyof ThemeSettings;
    const fields: [string, string][] = [
      ['primaryColor', 'Accent / buttons'],
      ['buttonTextColor', 'Button text'],
      ['backgroundColor', 'Page background'],
      ['cardColor', 'Cards & boxes'],
      ['textColor', 'Main text'],
      ['mutedColor', 'Soft text'],
    ];
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {fields.map(([name, label]) => (
          <ColorField key={name} label={label} value={t[key(name)] as string} onChange={(v) => setTheme({ [key(name)]: v })} />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <Card title="Quick Looks" icon={<Palette size={20} />}>
        <p className="text-xs font-sans text-warm-muted -mt-3">One tap sets day + night colours and fonts. You can fine-tune everything below.</p>
        <div className="flex flex-wrap gap-3">
          {THEME_PRESETS.map((p) => (
            <button
              key={p.name}
              onClick={() => setTheme(p.theme)}
              className="flex items-center gap-2 pl-2 pr-4 py-2 rounded-full border border-warm-olive/20 hover:border-warm-olive bg-warm-cream text-xs font-sans font-semibold"
            >
              <span className="flex -space-x-1">
                {[p.theme.primaryColor, p.theme.backgroundColor, p.theme.darkBackgroundColor].map((c, i) => (
                  <span key={i} className="w-5 h-5 rounded-full border border-black/10" style={{ background: c }} />
                ))}
              </span>
              {p.name}
            </button>
          ))}
        </div>
      </Card>

      <Card title="Colours" icon={<Sun size={20} />}>
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-widest font-sans font-bold text-warm-muted">When to use the night colours</p>
          <div className="flex flex-wrap bg-warm-cream p-1 rounded-btn w-fit gap-1">
            {(
              [
                ['auto', 'Automatic (by time)'],
                ['day', 'Always day'],
                ['night', 'Always night'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                onClick={() => setTheme({ themeMode: mode })}
                className={cn(
                  'px-4 py-2 rounded-btn text-xs font-sans font-bold transition-all',
                  t.themeMode === mode ? 'bg-warm-paper shadow-sm text-warm-olive' : 'text-warm-muted',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {t.themeMode === 'auto' && (
            <div className="grid grid-cols-2 gap-4 max-w-sm">
              <SelectField label="Night starts" value={t.nightStartHour} options={hours} onChange={(v) => setTheme({ nightStartHour: v })} />
              <SelectField label="Night ends" value={t.nightEndHour} options={hours} onChange={(v) => setTheme({ nightEndHour: v })} />
            </div>
          )}
        </div>

        <div className="space-y-3 pt-4 border-t border-warm-olive/10">
          <h4 className="text-sm font-sans font-bold flex items-center gap-2">
            <Sun size={14} /> Day colours
          </h4>
          {palette(false)}
        </div>
        <div className="space-y-3 pt-4 border-t border-warm-olive/10">
          <h4 className="text-sm font-sans font-bold flex items-center gap-2">
            <Moon size={14} /> Night colours
          </h4>
          {palette(true)}
        </div>
      </Card>

      <Card title="Fonts & Shape" icon={<Type size={20} />}>
        <div className="grid sm:grid-cols-2 gap-6">
          <SelectField label="Heading font" value={t.fontStyle} options={fontOptions} onChange={(v) => setTheme({ fontStyle: v })} />
          <SelectField label="Body text font" value={t.bodyFont} options={fontOptions} onChange={(v) => setTheme({ bodyFont: v })} />
          <SelectField
            label="Heading underline"
            value={t.headingUnderline}
            options={[
              { value: 'none', label: 'None' },
              { value: 'fancy', label: 'Fancy line' },
              { value: 'double', label: 'Double line' },
              { value: 'wave', label: 'Wavy line' },
            ]}
            onChange={(v) => setTheme({ headingUnderline: v })}
          />
          <div />
          <RangeField label="Text size" value={t.baseFontSize} min={13} max={20} format={(v) => `${v}px`} onChange={(v) => setTheme({ baseFontSize: v })} />
          <RangeField label="Corner roundness" value={t.cornerRadius} min={0} max={48} format={(v) => `${v}px`} onChange={(v) => setTheme({ cornerRadius: v })} />
        </div>
        <div className="p-6 rounded-card bg-warm-cream text-center space-y-2">
          <p className="text-3xl font-serif italic text-warm-olive">{settings.content.landingTitle}</p>
          <p className="text-sm">Preview of your body text and colours.</p>
          <span className="inline-block mt-2 px-6 py-3 rounded-btn bg-warm-olive text-on-primary text-xs font-sans font-bold uppercase tracking-widest">
            Button
          </span>
        </div>
      </Card>

      <Card title="Background Picture" icon={<ImageIcon size={20} />}>
        <div className="grid md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <TextField label="Picture link (URL)" value={bgUrl} onChange={setBgUrl} placeholder="https://..." />
            <input ref={bgFile} type="file" accept="image/*" className="hidden" onChange={(e) => uploadBackground(e.target.files?.[0])} />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => bgFile.current?.click()} disabled={bgUploading} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
                {bgUploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload your own
              </button>
              <button onClick={() => setTheme({ backgroundImageUrl: '' })} className={cn(smallBtn, 'bg-warm-cream text-red-500')}>
                Remove
              </button>
            </div>
            <RangeField label="Blur" value={t.backgroundBlur} min={0} max={20} format={(v) => `${v}px`} onChange={(v) => setTheme({ backgroundBlur: v })} />
            <RangeField
              label="Visibility"
              value={t.backgroundOpacity}
              min={0.05}
              max={1}
              step={0.05}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => setTheme({ backgroundOpacity: v })}
            />
            <RangeField
              label="Soften behind text"
              value={t.backgroundVeil}
              min={0}
              max={0.9}
              step={0.05}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => setTheme({ backgroundVeil: v })}
            />
          </div>
          <div className="space-y-3">
            <span className="text-[11px] uppercase tracking-widest font-sans font-bold text-warm-muted">Presets</span>
            <div className="grid grid-cols-3 gap-2">
              {BACKGROUND_PRESETS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => setTheme({ backgroundImageUrl: p.url })}
                  title={p.name}
                  className={cn(
                    'aspect-square rounded-btn overflow-hidden border-4 transition-all',
                    t.backgroundImageUrl === p.url ? 'border-warm-olive' : 'border-transparent opacity-80 hover:opacity-100',
                  )}
                >
                  <img src={p.url.replace('w=1600', 'w=300')} alt={p.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </button>
              ))}
              {t.backgroundImageUrl && !BACKGROUND_PRESETS.some((p) => p.url === t.backgroundImageUrl) && (
                <div className="aspect-square rounded-btn overflow-hidden border-4 border-warm-olive">
                  <img src={t.backgroundImageUrl} alt="Current" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Card title="Layout" icon={<LayoutTemplate size={20} />}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-sans font-semibold">Story page style</p>
              <p className="text-[11px] font-sans text-warm-muted">How "Our Story" is shown to guests.</p>
            </div>
            <div className="flex bg-warm-cream p-1 rounded-btn">
              {(['list', 'slideshow'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => patchSettings((x) => ({ ...x, galleryStyle: s }))}
                  className={cn(
                    'px-4 py-2 rounded-btn text-xs font-sans font-bold capitalize transition-all',
                    settings.galleryStyle === s ? 'bg-warm-paper shadow-sm text-warm-olive' : 'text-warm-muted',
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          {settings.galleryStyle === 'slideshow' && (
            <RangeField
              label="Seconds per slide"
              value={settings.slideshowSeconds}
              min={2}
              max={20}
              format={(v) => `${v}s`}
              onChange={(v) => patchSettings((x) => ({ ...x, slideshowSeconds: v }))}
            />
          )}
        </div>

        <div className="pt-4 border-t border-warm-olive/10 space-y-3">
          <p className="text-sm font-sans font-semibold">Move, rotate and resize page elements</p>
          <p className="text-[11px] font-sans text-warm-muted">
            Turn on Visual Edit Mode, then open the Home, Camera, Guestbook or Story page and drag any block with a dashed outline. Use
            the small buttons above a block to rotate, resize or reset it. Moves are offsets from the normal position, so check the
            result on a phone too.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                onSetEditMode(!editMode);
                if (!editMode) onNavigate('landing');
              }}
              className={cn(smallBtn, editMode ? 'bg-warm-olive text-on-primary' : 'bg-warm-olive/10 text-warm-olive')}
            >
              <Edit3 size={14} /> {editMode ? 'Exit Visual Edit Mode' : 'Start Visual Edit Mode'}
            </button>
            <ConfirmButton
              onConfirm={() => patchSettings((x) => ({ ...x, layout: {} }))}
              className={cn(smallBtn, 'bg-warm-cream text-warm-muted border border-warm-olive/10')}
            >
              <RotateCcw size={14} /> Reset all positions
            </ConfirmButton>
          </div>
        </div>
      </Card>

      <Card title="Custom CSS (advanced)" icon={<Code2 size={20} />}>
        <TextField
          label="Extra styles"
          multiline
          mono
          rows={8}
          value={css}
          onChange={setCss}
          placeholder={'/* Example */\nh2 { letter-spacing: 0.05em; }\nheader { box-shadow: 0 2px 20px #0001; }'}
          hint="Applied to every page for every guest. Useful for anything the controls above don't cover. Clear it if something looks broken."
        />
      </Card>

      <div className="flex justify-end">
        <ConfirmButton
          onConfirm={() => patchSettings((s) => ({ ...s, theme: { ...DEFAULT_THEME } }))}
          confirmLabel="Tap again to reset the design"
          className={cn(smallBtn, 'bg-warm-cream text-red-500 border border-red-200')}
        >
          <RotateCcw size={14} /> Reset design to defaults
        </ConfirmButton>
      </div>
    </div>
  );
}

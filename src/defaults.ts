import type { ContentSettings, FontKey, Settings, ThemeSettings } from './types';

/**
 * Owners: admins of every event, the only ones who can create/remove events
 * and add/remove each event's admins. They can never be removed.
 * Event admins (the couples) are stored in apps/{appId}/admins/{email}.
 * Keep this list in sync with isOwner() in firestore.rules.
 */
export const ADMIN_EMAILS = ['brentwelsford@gmail.com'];

export function isOwnerEmail(email: string | null | undefined): boolean {
  return !!email && ADMIN_EMAILS.includes(email.toLowerCase());
}

/** Firestore documents are limited to 1 MiB; keep stored images/audio below this. */
export const MAX_DATA_URL_CHARS = 950_000;
export const MAX_VOICE_SECONDS = 60;

export const FONTS: Record<FontKey, { label: string; css: string }> = {
  classic: { label: 'Cormorant Garamond (classic serif)', css: '"Cormorant Garamond", Georgia, serif' },
  modern: { label: 'Playfair Display (modern serif)', css: '"Playfair Display", Georgia, serif' },
  baskerville: { label: 'Libre Baskerville (book serif)', css: '"Libre Baskerville", Georgia, serif' },
  script: { label: 'Dancing Script (handwritten)', css: '"Dancing Script", cursive' },
  calligraphy: { label: 'Great Vibes (calligraphy)', css: '"Great Vibes", cursive' },
  minimal: { label: 'Inter (clean sans)', css: '"Inter", system-ui, sans-serif' },
  montserrat: { label: 'Montserrat (geometric sans)', css: '"Montserrat", system-ui, sans-serif' },
};

export const DEFAULT_THEME: ThemeSettings = {
  primaryColor: '#5A5A40',
  backgroundColor: '#f5f5f0',
  cardColor: '#ffffff',
  textColor: '#1a1a1a',
  mutedColor: '#6b6b60',
  buttonTextColor: '#ffffff',

  darkPrimaryColor: '#c9c99a',
  darkBackgroundColor: '#161613',
  darkCardColor: '#24241f',
  darkTextColor: '#f5f5f0',
  darkMutedColor: '#a8a89a',
  darkButtonTextColor: '#161613',

  themeMode: 'auto',
  nightStartHour: 18,
  nightEndHour: 6,

  fontStyle: 'classic',
  bodyFont: 'baskerville',
  baseFontSize: 16,
  cornerRadius: 32,
  headingUnderline: 'fancy',

  backgroundImageUrl: '',
  backgroundBlur: 0,
  backgroundOpacity: 1,
  backgroundVeil: 0.4,

  customCss: '',
};

export const DEFAULT_CHALLENGES = [
  'Capture the couple laughing together',
  'Find the most colourful outfit in the room',
  'Take a selfie with someone you just met',
  'Photograph the best dance move of the night',
  'Capture a tender moment between family members',
  'Snap the prettiest flower arrangement',
  'Find the guest who travelled the furthest',
  'Capture a toast mid-cheers',
  'Photograph the cake before it gets cut',
  'Get a group photo of your whole table',
  'Capture someone wiping away a happy tear',
  'Find the best dressed child at the wedding',
  'Photograph the rings',
  'Capture the first dance from your seat',
  'Take a photo of the oldest and youngest guests together',
  'Snap the bride or groom when they are not looking',
  'Find a detail that the couple chose themselves',
  'Capture the sunset (or the moon!)',
  'Take a photo of the happiest person on the dance floor',
  'Capture a candid moment of joy',
];

export const DEFAULT_CONTENT: ContentSettings = {
  siteTitle: 'The Wedding Lens',
  coupleNames: '',
  weddingDate: '',
  footerText: 'Made with love for our special day',

  landingTitle: 'Capture the Love',
  landingSubtitle:
    'Welcome to our wedding! Help us remember every moment by taking photos and leaving a message.',
  nameLabel: 'Your Name',
  namePlaceholder: 'How should we call you?',
  noteLabel: 'A Note for the Couple',
  notePlaceholder: 'Write a small wedding letter...',
  startButton: 'Start Capturing',

  navHome: 'Home',
  navStory: 'Our Story',
  navCamera: 'Camera',
  navGuestbook: 'Guestbook',

  cameraTitle: 'Lens',
  challengeLabel: 'Challenge',
  outOfFilmMessage: "You've used all your film! Thank you for sharing these moments.",
  confirmPhotoText: 'Happy with this one? Upload it to the couple.',
  uploadPhotoLabel: 'Upload',
  retakePhotoLabel: 'Retake',

  guestbookTitle: 'Voice Guestbook',
  guestbookSubtitle: 'Leave a voice note or a written message for the couple.',

  galleryTitle: 'Our Journey',
  galleryEmpty: 'The story is just beginning...',

  welcomeTitle: 'Welcome to the Wedding',
  welcomeText: 'Capture and share the most beautiful moments of our special day.',

  qrTitle: 'Invite Guests',
  qrText: 'Scan this code to join the wedding lens!',

  challenges: DEFAULT_CHALLENGES,
};

export const DEFAULT_SETTINGS: Settings = {
  photoLimit: 10,
  showChallenges: true,
  galleryStyle: 'list',
  slideshowSeconds: 6,
  theme: DEFAULT_THEME,
  content: DEFAULT_CONTENT,
  layout: {},
  layoutVersion: 2,
  drive: { enabled: false, account: '' },
};

/** Ready-made looks the admin can apply with one tap (colours + fonts only). */
export const THEME_PRESETS: { name: string; theme: Partial<ThemeSettings> }[] = [
  {
    name: 'Sage & Olive',
    theme: {
      primaryColor: '#5A5A40', backgroundColor: '#f5f5f0', cardColor: '#ffffff', textColor: '#1a1a1a', mutedColor: '#6b6b60', buttonTextColor: '#ffffff',
      darkPrimaryColor: '#c9c99a', darkBackgroundColor: '#161613', darkCardColor: '#24241f', darkTextColor: '#f5f5f0', darkMutedColor: '#a8a89a', darkButtonTextColor: '#161613',
      fontStyle: 'classic', bodyFont: 'baskerville',
    },
  },
  {
    name: 'Blush Rose',
    theme: {
      primaryColor: '#b5657a', backgroundColor: '#fbf3f1', cardColor: '#ffffff', textColor: '#3a2228', mutedColor: '#8a6a70', buttonTextColor: '#ffffff',
      darkPrimaryColor: '#e9a8b8', darkBackgroundColor: '#1d1416', darkCardColor: '#2b1e21', darkTextColor: '#fbecef', darkMutedColor: '#b9969d', darkButtonTextColor: '#1d1416',
      fontStyle: 'calligraphy', bodyFont: 'classic',
    },
  },
  {
    name: 'Navy & Gold',
    theme: {
      primaryColor: '#1f3557', backgroundColor: '#f7f4ec', cardColor: '#ffffff', textColor: '#14213d', mutedColor: '#5f6b80', buttonTextColor: '#f3d98b',
      darkPrimaryColor: '#d9b85c', darkBackgroundColor: '#0d1626', darkCardColor: '#172238', darkTextColor: '#f3eee0', darkMutedColor: '#9ea8bb', darkButtonTextColor: '#0d1626',
      fontStyle: 'modern', bodyFont: 'baskerville',
    },
  },
  {
    name: 'Terracotta',
    theme: {
      primaryColor: '#b3542f', backgroundColor: '#f8efe6', cardColor: '#fffaf5', textColor: '#3b2418', mutedColor: '#8b6b5a', buttonTextColor: '#ffffff',
      darkPrimaryColor: '#e69a72', darkBackgroundColor: '#1c120d', darkCardColor: '#2a1c15', darkTextColor: '#f8ebe0', darkMutedColor: '#b99886', darkButtonTextColor: '#1c120d',
      fontStyle: 'script', bodyFont: 'classic',
    },
  },
  {
    name: 'Black & White',
    theme: {
      primaryColor: '#111111', backgroundColor: '#fafafa', cardColor: '#ffffff', textColor: '#111111', mutedColor: '#6b6b6b', buttonTextColor: '#ffffff',
      darkPrimaryColor: '#f2f2f2', darkBackgroundColor: '#0b0b0b', darkCardColor: '#1a1a1a', darkTextColor: '#f2f2f2', darkMutedColor: '#a0a0a0', darkButtonTextColor: '#0b0b0b',
      fontStyle: 'minimal', bodyFont: 'montserrat',
    },
  },
];

export const BACKGROUND_PRESETS = [
  { name: 'Classic White', url: 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&q=80&w=1600' },
  { name: 'Rustic Floral', url: 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&q=80&w=1600' },
  { name: 'Elegant Gold', url: 'https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?auto=format&fit=crop&q=80&w=1600' },
  { name: 'Boho Garden', url: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&q=80&w=1600' },
  { name: 'Minimalist', url: 'https://images.unsplash.com/photo-1522673607200-1648832cee98?auto=format&fit=crop&q=80&w=1600' },
];

function definedOnly<T extends object>(obj: unknown): Partial<T> {
  if (!obj || typeof obj !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out as Partial<T>;
}

const isoOrUndefined = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : undefined);

const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/**
 * Fill in anything missing from settings stored in Firestore, so documents
 * written by older versions (or half-filled ones) always render correctly.
 */
export function resolveSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const rawTheme = definedOnly<ThemeSettings>(r.theme);

  const theme: ThemeSettings = { ...DEFAULT_THEME, ...rawTheme };
  if (!rawTheme.themeMode) {
    theme.themeMode = rawTheme.autoDarkMode === false ? 'day' : 'auto';
  }
  if (!(theme.fontStyle in FONTS)) theme.fontStyle = DEFAULT_THEME.fontStyle;
  if (!(theme.bodyFont in FONTS)) theme.bodyFont = DEFAULT_THEME.bodyFont;
  theme.baseFontSize = num(theme.baseFontSize, DEFAULT_THEME.baseFontSize, 12, 22);
  theme.cornerRadius = num(theme.cornerRadius, DEFAULT_THEME.cornerRadius, 0, 60);
  theme.backgroundBlur = num(theme.backgroundBlur, 0, 0, 30);
  theme.backgroundOpacity = num(theme.backgroundOpacity, 1, 0, 1);
  theme.backgroundVeil = num(theme.backgroundVeil, DEFAULT_THEME.backgroundVeil, 0, 0.9);
  theme.nightStartHour = num(theme.nightStartHour, 18, 0, 23);
  theme.nightEndHour = num(theme.nightEndHour, 6, 0, 23);

  const content: ContentSettings = { ...DEFAULT_CONTENT, ...definedOnly<ContentSettings>(r.content) };
  if (!Array.isArray(content.challenges)) content.challenges = DEFAULT_CHALLENGES;

  return {
    photoLimit: num(r.photoLimit, DEFAULT_SETTINGS.photoLimit, 1, 1000),
    showChallenges: typeof r.showChallenges === 'boolean' ? r.showChallenges : true,
    galleryStyle: r.galleryStyle === 'slideshow' ? 'slideshow' : 'list',
    slideshowSeconds: num(r.slideshowSeconds, DEFAULT_SETTINGS.slideshowSeconds, 2, 60),
    theme,
    content,
    // Layouts saved by the first version used absolute positions; start fresh.
    layout: r.layoutVersion === 2 && r.layout && typeof r.layout === 'object' ? r.layout : {},
    layoutVersion: 2,
    drive: {
      enabled: r.drive?.enabled === true && typeof r.drive?.account === 'string' && r.drive.account !== '',
      account: typeof r.drive?.account === 'string' ? r.drive.account.toLowerCase() : '',
      weddingStart: isoOrUndefined(r.drive?.weddingStart),
      syncFrom: isoOrUndefined(r.drive?.syncFrom),
      syncUntil: isoOrUndefined(r.drive?.syncUntil),
    },
  };
}

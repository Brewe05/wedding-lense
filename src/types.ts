export type FontKey =
  | 'classic'
  | 'modern'
  | 'script'
  | 'calligraphy'
  | 'minimal'
  | 'baskerville'
  | 'montserrat';

export type ThemeMode = 'auto' | 'day' | 'night';
export type Underline = 'none' | 'fancy' | 'double' | 'wave';
export type View = 'landing' | 'camera' | 'guestbook' | 'gallery' | 'admin';

export interface Guest {
  id: string;
  name: string;
  letter: string;
  createdAt: string;
}

export interface Photo {
  id: string;
  guestId: string;
  guestName: string;
  /** Small JPEG preview (~30 KB) for the dashboard grid. The full photo is in photoFull/{id}. */
  thumb?: string;
  /** Older photos: the full JPEG data URL (or an https link) stored here directly. */
  url?: string;
  challenge?: string;
  createdAt: string;
  /** The full photo was removed from Firebase to free space: it is only in the couple's Google Drive now. */
  fullInDrive?: boolean;
  /** Size of the full photo in characters (≈ bytes), for the storage estimate. */
  fullSize?: number;
}

export interface Story {
  id: string;
  imageUrl: string;
  text: string;
  order: number;
  rotation?: number;
  scale?: number;
  createdAt: string;
}

export interface GuestbookEntry {
  id: string;
  guestId: string;
  guestName: string;
  /** Written message. */
  message?: string;
  /** True when a voice note is stored in guestbookAudio/{id}. */
  hasAudio?: boolean;
  /** The voice note was removed from Firebase to free space: it is only in the couple's Google Drive now. */
  audioInDrive?: boolean;
  /** Size of the voice note in characters (≈ bytes), for the storage estimate. */
  audioSize?: number;
  mimeType?: string;
  /** Private sign-in id of the phone that wrote it (only it and the admins can read the entry). */
  authorUid?: string;
  /** Legacy fields from the AI version. */
  transcription?: string;
  audioUrl?: string;
  createdAt: string;
}

export interface ThemeSettings {
  // Day palette
  primaryColor: string;
  backgroundColor: string;
  cardColor: string;
  textColor: string;
  mutedColor: string;
  buttonTextColor: string;
  // Night palette
  darkPrimaryColor: string;
  darkBackgroundColor: string;
  darkCardColor: string;
  darkTextColor: string;
  darkMutedColor: string;
  darkButtonTextColor: string;
  // When to use the night palette
  themeMode: ThemeMode;
  nightStartHour: number;
  nightEndHour: number;
  /** Legacy (v0) flag, only read when themeMode is missing. */
  autoDarkMode?: boolean;
  // Typography & shape
  fontStyle: FontKey;
  bodyFont: FontKey;
  baseFontSize: number;
  cornerRadius: number;
  headingUnderline: Underline;
  // Background picture
  backgroundImageUrl: string;
  backgroundBlur: number;
  backgroundOpacity: number;
  /** Veil of the page colour over the picture so text stays readable (0-0.9). */
  backgroundVeil: number;
  // Anything else
  customCss: string;
}

export interface ContentSettings {
  siteTitle: string;
  coupleNames: string;
  weddingDate: string;
  footerText: string;

  landingTitle: string;
  landingSubtitle: string;
  nameLabel: string;
  namePlaceholder: string;
  noteLabel: string;
  notePlaceholder: string;
  startButton: string;

  navHome: string;
  navStory: string;
  navCamera: string;
  navGuestbook: string;

  cameraTitle: string;
  challengeLabel: string;
  outOfFilmMessage: string;
  /** Shown over a just-taken photo, before it is uploaded. */
  confirmPhotoText: string;
  uploadPhotoLabel: string;
  retakePhotoLabel: string;

  guestbookTitle: string;
  guestbookSubtitle: string;

  galleryTitle: string;
  galleryEmpty: string;

  welcomeTitle: string;
  welcomeText: string;

  qrTitle: string;
  qrText: string;

  /** One photo challenge per line (blank lines are ignored). */
  challenges: string[];
}

export interface LayoutConfig {
  x: number;
  y: number;
  rotation?: number;
  scale?: number;
}

export interface DriveSettings {
  /** Copy guest photos to the couple's Google Drive. */
  enabled: boolean;
  /** The couple login (Google email) whose Drive gets the photos. */
  account: string;
  /** When the wedding starts (ISO time). Copying starts then unless syncFrom is set. */
  weddingStart?: string;
  /** Copy to Drive from this time (ISO); empty: from weddingStart, or straight away. */
  syncFrom?: string;
  /** Stop copying at this time (ISO); empty: no end. */
  syncUntil?: string;
}

export interface Settings {
  photoLimit: number;
  showChallenges: boolean;
  galleryStyle: 'list' | 'slideshow';
  slideshowSeconds: number;
  theme: ThemeSettings;
  content: ContentSettings;
  layout: Record<string, LayoutConfig>;
  /** 2 = positions are offsets (this version). Older layouts are ignored. */
  layoutVersion: number;
  drive: DriveSettings;
}

export interface AppVersion {
  id: string;
  name: string;
  createdAt: string;
  /** The owner removed it: it is copied to its Google Drive, then deleted completely (see lib/useWeddingRemoval). */
  deleting?: boolean;
  deleteRequestedAt?: string;
}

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
  url: string;
  challenge?: string;
  createdAt: string;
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
  audioUrl?: string;
  transcription?: string;
  createdAt: string;
}

export interface ThemeSettings {
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  fontStyle: 'classic' | 'modern' | 'script' | 'minimal';
  headingUnderline: 'none' | 'fancy' | 'double' | 'wave';
  backgroundImageUrl?: string;
  backgroundBlur?: number;
  backgroundOpacity?: number;
  darkPrimaryColor?: string;
  darkBackgroundColor?: string;
  darkTextColor?: string;
  autoDarkMode?: boolean;
}

export interface LayoutConfig {
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  scale?: number;
}

export interface Settings {
  photoLimit: number;
  theme?: ThemeSettings;
  galleryStyle?: 'list' | 'slideshow';
  layout?: Record<string, LayoutConfig>;
}

export interface AppVersion {
  id: string;
  name: string;
  createdAt: string;
}

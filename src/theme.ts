import { FONTS } from './defaults';
import type { Settings, ThemeSettings } from './types';

export function isNightNow(theme: ThemeSettings, date = new Date()): boolean {
  if (theme.themeMode === 'night') return true;
  if (theme.themeMode === 'day') return false;
  const h = date.getHours();
  const start = theme.nightStartHour;
  const end = theme.nightEndHour;
  if (start === end) return false;
  return start < end ? h >= start && h < end : h >= start || h < end;
}

/** Push the admin's design choices into CSS variables used by every component. */
export function applyTheme(settings: Settings, night: boolean) {
  const t = settings.theme;
  const root = document.documentElement;
  const set = (name: string, value: string) => root.style.setProperty(name, value);

  set('--primary-color', night ? t.darkPrimaryColor : t.primaryColor);
  set('--bg-color', night ? t.darkBackgroundColor : t.backgroundColor);
  set('--card-color', night ? t.darkCardColor : t.cardColor);
  set('--text-color', night ? t.darkTextColor : t.textColor);
  set('--muted-color', night ? t.darkMutedColor : t.mutedColor);
  set('--on-primary-color', night ? t.darkButtonTextColor : t.buttonTextColor);
  set('--heading-font', FONTS[t.fontStyle]?.css ?? FONTS.classic.css);
  set('--body-font', FONTS[t.bodyFont]?.css ?? FONTS.baskerville.css);
  set('--radius', `${t.cornerRadius}px`);
  root.style.fontSize = `${t.baseFontSize}px`;
  root.style.colorScheme = night ? 'dark' : 'light';

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = night ? t.darkBackgroundColor : t.backgroundColor;

  let style = document.getElementById('admin-custom-css') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'admin-custom-css';
    document.head.appendChild(style);
  }
  if (style.textContent !== t.customCss) style.textContent = t.customCss || '';

  const title = settings.content.coupleNames
    ? `${settings.content.siteTitle} · ${settings.content.coupleNames}`
    : settings.content.siteTitle;
  if (document.title !== title) document.title = title;
}

import { getOption } from './option.js';
import { paletteVariables } from '../ui/palette.js';

export { contrast, paletteVariables } from '../ui/palette.js';

export const APPEARANCE_DEFAULTS = {
  theme_primary: '#245c45', theme_primary_dark: '#8fc7a9',
  theme_background: '#f3f4f1', theme_background_dark: '#111311',
  theme_default_mode: 'system', theme_radius: 'small', home_layout: 'split', home_show_recent: 'true',
};
export type Appearance = typeof APPEARANCE_DEFAULTS;
export const RADIUS_PRESETS = [
  { key: 'square', name: '直角', pixels: 0 },
  { key: 'small', name: '小圆角', pixels: 2 },
  { key: 'medium', name: '中圆角', pixels: 6 },
  { key: 'large', name: '大圆角', pixels: 10 },
] as const;
export const HOME_LAYOUTS = [
  { key: 'split', name: '分栏', description: '文字与图片并排，展示最近上传的材质。' },
  { key: 'classic', name: '经典大图', description: '背景大图与居中标题，接近经典皮肤站首页。' },
  { key: 'gallery', name: '皮肤库优先', description: '紧凑介绍与更多材质，适合分享型站点。' },
  { key: 'minimal', name: '简洁', description: '以站点名称与登录入口为主，不显示大图。' },
] as const;
export const PALETTES = [
  { id: 'pine', name: '松绿', light: '#245c45', dark: '#8fc7a9', background: '#f3f4f1', night: '#111311' },
  { id: 'slate', name: '石板', light: '#3f4c5a', dark: '#a9bccf', background: '#f2f3f5', night: '#12161a' },
  { id: 'clay', name: '赤陶', light: '#a44737', dark: '#e0a18f', background: '#f6f2ed', night: '#1d1614' },
  { id: 'olive', name: '橄榄', light: '#5a5f2f', dark: '#c4c98a', background: '#f4f4ec', night: '#17180f' },
];
export function isColor(value: unknown): value is string { return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value); }
export function isThemeMode(value: unknown): value is 'system' | 'light' | 'dark' { return ['system', 'light', 'dark'].includes(String(value)); }
export function isRadiusPreset(value: unknown): value is typeof RADIUS_PRESETS[number]['key'] { return RADIUS_PRESETS.some(preset => preset.key === value); }
export function isHomeLayout(value: unknown): value is typeof HOME_LAYOUTS[number]['key'] { return HOME_LAYOUTS.some(layout => layout.key === value); }

export async function appearanceSettings(): Promise<Appearance> {
  const values = { ...APPEARANCE_DEFAULTS };
  for (const key of Object.keys(values) as Array<keyof Appearance>) {
    const value = await getOption(key, values[key]);
    if (key.startsWith('theme_') && !['theme_default_mode', 'theme_radius'].includes(key) && !isColor(value)) continue;
    if (key === 'theme_default_mode' && !isThemeMode(value)) continue;
    if (key === 'theme_radius' && !isRadiusPreset(value)) continue;
    if (key === 'home_layout' && !isHomeLayout(value)) continue;
    if (key === 'home_show_recent' && !['true', 'false'].includes(value)) continue;
    values[key] = value;
  }
  return values;
}

export function parseAppearance(body: Record<string, unknown>, current: Appearance): Appearance | null {
  const next = { ...current };
  for (const key of Object.keys(next) as Array<keyof Appearance>) {
    if (body[key] === undefined) continue;
    const value = String(body[key]).trim();
    if (key.startsWith('theme_') && !['theme_default_mode', 'theme_radius'].includes(key) && !isColor(value)) return null;
    if (key === 'theme_default_mode' && !isThemeMode(value)) return null;
    if (key === 'theme_radius' && !isRadiusPreset(value)) return null;
    if (key === 'home_layout' && !isHomeLayout(value)) return null;
    if (key === 'home_show_recent' && !['true', 'false'].includes(value)) return null;
    next[key] = key.startsWith('theme_') ? value.toLowerCase() : value;
  }
  return next;
}

export function appearanceCss(settings: Appearance): string {
  const rule = (selector: string, variables: Record<string, string>) => `${selector}{${Object.entries(variables).map(([key, value]) => `--${key}:${value}`).join(';')}}`;
  const radius = (RADIUS_PRESETS.find(preset => preset.key === settings.theme_radius) ?? RADIUS_PRESETS[1]).pixels;
  return rule(':root', {
    ...paletteVariables(settings.theme_primary, settings.theme_background),
    radius: `${radius}px`, 'control-radius-sm': `${radius / 2}px`, 'control-radius-md': `${radius * 0.75}px`,
  }) + rule(':root.dark', paletteVariables(settings.theme_primary_dark, settings.theme_background_dark));
}
export async function themeContext() {
  const appearance = await appearanceSettings();
  return { appearance, themeCss: appearanceCss(appearance), themeDefaultMode: appearance.theme_default_mode };
}

import { config } from '../config.js';
import { loadPlayerNameRules } from '../util.js';
import { providersWithPresets, readProviders, validProviderList } from './oauth-client.js';
import { setOptions, storedOptionForUpdate, withOptionWriteLock } from './option.js';
import { configurePlugin } from './plugins.js';
import { APPEARANCE_DEFAULTS, parseAppearance, type Appearance } from './theme.js';

const environmentOptions: Record<string, () => string> = {
  site_url: () => config.publicOrigin,
  ygg_connect_server_url: () => config.oidcIssuer,
};

export function settingsOverride(key: string): string {
  return environmentOptions[key]?.() ?? '';
}

export const settingsErrors = {
  'invalid-form': 'site',
  'providers-json': 'accounts',
  'providers-invalid': 'accounts',
  'local-login-required': 'accounts',
  'appearance-invalid': 'appearance',
  'description-limit': 'textures',
  'recaptcha-invalid': 'accounts',
  'player-limit': 'players',
  'plugins-invalid': 'players',
  'verification-reward': 'score',
  'reward-limit': 'score',
  'oidc-issuer': 'yggdrasil',
} as const;

type SettingsError = keyof typeof settingsErrors;

function absoluteWebUrl(value: string): URL | undefined {
  if (!/^https?:\/\//i.test(value) || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch { /* invalid URL */ }
}

export async function saveAppearanceSettings(submitted: Record<string, string>): Promise<SettingsError | undefined> {
  const parsed = parseAppearance(submitted, APPEARANCE_DEFAULTS);
  if (!parsed) return 'appearance-invalid';
  const values: Record<string, string> = {};
  for (const key of Object.keys(parsed) as Array<keyof Appearance>) {
    if (Object.hasOwn(submitted, key)) values[key] = parsed[key];
  }
  if (submitted.home_pic_url !== undefined) {
    const raw = submitted.home_pic_url.trim();
    const picture = raw.startsWith('//') ? 'https:' + raw : raw;
    if (picture.length > 2048 || /[\\\s'"<>]/.test(picture)
      || picture && !picture.startsWith('/') && !absoluteWebUrl(picture)) return 'appearance-invalid';
    values.home_pic_url = picture;
  }
  for (const key of ['fixed_bg', 'hide_intro', 'transparent_navbar']) {
    if (Object.hasOwn(submitted, key)) values[key] = submitted[key] === 'true' ? 'true' : 'false';
  }
  await setOptions(values);
}

export async function saveProviderSettings(raw: string): Promise<SettingsError | undefined> {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return 'providers-json'; }
  if (!validProviderList(parsed)) return 'providers-invalid';
  return withOptionWriteLock(async () => {
    const localLogin = await storedOptionForUpdate('local_login_enabled', 'true');
    if (localLogin !== 'true' && localLogin !== '1' && !providersWithPresets(parsed).length) {
      return 'local-login-required';
    }
    await setOptions({ oauth_providers: JSON.stringify(parsed) });
  });
}

const bounds = [
  { key: 'max_players_per_user', max: 1000000, error: 'player-limit' },
  { key: 'mojang_verification_score_award', max: 2147483647, error: 'verification-reward' },
  { key: 'upload_reward_daily_limit', max: 10000, error: 'reward-limit' },
  { key: 'textures_description_limit', max: 65535, error: 'description-limit' },
] as const;
const nameRuleKeys = ['player_name_rule', 'custom_player_name_regexp', 'player_name_length_min', 'player_name_length_max'];

export async function saveSiteSettings(submitted: Record<string, string>): Promise<SettingsError | undefined> {
  const { single_player_limit: singlePlayer, recaptcha_sitekey: captchaSiteKey,
    recaptcha_secretkey: captchaSecret, recaptcha_invisible: captchaMode, ...options } = submitted;
  for (const key of Object.keys(environmentOptions)) {
    if (settingsOverride(key)) delete options[key];
  }
  const issuer = options.ygg_connect_server_url;
  if (issuer !== undefined) {
    const normalized = issuer.trim().replace(/\/+$/, '');
    const url = normalized && absoluteWebUrl(normalized);
    if (normalized && (!url || /[\\\s?#]/.test(normalized))) return 'oidc-issuer';
    options.ygg_connect_server_url = normalized;
  }
  for (const { key, max, error } of bounds) {
    if (options[key] !== undefined && (!/^\d+$/.test(options[key]) || Number(options[key]) > max)) return error;
  }
  if (singlePlayer !== undefined && !['true', 'false'].includes(singlePlayer)) return 'player-limit';

  const error = await withOptionWriteLock(async (): Promise<SettingsError | undefined> => {
    const values = { ...options };
    if (values.local_login_enabled !== undefined) {
      const enabled = !['false', '0', ''].includes(values.local_login_enabled);
      if (!enabled && !readProviders(await storedOptionForUpdate('oauth_providers', '')).length) {
        return 'local-login-required';
      }
      values.local_login_enabled = String(enabled);
    }
    if (singlePlayer !== undefined) {
      const raw = await storedOptionForUpdate('plugins_enabled', '[]');
      try {
        const next = configurePlugin(raw, 'single-player-limit', singlePlayer === 'true');
        if (JSON.stringify(next) !== JSON.stringify(JSON.parse(raw || '[]'))) values.plugins_enabled = JSON.stringify(next);
      } catch { return 'plugins-invalid'; }
    }
    if (captchaSiteKey !== undefined) {
      const siteKey = captchaSiteKey.trim();
      const secret = siteKey ? captchaSecret?.trim() || await storedOptionForUpdate('recaptcha_secretkey', '') : '';
      if (siteKey && ![siteKey, secret].every(value => /^[A-Za-z0-9_-]{1,512}$/.test(value))) return 'recaptcha-invalid';
      const mode = captchaMode ?? await storedOptionForUpdate('recaptcha_invisible', 'false');
      values.recaptcha_sitekey = siteKey;
      values.recaptcha_secretkey = secret;
      values.recaptcha_invisible = String(!!siteKey && ['true', '1'].includes(mode));
    }
    await setOptions(values);
  });
  if (!error && nameRuleKeys.some(key => Object.hasOwn(options, key))) await loadPlayerNameRules();
  return error;
}

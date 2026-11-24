const sections = [
  { id: 'site', group: 'site', icon: 'globe', forms: ['site'] },
  { id: 'announcements', group: 'site', icon: 'scroll-text', forms: ['announcement-visibility', 'announcements'] },
  { id: 'appearance', group: 'site', icon: 'paintbrush', forms: ['theme', 'homepage'] },
  { id: 'accounts', group: 'rules', icon: 'shield-check', forms: ['web-login', 'providers', 'registration', 'captcha'] },
  { id: 'players', group: 'rules', icon: 'gamepad-2', forms: ['players'] },
  { id: 'textures', group: 'rules', icon: 'image', forms: ['textures'] },
  { id: 'score', group: 'rules', icon: 'wallet', forms: ['score'] },
  { id: 'yggdrasil', group: 'clients', icon: 'key-round', forms: ['yggdrasil'] },
] as const;

export type SettingsSection = (typeof sections)[number];
type SettingsSectionId = SettingsSection['id'];
export type SettingsFormId = SettingsSection['forms'][number];

export function settingsPath(id: SettingsSectionId): string {
  return id === 'site' ? '/admin/settings' : '/admin/settings/' + id;
}

export const settingsSections = sections.map(section => ({
  ...section,
  href: settingsPath(section.id),
}));

export const legacySettingsSections = {
  basic: 'site', register: 'accounts', score: 'score',
  ygg: 'yggdrasil', appearance: 'appearance', oauth: 'accounts',
} as const satisfies Record<string, SettingsSectionId>;

type Choice = { value: string; label: string };
export type SettingField = {
  key: string;
  control?: 'textarea' | 'number' | 'password' | 'select';
  rows?: number;
  choices?: Choice[];
  min?: number;
  max?: number;
  required?: boolean;
  hint?: boolean;
  wide?: boolean;
  environment?: 'PUBLIC_ORIGIN' | 'OIDC_ISSUER';
  secret?: boolean;
  boolean?: true;
  fallback?: string;
};

type FieldGroup = { id: string; fields: SettingField[] };
type SettingsForm = { groups: FieldGroup[] } | { keys: string[] };

function number(key: string, properties: Omit<SettingField, 'key' | 'control'> = {}): SettingField {
  return { key, control: 'number', ...properties };
}

function select(key: string, choices: [string, string][], hint = false): SettingField {
  return { key, control: 'select', choices: choices.map(([value, label]) => ({ value, label })), hint };
}

function toggle(key: string, options: { on?: string; off?: string; hint?: boolean } = {}): SettingField {
  const { on = 'true', off = 'false', hint = false } = options;
  return { ...select(key, [[on, 'settings.enabled'], [off, 'settings.disabled']], hint), boolean: true };
}

export const settingsForms: Record<SettingsFormId, SettingsForm> = {
  site: { groups: [
    { id: 'identity', fields: [
      { key: 'site_name' }, { key: 'site_url', hint: true, environment: 'PUBLIC_ORIGIN' },
      { key: 'site_name_zh_CN' }, { key: 'site_name_en' },
      { key: 'site_description', wide: true },
      { key: 'site_description_zh_CN' }, { key: 'site_description_en' },
      { key: 'copyright_text', control: 'textarea', rows: 3, wide: true, hint: true },
    ] },
  ] },
  'announcement-visibility': { groups: [
    { id: 'announcement-visibility', fields: [toggle('home_show_announcement')] },
  ] },
  announcements: { groups: [
    { id: 'announcement-text', fields: [
      { key: 'announcement', control: 'textarea', rows: 5, wide: true },
      { key: 'announcement_zh_CN', control: 'textarea', rows: 5 },
      { key: 'announcement_en', control: 'textarea', rows: 5 },
    ] },
  ] },
  theme: { keys: ['theme_primary', 'theme_primary_dark', 'theme_background', 'theme_background_dark', 'theme_default_mode', 'theme_radius'] },
  homepage: { keys: ['home_layout', 'home_show_recent', 'home_pic_url', 'hide_intro', 'fixed_bg', 'transparent_navbar'] },
  registration: { groups: [
    { id: 'registration-limits', fields: [
      toggle('register_with_player_name'), number('regs_per_ip'),
      toggle('require_verification', { on: '1', off: '0', hint: true }),
    ] },
  ] },
  captcha: { groups: [
    { id: 'captcha-options', fields: [
      { key: 'recaptcha_sitekey', hint: true },
      { key: 'recaptcha_secretkey', control: 'password', secret: true, hint: true },
      select('recaptcha_invisible', [['false', 'captcha.checkbox'], ['true', 'captcha.invisible']], true),
    ] },
  ] },
  'web-login': { groups: [
    { id: 'login-options', fields: [toggle('local_login_enabled', { hint: true })] },
  ] },
  providers: { keys: ['providers'] },
  players: { groups: [
    { id: 'player-quota', fields: [
      toggle('single_player_limit', { hint: true }),
      number('max_players_per_user', { min: 0, max: 1000000, required: true, hint: true }),
    ] },
    { id: 'player-name', fields: [
      select('player_name_rule', [
        ['utf8', 'settings.name-utf8'], ['official', 'settings.name-official'],
        ['cjk', 'settings.name-cjk'], ['custom', 'settings.name-custom'],
      ]),
      { key: 'custom_player_name_regexp', hint: true },
      number('player_name_length_min'), number('player_name_length_max'),
    ] },
  ] },
  textures: { groups: [
    { id: 'upload-rules', fields: [
      number('max_upload_file_size'),
      number('textures_description_limit', { min: 0, max: 65535, required: true, hint: true }),
      { key: 'content_policy', control: 'textarea', rows: 5, wide: true, hint: true },
    ] },
    { id: 'texture-access', fields: [
      toggle('allow_downloading_texture', { on: '1', off: '0' }),
    ] },
  ] },
  score: { groups: [
    { id: 'score-costs', fields: [
      number('user_initial_score'), number('score_per_player'), number('score_per_storage'),
      number('private_score_per_storage'), number('score_per_closet_item'),
      toggle('return_score', { on: '1', off: '0' }),
    ] },
    { id: 'score-rewards', fields: [
      number('score_award_per_texture'),
      number('upload_reward_daily_limit', { min: 0, max: 10000, required: true, hint: true, fallback: '10' }),
      number('score_award_per_like'),
      number('mojang_verification_score_award', { min: 0, max: 2147483647, required: true, hint: true }),
      number('reporter_score_modification', { hint: true }), number('reporter_reward_score'),
      toggle('take_back_scores_after_deletion'),
    ] },
    { id: 'check-in', fields: [
      { key: 'sign_score', hint: true },
      { ...select('sign_after_zero', [['true', 'settings.reset-midnight'], ['false', 'settings.reset-interval']]), boolean: true },
      number('sign_gap_time', { min: 0 }),
    ] },
  ] },
  yggdrasil: { groups: [
    { id: 'connect', fields: [
      { key: 'ygg_connect_server_url', hint: true, environment: 'OIDC_ISSUER' },
      number('yggc_device_code_expire'),
    ] },
    { id: 'classic-auth', fields: [
      { ...select('ygg_disable_authserver', [['false', 'settings.enabled'], ['true', 'settings.disabled']], true), boolean: true },
      select('ygg_uuid_algorithm', [['v3', 'settings.uuid-v3'], ['v4', 'settings.uuid-v4']], true),
      number('ygg_token_expire_1'), number('ygg_token_expire_2'), number('ygg_tokens_limit'),
      number('ygg_search_profile_max'), { key: 'ygg_skin_domain', hint: true },
    ] },
  ] },
};

export function settingsFields(form: SettingsForm): SettingField[] {
  return 'groups' in form ? form.groups.flatMap(group => group.fields) : [];
}

export function settingsKeys(form: SettingsForm): string[] {
  return 'keys' in form ? form.keys : settingsFields(form).map(field => field.key);
}

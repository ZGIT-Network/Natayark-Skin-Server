import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  saveAppearanceSettings, saveProviderSettings, saveSiteSettings, settingsErrors, settingsOverride,
} from '../services/admin-settings.js';
import { getOption, getOptionBool } from '../services/option.js';
import { readProviders } from '../services/oauth-client.js';
import { singlePlayerLimitEnabled } from '../services/player.js';
import { HOME_LAYOUTS, PALETTES, RADIUS_PRESETS } from '../services/theme.js';
import {
  legacySettingsSections, settingsFields, settingsForms, settingsKeys, settingsPath, settingsSections,
  type SettingField, type SettingsFormId,
} from '../ui/admin-settings.js';
import { requireAdmin } from './admin.js';
import { pageContext } from './page-context.js';

type Section = (typeof settingsSections)[number];
type SettingsError = keyof typeof settingsErrors;
const defaultSection = settingsSections[0];
const appearanceKeys = [...settingsKeys(settingsForms.theme), ...settingsKeys(settingsForms.homepage)];
const legacyKeys = [
  ...Object.values(settingsForms).flatMap(settingsFields).map(field => field.key),
  'status_code_for_private', 'ygg_shared_client_id',
];
const legacyLinks = Object.fromEntries(
  Object.entries(legacySettingsSections).map(([hash, section]) => [hash, settingsPath(section)]),
);
const legacyErrors: Partial<Record<SettingsError, string>> = {
  'appearance-invalid': 'appearance', 'providers-json': 'oauth', 'providers-invalid': 'oauth',
  'local-login-required': 'oauth', 'oidc-issuer': 'ygg', 'reward-limit': 'score',
  'verification-reward': 'score', 'player-limit': 'register', 'plugins-invalid': 'register', 'recaptcha-invalid': 'register',
};

function requestedSection(request: FastifyRequest): Section | undefined {
  const { section } = request.params as { section?: string };
  return section ? settingsSections.find(item => item.id === section) : defaultSection;
}

async function fieldValue(field: SettingField, draft: Record<string, string>): Promise<string> {
  if (field.secret) return '';
  const locked = settingsOverride(field.key);
  if (locked) return locked;
  if (Object.hasOwn(draft, field.key)) return draft[field.key];
  if (field.key === 'single_player_limit') return String(await singlePlayerLimitEnabled());
  const stored = await getOption(field.key);
  if (field.boolean && field.choices) {
    const enabled = stored === '1' || stored === 'true';
    return field.choices.find(choice => (choice.value === '1' || choice.value === 'true') === enabled)!.value;
  }
  if (field.key === 'recaptcha_invisible') return String(stored === 'true' || stored === '1');
  return stored || field.fallback || '';
}

function formattedJson(raw: string): string {
  try { return JSON.stringify(JSON.parse(raw), null, 2); }
  catch { return raw; }
}

async function renderSettings(request: FastifyRequest, reply: FastifyReply, section: Section, feedback: {
  saved?: boolean;
  error?: SettingsError;
  form?: SettingsFormId;
  draft?: Record<string, string>;
} = {}) {
  const base = await pageContext(request, request.t('admin.settings') + ' · ' + request.t('settings.section.' + section.id));
  const draft = feedback.draft ?? {};
  const formIds: readonly SettingsFormId[] = section.forms;
  const forms = await Promise.all(formIds.map(async id => {
    const definition = settingsForms[id];
    const fields = settingsFields(definition);
    const values = Object.fromEntries(await Promise.all(fields.map(async field => [field.key, await fieldValue(field, draft)])));
    return { id, definition, values };
  }));
  const context = {
    ...base, section, settingsSections, forms, feedback,
    legacyLinks: section.id === 'site' ? JSON.stringify(legacyLinks) : '',
    overrides: { site_url: settingsOverride('site_url'), ygg_connect_server_url: settingsOverride('ygg_connect_server_url') },
  };
  reply.header('Cache-Control', 'private, no-store');
  if (section.id === 'accounts') {
    const raw = await getOption('oauth_providers', '[]') || '[]';
    return reply.view('admin/settings', {
      ...context,
      providerText: draft.providers ?? formattedJson(raw),
      providers: readProviders(raw),
      recaptchaConfigured: !!await getOption('recaptcha_secretkey', ''),
    });
  }
  if (section.id === 'appearance') {
    const [homePicture, fixedBackground, hideIntroduction, transparentNavigation] = await Promise.all([
      getOption('home_pic_url', ''), getOptionBool('fixed_bg', false),
      getOptionBool('hide_intro', false), getOptionBool('transparent_navbar', false),
    ]);
    const appearance = { ...base.appearance };
    for (const key of Object.keys(appearance) as Array<keyof typeof appearance>) {
      if (Object.hasOwn(draft, key)) appearance[key] = draft[key];
    }
    return reply.view('admin/settings', {
      ...context, appearance, homeLayouts: HOME_LAYOUTS, palettes: PALETTES, radiusPresets: RADIUS_PRESETS,
      homePicture: draft.home_pic_url ?? homePicture,
      fixedBackground: draft.fixed_bg === undefined ? fixedBackground : draft.fixed_bg === 'true',
      hideIntroduction: draft.hide_intro === undefined ? hideIntroduction : draft.hide_intro === 'true',
      transparentNavigation: draft.transparent_navbar === undefined ? transparentNavigation : draft.transparent_navbar === 'true',
    });
  }
  return reply.view('admin/settings', context);
}

export async function registerAdminSettingsRoutes(app: FastifyInstance): Promise<void> {
  const view = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!requireAdmin(request, reply)) return reply;
    const section = requestedSection(request);
    if (!section) return reply.callNotFound();
    const query = request.query as { saved?: string; error?: string };
    const error = query.error && Object.hasOwn(settingsErrors, query.error) ? query.error as SettingsError : undefined;
    return renderSettings(request, reply, section, { saved: query.saved === '1', error });
  };
  const save = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!requireAdmin(request, reply)) return reply;
    const section = requestedSection(request);
    if (!section) return reply.callNotFound();
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (!request.checkCsrf(typeof body.csrf === 'string' ? body.csrf : '')) return reply.code(403).send(request.t('settings.csrf'));
    const form = (section.forms as readonly SettingsFormId[]).find(id => id === body.settings_form);
    const legacy = body.settings_form === undefined && !(request.params as { section?: string }).section;
    if (!legacy && !form) return renderSettings(request, reply.code(422), section, { error: 'invalid-form' });

    const action = legacy ? body.action : form;
    const appearance = legacy ? action === 'appearance' : form === 'theme' || form === 'homepage';
    const keys = form ? settingsKeys(settingsForms[form])
      : appearance ? appearanceKeys : action === 'providers' ? ['providers'] : legacyKeys;
    const draft: Record<string, string> = {};
    for (const key of keys) {
      if (!Object.hasOwn(body, key)) continue;
      if (!legacy && typeof body[key] !== 'string') {
        return renderSettings(request, reply.code(422), section, { error: 'invalid-form', form });
      }
      draft[key] = String(body[key] ?? '');
    }
    const error = appearance ? await saveAppearanceSettings(draft)
      : action === 'providers' ? await saveProviderSettings(draft.providers ?? '[]')
      : await saveSiteSettings(draft);
    if (legacy) {
      const hash = error ? legacyErrors[error] : action === 'providers' ? 'oauth' : appearance ? 'appearance' : '';
      return reply.redirect('/admin/settings?' + (error ? 'error=' + error : 'saved=1') + (hash ? '#' + hash : ''));
    }
    if (error) return renderSettings(request, reply.code(422), section, { error, form, draft });
    return reply.redirect(section.href + '?saved=1', 303);
  };
  for (const url of ['/admin/settings', '/admin/settings/:section']) {
    app.get(url, view);
    app.post(url, save);
  }
}

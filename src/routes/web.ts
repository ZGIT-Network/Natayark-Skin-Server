import { registerAuthRoutes, requestEmailChange } from './auth.js';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { exec, queryOne } from '../db.js';
import { isLocale } from '../i18n.js';
import { descriptionLimit, renderMarkdown } from '../services/content.js';
import { localeReturnTo, saveLocale } from '../services/locale.js';
import { loginMethods } from '../services/login-methods.js';
import { mojangConfiguration, verificationOf } from '../services/mojang.js';
import { loadProviders } from '../services/oauth-client.js';
import { getOption, getOptionBool, getOptionInt, getOptionLocalized } from '../services/option.js';
import { listPlayersOfUser, singlePlayerLimitEnabled } from '../services/player.js';
import { pageNumber } from '../services/site-data.js';
import { closetOf, findTextureByTid, getDescription, skinlibSearch } from '../services/texture.js';
import { isHomeLayout } from '../services/theme.js';
import { accountUsage } from '../services/usage.js';
import { canSignUser, changeUserPassword, checkUserPassword, findUserByEmail, signUser } from '../services/user.js';
import { getUuidByName, normalizeUuid } from '../services/uuid.js';
import { pageContext } from './page-context.js';

/**
 * Server-rendered public pages and user center.
 */
export async function registerWebRoutes(app: FastifyInstance): Promise<void> {
  app.post('/locale',async(request,reply)=>{
    const body=request.body as Record<string,string>|undefined;
    const wantsJson=request.headers.accept?.includes('application/json');
    const reject=async(status:number,key:string)=>{
      const message=request.t(key);
      return wantsJson?reply.code(status).send({code:1,message}):reply.code(status).view('auth/notice',{...(await pageContext(request)),message});
    };
    if(!request.checkCsrf(body?.csrf??request.headers['x-csrf-token'] as string))return reject(403,'locale.session-expired');
    if(!isLocale(body?.locale))return reject(422,'locale.invalid');
    await saveLocale(request,reply,body.locale);
    const redirect=localeReturnTo(body.redirect);
    return wantsJson?{code:0,locale:body.locale,redirect}:reply.redirect(redirect,303);
  });

  // --- Home -----------------------------------------------------------------
  app.get('/', async (request, reply) => {
    const base = await pageContext(request);
    const homePicUrl = await getOption('home_pic_url', '');
    const preview = (request.query as any)?.layout_preview;
    const homeLayout = base.isAdmin && isHomeLayout(preview) ? preview : base.appearance.home_layout;
    const recent = await skinlibSearch({ page: 1, perPage: homeLayout === 'gallery' ? 12 : 6, status: 'public', sort: 'time' });
    const showAnnouncement = await getOptionBool('home_show_announcement', true);
    return reply.view('home', {
      ...base,
      announcementHtml: showAnnouncement ? renderMarkdown(await getOptionLocalized('announcement', base.locale)) : '',
      homePicUrl,
      recentTextures: recent.items,
      homeLayout,
      showRecent: base.appearance.home_show_recent === 'true',
      previewLayout: base.isAdmin && isHomeLayout(preview),
      fixedBg: await getOptionBool('fixed_bg', false),
      hideIntro: await getOptionBool('hide_intro', false),
      transparentNavbar: await getOptionBool('transparent_navbar', false),
    });
  });

  await registerAuthRoutes(app, async request => ({
    ...await pageContext(request),
    oauthProviders: (await loadProviders()).map(({ key, displayName }) => ({ key, displayName })),
  }));

  // UUID details are fetched only after the owner explicitly reveals or copies them.
  app.get('/user/privacy/uuid', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store').header('Vary', 'Cookie');
    const user = request.currentUser;
    if (!user) return reply.code(401).send({code:1,message:'请先登录'});
    const query = request.query as Record<string, string>;
    let uuid: string | null = null;
    if (query.source === 'mojang') {
      const row = await verificationOf(user.uid);
      uuid = row?.verified ? normalizeUuid(row.uuid) : null;
    } else {
      const pid = Number(query.player);
      if (!Number.isSafeInteger(pid) || pid <= 0) return reply.code(400).send({code:1,message:'角色参数无效'});
      const player = await queryOne<{name:string}>('SELECT name FROM players WHERE pid=? AND uid=?', [pid,user.uid]);
      if (player) uuid = await getUuidByName(player.name);
    }
    if (!uuid) return reply.code(404).send({code:1,message:'未找到 UUID'});
    return {uuid};
  });

  // --- User center ---------------------------------------------------------------
  app.get('/user/usage', async (request, reply) => {
    reply.header('Cache-Control','private, no-store');
    if (!request.currentUser) return reply.code(401).send({code:1,message:'请先登录'});
    return accountUsage(request.currentUser.uid);
  });
  app.get('/user', async (request, reply) => {
    if (!request.currentUser) return reply.redirect('/auth/login?redirect=/user');
    const base = await pageContext(request);
    const uid = base.user!.uid;
    const players = await listPlayersOfUser(uid);
    const playerData = await Promise.all(
      players.map(async (p) => ({
        pid: p.pid,
        name: p.name,
        skinTid: p.tid_skin > 0 ? p.tid_skin : null,
        capeTid: p.tid_cape > 0 ? p.tid_cape : null,
        skinHash: p.tid_skin > 0 ? (await findTextureByTid(p.tid_skin))?.hash ?? null : null,
        capeHash: p.tid_cape > 0 ? (await findTextureByTid(p.tid_cape))?.hash ?? null : null,
        model: p.tid_skin > 0 ? ((await findTextureByTid(p.tid_skin))?.type === 'alex' ? 'slim' : 'default') : 'default',
        uuid: await getUuidByName(p.name),
      }))
    );
    const user = request.currentUser;
    const canSign = await canSignUser(user!.last_sign_at);
    const hasPassword = !!user!.password;
    const [verification,verificationSettings,verificationReward]=await Promise.all([verificationOf(user!.uid),mojangConfiguration(),getOptionInt('mojang_verification_score_award',0)]);
    return reply.view('user/index', { ...base,
      announcementHtml: renderMarkdown(await getOptionLocalized('announcement', base.locale)), players: playerData, canSign, hasPassword, usage:await accountUsage(uid),
      launcherApiRoot:(config.publicOrigin||base.siteUrl||`${request.protocol}://${request.headers.host}`).replace(/\/+$/,'')+'/api/yggdrasil',
      minecraftVerified:!!verification?.verified,minecraftVerificationConfigured:verificationSettings.configured,minecraftVerificationReward:Math.max(0,verificationReward),
      scoreRuleMin: (await getOption('sign_score', '10,100')).split(',')[0], scoreRuleMax: (await getOption('sign_score', '10,100')).split(',')[1] ?? (await getOption('sign_score', '10,100')).split(',')[0] });
  });

  app.post('/user/sign', async (request, reply) => {
    if (!request.currentUser) return reply.code(401).send({ code: 1, message: '请先登录' });
    if (!request.checkCsrf((request.body as any)?.csrf ?? request.headers['x-csrf-token'] as string)) return reply.code(403).send({ code: 1, message: '会话已过期' });
    const user = request.currentUser;
    const result = await signUser(user);
    if (!result.ok) return reply.code(400).send({ code: 1, message: '今天已经签到过了' });
    return { code: 0, acquired: result.acquired, message: `签到成功,获得 ${result.acquired} 积分` };
  });

  // Navbar dark-mode toggle (legacy /toggle-dark-mode behaviour).
  app.post('/user/dark-mode', async (request, reply) => {
    if (!request.currentUser) return reply.code(401).send({ code: 1, message: '请先登录' });
    if (!request.checkCsrf((request.body as any)?.csrf)) return reply.code(403).send({ code: 1, message: '会话已过期' });
    const next = request.currentUser.is_dark_mode === 1 ? 0 : 1;
    await exec('UPDATE users SET is_dark_mode = ? WHERE uid = ?', [next, request.currentUser.uid]);
    return { code: 0, dark: next === 1 };
  });

  app.get('/user/profile', async (request, reply) => {
    if (!request.currentUser) return reply.redirect('/auth/login');
    return reply.view('user/profile', { ...(await pageContext(request)), error: null, providers: await loadProviders() });
  });

  app.post('/user/profile', async (request, reply) => {
    if (!request.currentUser) return reply.redirect('/auth/login');
    const body = (request.body ?? {}) as Record<string, string>;
    if (!request.checkCsrf(body.csrf)) return reply.code(403).view('error', { ...(await pageContext(request)), title: '认证', code: 403, message: '会话已过期，请刷新页面后重试' });
    const uid = request.currentUser.uid;
    const action = body.action;
    if (action === 'nickname') {
      if (await singlePlayerLimitEnabled()) return reply.code(403).view('user/profile', { ...(await pageContext(request)), error: '单角色模式下，昵称随角色名同步修改', providers: await loadProviders() });
      const nickname = String(body.nickname ?? '').trim().slice(0, 50);
      await exec('UPDATE users SET nickname = ? WHERE uid = ?', [nickname || request.currentUser.email.split('@')[0], uid]);
    } else if (action === 'password') {
      const current = String(body.current_password ?? '');
      const next = String(body.password ?? '');
      if (request.currentUser.password && !await checkUserPassword(request.currentUser, current)) {
        return reply.view('user/profile', { ...(await pageContext(request)), error: '当前密码不正确', providers: await loadProviders() });
      }
      if (next.length < 8 || Buffer.byteLength(next) > 72) {
        return reply.view('user/profile', { ...(await pageContext(request)), error: '新密码长度至少为 8 位', providers: await loadProviders() });
      }
      await changeUserPassword(uid, next);
      await request.setSession(uid);
    } else if (action === 'email') {
      const email = String(body.email ?? '').trim().toLowerCase();
      if (request.currentUser.password && !await checkUserPassword(request.currentUser, String(body.current_password || ''))) return reply.code(403).view('user/profile', { ...(await pageContext(request)), error: '修改邮箱需要输入当前密码', providers: await loadProviders() });
      const dup = await findUserByEmail(email);
      if (dup && dup.uid !== uid) {
        return reply.view('user/profile', { ...(await pageContext(request)), error: '该邮箱已被其他账户使用', providers: await loadProviders() });
      }
      const sent = await requestEmailChange(uid, email);
      return reply.view('auth/notice', { ...(await pageContext(request)), message: sent ? '验证邮件已发送至新邮箱，确认后生效' : '邮箱格式无效或邮件服务不可用，请联系管理员' });
    } else if (action === 'locale') {
      await saveLocale(request,reply,body.locale==='en'?'en':'zh_CN');
      if(body.dark_mode!==undefined)await exec('UPDATE users SET is_dark_mode=? WHERE uid=?',[body.dark_mode==='1'?1:0,uid]);
    } else if (action === 'avatar') {
      const avatarTid = parseInt(body.avatar ?? '0', 10) || 0;
      if (avatarTid > 0) {
        const texture = await findTextureByTid(avatarTid);
        if (!texture || !['steve','alex'].includes(texture.type) || (texture.uploader !== uid && !texture.public)) {
          return reply.view('user/profile', { ...(await pageContext(request)), error: '头像材质无效', providers: await loadProviders() });
        }
      }
      await exec('UPDATE users SET avatar = ? WHERE uid = ?', [avatarTid, uid]);
    }
    return reply.redirect('/user/profile');
  });

  // --- Players ------------------------------------------------------------------------
  app.get('/user/player', async (request, reply) => {
    if (!request.currentUser) return reply.redirect('/auth/login');
    const base = await pageContext(request);
    const players = await listPlayersOfUser(base.user!.uid);
    const closet = await closetOf(base.user!.uid);
    const playerData = await Promise.all(
      players.map(async (p) => ({
        pid: p.pid,
        name: p.name,
        skinTid: p.tid_skin > 0 ? p.tid_skin : null,
        capeTid: p.tid_cape > 0 ? p.tid_cape : null,
        skinHash: p.tid_skin > 0 ? (await findTextureByTid(p.tid_skin))?.hash ?? null : null,
        model: p.tid_skin > 0 ? ((await findTextureByTid(p.tid_skin))?.type === 'alex' ? 'slim' : 'default') : 'default',
        uuid: await getUuidByName(p.name),
      }))
    );
    const playerPreviews = await Promise.all(playerData.map(async p => ({ ...p, capeHash: p.capeTid ? (await findTextureByTid(p.capeTid))?.hash ?? null : null })));
    return reply.view('user/players', { ...base, players: playerPreviews, closet,usage:await accountUsage(base.user!.uid), scorePerPlayer: await getOption('score_per_player', '100') });
  });

  app.get('/user/closet', async (request, reply) => {
    if (!request.currentUser) return reply.redirect('/auth/login');
    const base = await pageContext(request);
    const players = await listPlayersOfUser(base.user!.uid);
    const closet = await closetOf(base.user!.uid);
    const q = request.query as Record<string,string>, page = pageNumber(q.page);
    const keyword = String(q.q ?? '').trim().slice(0,100), type = ['skin','cape','steve','alex'].includes(q.type) ? q.type : '';
    const filtered = closet.filter(item => (!type || item.type === type || type === 'skin' && item.type !== 'cape') && (!keyword || item.item_name.toLowerCase().includes(keyword.toLowerCase())));
    return reply.view('user/closet', { ...base, closet:filtered.slice((page - 1) * 20,page * 20), players,total:filtered.length,page,pages:Math.max(1,Math.ceil(filtered.length / 20)),keyword,type });
  });

  app.get('/user/connections', async (request, reply) => {
    if (!request.currentUser) return reply.redirect('/auth/login');
    const base = await pageContext(request);
    const grants = (await import('../services/oidc.js')).findExistingGrant;
    void grants;
    const rows = (await import('../db.js')).query as any;
    const grantRows = await rows('SELECT id, payload FROM yggc_grants');
    const clients = new Map<number, { id: number; name: string }>();
    const grantsOfUser: any[] = [];
    for (const row of grantRows) {
      const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
      if (Number(payload?.accountId) !== base.user!.uid) continue;
      const clientId = parseInt(payload.clientId, 10);
      if (!clients.has(clientId)) {
        const client = await queryOne('SELECT id, name FROM oauth_clients WHERE id = ?', [clientId]);
        if (client) clients.set(clientId, client as { id: number; name: string });
      }
      if (clients.has(clientId)) {
        grantsOfUser.push({ grantId: row.id, client: clients.get(clientId), scopes: payload.scopes ?? [], grantedAt: payload.iat });
      }
    }
    const methods = await loginMethods(base.user!.uid,request.currentUser!.password);
    return reply.view('user/connections', { ...base, grants: grantsOfUser, identities: methods.identities.map(identity=>({...identity,canUnlink:methods.canUnlink(identity.provider)})), providers: await loadProviders() });
  });

  // --- Skin library --------------------------------------------------------------
  app.get('/skinlib', async (request, reply) => {
    const base = await pageContext(request);
    const query = request.query as Record<string, string>;
    const page = Math.max(1, parseInt(query.page ?? '1', 10) || 1);
    const requestedType = query.type ?? query.filter;
    const type = (['steve', 'alex', 'cape', 'skin'].includes(requestedType ?? '') ? requestedType : undefined) as any;
    const sort = (['time', 'likes', 'tid'].includes(query.sort ?? '') ? query.sort : 'time') as any;
    const status = (['public', 'private'].includes(query.status ?? '') ? query.status : undefined) as any;
    const result = await skinlibSearch({
      keyword: query.keyword?.slice(0, 100),
      type,
      sort,
      status,
      uploader: Number.isSafeInteger(Number(query.uploader)) && Number(query.uploader) > 0 ? Number(query.uploader) : undefined,
      page,
      perPage: 24,
      viewer: base.user ? { uid: base.user.uid, admin: base.isAdmin } : null,
    });
    const items = result.items.map((item) => ({
      tid: item.tid,
      name: item.name,
      type: item.type,
      hash: item.hash,
      public: item.public === 1,
      likes: item.likes,
      uploader: item.uploader,
      nickname: (item as any).nickname,
    }));
    return reply.view('skinlib/index', {
      ...base,
      items,
      total: result.total,
      page,
      pages: Math.max(1, Math.ceil(result.total / 24)),
      filters: { keyword: query.keyword ?? '', type: type ?? '', sort: sort ?? 'time', status: status ?? '', uploader: query.uploader ?? '' },
    });
  });

  app.get('/skinlib/upload', async (request, reply) => {
    if (!request.currentUser) return reply.redirect('/auth/login?redirect=/skinlib/upload');
    const base = await pageContext(request);
    return reply.view('skinlib/upload', {
      ...base,
      scorePerStorage: await getOptionInt('score_per_storage', 3),
      privateScorePerStorage: await getOptionInt('private_score_per_storage', 25),
      closetItemCost: await getOptionInt('score_per_closet_item', 2),
      maxFileSize: await getOptionInt('max_upload_file_size', 1024),
      award: await getOptionInt('score_award_per_texture', 0),
      descriptionMaxLength: await descriptionLimit(),
      contentPolicyHtml: renderMarkdown(await getOption('content_policy','')),
    });
  });

  app.get('/skinlib/show/:tid', async (request, reply) => {
    const { tid } = request.params as { tid: string };
    const texture = await findTextureByTid(parseInt(tid, 10));
    const base = await pageContext(request);
    if (!texture) return reply.code(404).view('error', { ...base, title: '错误', code: 404, message: '材质不存在' });
    const isOwner = base.user?.uid === texture.uploader;
    if (!texture.public && !isOwner && !base.isAdmin) {
      const statusCode = parseInt(await getOption('status_code_for_private', '403'), 10) || 403;
      return reply.code(statusCode).view('error', { ...base, title: '错误', code: statusCode, message: '该材质为私有材质。' });
    }
    const description = await getDescription(texture.tid);
    const inCloset = base.user ? await queryOne('SELECT 1 FROM user_closet WHERE user_uid = ? AND texture_tid = ?', [base.user.uid, texture.tid]) : null;
    const players = base.user ? await listPlayersOfUser(base.user.uid) : [];
    return reply.view('skinlib/show', {
      ...base,
      texture: { ...texture, public: texture.public === 1 },
      isOwner,
      description,
      descriptionHtml: renderMarkdown(description),
      descriptionMaxLength: await descriptionLimit(),
      inCloset: !!inCloset,
      applyPlayers: players.map((p) => ({ pid: p.pid, name: p.name, applied: (texture.type === 'cape' ? p.tid_cape : p.tid_skin) === texture.tid })),
      allowDownload: await getOptionBool('allow_downloading_texture', false),
    });
  });

}

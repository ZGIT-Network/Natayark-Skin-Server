import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { exec, query as queryRows, queryOne, withTransaction } from '../db.js';
import { getOption, setOption } from '../services/option.js';
import { createClient } from '../services/oidc.js';
import { compileSearch, SearchError } from '../services/search.js';
import { pageNumber, siteChart, siteSummary } from '../services/site-data.js';
import { skinlibSearch } from '../services/texture.js';
import { isAdmin } from '../services/user.js';
import { randomToken } from '../util.js';
import { pageContext } from './page-context.js';

const reportStates = ['pending', 'accepted', 'rejected'] as const;

export function requireAdmin(request: FastifyRequest, reply: FastifyReply): boolean {
  if (isAdmin(request.currentUser)) return true;
  if (!request.currentUser) reply.redirect('/auth/login?redirect=' + encodeURIComponent(request.url));
  else reply.redirect('/user?notice=permission-denied');
  return false;
}

export async function registerAdminRoutes(app: FastifyInstance): Promise<void> {
  app.get('/admin', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const base = await pageContext(request);
    const [stats, chart, lastLog] = await Promise.all([
      siteSummary(), siteChart(), queryRows('SELECT * FROM ygg_log ORDER BY id DESC LIMIT 10'),
    ]);
    return reply.view('admin/index', { ...base, stats, chart, lastLog });
  });

  app.get('/admin/users', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const base = await pageContext(request);
    const query = request.query as Record<string, string>;
    const page = pageNumber(query.page),keyword=String(query.keyword??query.q??'').trim();
    let search;try{search=compileSearch('users',keyword,{numericIds:true,timezone:config.tz,defaultOrder:'`uid` ASC'});}catch(error){if(!(error instanceof SearchError))throw error;return reply.code(422).view('admin/users',{...base,users:[],total:0,page,pages:1,keyword,searchError:error.message});}
    const {where,params}=search;
    const total = (await queryOne<{ c: number }>(`SELECT COUNT(*) AS c FROM users ${where}`, params))?.c ?? 0;
    const users = await queryRows(
      `SELECT uid, email, nickname, score, permission, verified, register_at, last_sign_at FROM users ${where} ORDER BY ${search.orderBy} LIMIT 20 OFFSET ?`,
      [...params, (page - 1) * 20]
    );
    return reply.view('admin/users', { ...base, users, total, page, pages: Math.max(1, Math.ceil(total / 20)), keyword,searchError:null });
  });

  app.get('/admin/players', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const base = await pageContext(request);
    const query = request.query as Record<string, string>;
    const page = pageNumber(query.page),keyword=String(query.keyword??query.q??'').trim();
    let search;try{search=compileSearch('players',keyword,{alias:'p',numericIds:true,timezone:config.tz,defaultOrder:'p.pid ASC'});}catch(error){if(!(error instanceof SearchError))throw error;return reply.code(422).view('admin/players',{...base,players:[],total:0,page,pages:1,keyword,searchError:error.message});}
    const {where,params}=search;
    const total = (await queryOne<{ c: number }>(`SELECT COUNT(*) AS c FROM players p ${where}`, params))?.c ?? 0;
    const players = await queryRows(
      `SELECT p.*, u.email FROM players p LEFT JOIN users u ON u.uid = p.uid ${where} ORDER BY ${search.orderBy} LIMIT 20 OFFSET ?`,
      [...params, (page - 1) * 20]
    );
    return reply.view('admin/players', { ...base, players, total, page, pages: Math.max(1, Math.ceil(total / 20)), keyword,searchError:null });
  });

  app.get('/admin/textures', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const base = await pageContext(request);
    const query = request.query as Record<string, string>;
    const page = Math.max(1, parseInt(query.page ?? '1', 10) || 1);
    const result = await skinlibSearch({
      keyword: query.keyword?.slice(0, 100),
      type: ['skin','steve','alex','cape'].includes(query.type) ? query.type as any : undefined,
      sort: ['time','likes','tid'].includes(query.sort) ? query.sort as any : 'time',
      status: ['public','private'].includes(query.status) ? query.status as any : undefined,
      uploader: Number.isSafeInteger(Number(query.uploader)) && Number(query.uploader) > 0 ? Number(query.uploader) : undefined,
      page,
      perPage: 20,
      viewer: { uid: base.user!.uid, admin: true },
    });
    return reply.view('admin/textures', { ...base, items: result.items, total: result.total, page, pages: Math.max(1, Math.ceil(result.total / 20)), filters: { keyword: query.keyword ?? '', type: query.type ?? '', sort: query.sort ?? 'time', status: query.status ?? '', uploader: query.uploader ?? '' } });
  });

  app.get('/admin/reports', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const base = await pageContext(request);
    const query = request.query as Record<string, string>;
    const keyword = String(query.keyword ?? query.q ?? '').trim();
    const page = pageNumber(query.page);
    const status = reportStates.find(value => value === query.status) ?? '';
    const context = { ...base, keyword, page, status, reportStates };
    let search;
    try {
      search = compileSearch('reports', keyword, { alias: 'r', numericIds: true, timezone: config.tz, defaultOrder: 'r.status ASC, r.id DESC' });
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      return reply.code(422).view('admin/reports', { ...context, reports: [], total: 0, pages: 1, searchError: error.message });
    }
    const where = status ? (search.where ? search.where + ' AND r.status = ?' : 'WHERE r.status = ?') : search.where;
    const params = status ? [...search.params, reportStates.indexOf(status)] : search.params;
    const total = (await queryOne<{ c: number }>(`SELECT COUNT(*) AS c FROM reports r ${where}`, params))?.c ?? 0;
    const reports = await queryRows(
      `SELECT r.*, t.name AS texture_name FROM reports r LEFT JOIN textures t ON t.tid = r.tid ${where} ORDER BY ${search.orderBy} LIMIT 20 OFFSET ?`,
      [...params, (page - 1) * 20],
    );
    return reply.view('admin/reports', { ...context, reports, total, pages: Math.max(1, Math.ceil(total / 20)), searchError: null });
  });

  app.get('/admin/clients', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const base = await pageContext(request);
    const clients = await queryRows('SELECT id, name, secret, redirect, revoked, created_at FROM oauth_clients ORDER BY id ASC');
    reply.header('Cache-Control', 'private, no-store');
    return reply.view('admin/clients', { ...base, clients, sharedClientId: await getOption('ygg_shared_client_id', ''), error: null });
  });

  app.post('/admin/clients', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const body = (request.body ?? {}) as Record<string, string>;
    if (!request.checkCsrf(body.csrf)) return reply.code(403).send('CSRF 校验失败');
    const action = body.action;
    if (action === 'create') {
      const name = String(body.name ?? '').trim().slice(0, 100) || '未命名应用';
      const secret = body.public_client === '1' ? null : randomToken(48);
      const redirects = String(body.redirect ?? '')
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean);
      await createClient({ name, secret, redirects, ownerId: request.currentUser!.uid });
    } else if (action === 'delete') {
      const id = parseInt(body.client_id ?? '0', 10);
      await withTransaction(async () => {
        await exec('UPDATE oauth_clients SET revoked = 1 WHERE id = ?', [id]);
        await exec('UPDATE oauth_access_tokens SET revoked = 1 WHERE client_id = ? AND revoked = 0', [id]);
      });
    } else if (action === 'set_shared') {
      await setOption('ygg_shared_client_id', String(body.shared_client_id ?? '').trim());
    }
    return reply.redirect('/admin/clients');
  });

  app.get('/admin/ygg-log', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const base = await pageContext(request);
    const query = request.query as Record<string, string>;
    const page = Math.max(1, parseInt(query.page ?? '1', 10) || 1);
    const total = (await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM ygg_log'))?.c ?? 0;
    const logs = await queryRows(
      'SELECT * FROM ygg_log ORDER BY id DESC LIMIT 50 OFFSET ?',
      [(page - 1) * 50]
    );
    return reply.view('admin/ygg-log', { ...base, logs, total, page, pages: Math.max(1, Math.ceil(total / 50)) });
  });
}

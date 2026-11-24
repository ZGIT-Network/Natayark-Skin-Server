import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { exec, query, pool } from '../src/db.js';
import { registerUser } from '../src/services/user.js';
import { setSessionCookie } from '../src/services/session.js';
import { APPEARANCE_DEFAULTS } from '../src/services/theme.js';
import { getOption, loadOptions, setOption } from '../src/services/option.js';

test('admin appearance: validated persistence, homepage layouts and public isolation', { skip: !config.db.tablePrefix.startsWith('dev_') }, async t => {
  const app = await createApp();
  const keys = [...Object.keys(APPEARANCE_DEFAULTS), 'home_pic_url','fixed_bg','hide_intro','transparent_navbar','copyright_text'];
  const placeholders = keys.map(() => '?').join(',');
  const before = await query<{ id:number; option_name:string; option_value:string }>(`SELECT id,option_name,option_value FROM options WHERE option_name IN (${placeholders})`, keys);
  let uid = 0, name = 'Theme' + crypto.randomBytes(4).toString('hex'), cookie = '';
  try {
    const user = await registerUser({ email: name + '@example.test', player_name: name, verified: true });
    assert.ok(user.ok);
    uid = user.user.uid;
    await exec('UPDATE users SET permission=2 WHERE uid=?', [uid]);
    await setSessionCookie({ setCookie(key:string,value:string) { cookie = key + '=' + value; } } as any, uid);
    const settings = await app.inject({ url:'/admin/settings/appearance', headers:{cookie} });
    assert.equal(settings.statusCode, 200);
    assert.match(settings.body, /name="theme_primary"/);
    const csrf = /name="csrf" value="([^"]+)"/.exec(settings.body)?.[1];
    assert.ok(csrf);
    const post = (extra:Record<string,string>, authenticated = true) => app.inject({ method:'POST', url:'/admin/settings', headers: authenticated ? {cookie} : {}, payload:{action:'appearance',csrf,...extra} });
    await t.test('unauthorized and invalid writes do not change colors', async () => {
      const old = await getOption('theme_primary');
      const anonymous = await post({theme_primary:'#ff0000'}, false);
      assert.notEqual(anonymous.headers.location, '/admin/settings?saved=1#appearance');
      const invalid = await post({theme_primary:'</style>',home_layout:'classic'});
      assert.match(String(invalid.headers.location), /appearance-invalid/);
      const invalidUrl = await post({theme_primary:'#ff0000',home_pic_url:'javascript:alert(1)'});
      assert.match(String(invalidUrl.headers.location), /appearance-invalid/);
      const invalidRadius = await post({theme_primary:'#ff0000',theme_radius:'999px'});
      assert.match(String(invalidRadius.headers.location), /appearance-invalid/);
      assert.equal(await getOption('theme_primary'), old);
    });
    await t.test('saved colors and layout render on subsequent public requests', async () => {
      const saved = await post({theme_primary:'#7847bf',theme_primary_dark:'#c9adff',theme_background:'#f7f3fc',theme_background_dark:'#1c1628',theme_default_mode:'system',theme_radius:'large',home_layout:'minimal',home_show_recent:'false',home_pic_url:'/app/bg.webp'});
      assert.equal(saved.headers.location, '/admin/settings?saved=1#appearance');
      const page = await app.inject('/');
      assert.equal(page.statusCode, 200);
      assert.match(page.body, /--primary:#7847bf/);
      assert.match(page.body, /--primary:#c9adff/);
      assert.match(page.body, /--radius:10px/);
      assert.equal(await getOption('theme_radius'), 'large');
      assert.match(page.body, /home-page home-minimal/);
      assert.doesNotMatch(page.body, /id="recent-title"/);
      assert.match(page.body, /prefers-color-scheme: dark/);
    });
    await t.test('all four previews work for admins and cannot override public layout', async () => {
      for (const layout of ['split','classic','gallery','minimal']) {
        const preview = await app.inject({url:'/?layout_preview=' + layout, headers:{cookie}});
        assert.equal(preview.statusCode, 200);
        assert.ok(preview.body.includes('home-page home-' + layout));
        assert.match(preview.body, /首页样式预览/);
      }
      const anonymous = await app.inject('/?layout_preview=classic');
      assert.match(anonymous.body, /home-page home-minimal/);
      assert.doesNotMatch(anonymous.body, /首页样式预览/);
      const reloaded = await app.inject({url:'/admin/settings/appearance',headers:{cookie}});
      assert.match(reloaded.body, /value="#7847bf"/);
      assert.match(reloaded.body, /value="minimal" checked/);
      assert.match(reloaded.body, /value="large" data-radius="10" selected/);
    });
    await t.test('saved colors from the previous palette remain configurable', async () => {
      const saved = await post({theme_primary:'#335cdb',theme_primary_dark:'#9bb7ff',theme_background:'#f4f6fb',theme_background_dark:'#111725'});
      assert.equal(saved.headers.location, '/admin/settings?saved=1#appearance');
      const page = await app.inject('/');
      for (const color of ['--primary:#335cdb','--primary:#9bb7ff','--background:#f4f6fb','--background:#111725']) assert.ok(page.body.includes(color), color);
      const reloaded = await app.inject({url:'/admin/settings/appearance',headers:{cookie}});
      for (const color of ['#335cdb','#9bb7ff','#f4f6fb','#111725']) assert.ok(reloaded.body.includes('value="' + color + '"'), color);
    });
    await t.test('theme and homepage have independent saves', async () => {
      const homeLayout = await getOption('home_layout');
      const response = await app.inject({
        method: 'POST', url: '/admin/settings/appearance', headers: { cookie },
        payload: { csrf, settings_form: 'theme', theme_radius: 'small', home_layout: 'gallery' },
      });
      assert.equal(response.statusCode, 303);
      assert.equal(response.headers.location, '/admin/settings/appearance?saved=1');
      assert.equal(await getOption('theme_radius'), 'small');
      assert.equal(await getOption('home_layout'), homeLayout);
    });
    await t.test('operator copyright and project attribution coexist on every page shell', async () => {
      await setOption('copyright_text', 'Operator copyright fixture');
      for (const [url, authenticated] of [['/',false], ['/skinlib',false], ['/auth/login',false], ['/connect/device',false], ['/user',true], ['/admin/settings',true]] as const) {
        const page = await app.inject({url,headers: authenticated ? {cookie} : {}});
        assert.equal(page.statusCode, 200, url);
        assert.match(page.body, /Operator copyright fixture/, url);
        assert.match(page.body, /class="product-credit">Powered by /, url);
        assert.match(page.body, /href="https:\/\/github\.com\/ZGIT-Network\/Natayark-Skin-Server" target="_blank" rel="noopener noreferrer"/, url);
        assert.equal((page.body.match(/class="product-credit"/g) ?? []).length, 1, url);
      }
    });
  } finally {
    await exec(`DELETE FROM options WHERE option_name IN (${placeholders})`, keys);
    for (const row of before) await exec('INSERT INTO options (id,option_name,option_value) VALUES (?,?,?)', [row.id,row.option_name,row.option_value]);
    await loadOptions(true);
    if (uid) {
      await exec('DELETE FROM `uuid` WHERE name=?',[name]); await exec('DELETE FROM players WHERE uid=?',[uid]);
      await exec('DELETE FROM mcn_web_sessions WHERE user_id=?',[uid]); await exec('DELETE FROM users WHERE uid=?',[uid]);
    }
    await app.close(); await pool.end();
  }
});

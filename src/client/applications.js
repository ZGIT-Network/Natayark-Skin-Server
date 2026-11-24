import { listenWith } from './dom.js';
import { requestJson } from './request.js';

let active;

function mount() {
  unmount();
  var form = document.getElementById('create-client');
  var tokenForm = document.getElementById('create-personal-token');
  if (!form && !tokenForm) return;
  var scope=active=new AbortController();
  const on = listenWith(scope.signal);
  function refresh(){if(!scope.signal.aborted){if(window.SiteNavigation)window.SiteNavigation.refresh();else location.reload();}}

  var message = document.getElementById('client-message');

  if (form) {
    on(form, 'submit', async function (event) {
      event.preventDefault();
      if (message) message.textContent = '';
      var button = form.querySelector('[type="submit"]');
      if (button) button.disabled = true;
      try {
        await requestJson('POST', '/oauth/clients', Object.fromEntries(new FormData(form)));
        refresh();
      } catch (error) {
        if (message) message.textContent = error.message;
        if (window.UI) window.UI.toast(error.message, 'error');
        if (button) button.disabled = false;
      }
    });
  }

  on(document, 'click', async function (event) {
    var button = event.target.closest('[data-revoke-client]');
    if (!button) return;
    var confirmed = window.UI
      ? await window.UI.confirm({ title: '撤销应用', description: '撤销该应用及其所有访问令牌？', confirmText: '撤销', danger: true })
      : window.confirm('撤销该应用及其所有访问令牌？');
    if (!confirmed) return;
    try {
      await requestJson('DELETE', '/oauth/clients/' + encodeURIComponent(button.getAttribute('data-revoke-client')));
      refresh();
    } catch (error) {
      if (message) message.textContent = error.message;
      if (window.UI) window.UI.toast(error.message, 'error');
    }
  });
  if (tokenForm) on(tokenForm, 'submit',async function (event) {
    event.preventDefault(); var button = tokenForm.querySelector('[type="submit"]'); button.disabled = true;
    try {
      var data = await requestJson('POST','/oauth/personal-access-tokens',{scopes:new FormData(tokenForm).getAll('scopes')});
      if(scope.signal.aborted)return;
      tokenForm.querySelector('[data-new-token]').value = data.accessToken;
      tokenForm.querySelector('[data-token-result]').hidden = false;
      if(window.UI)window.UI.message.success('令牌已创建，请复制保存');
    } catch(error) {if(window.UI)window.UI.message.error(error.message);}
    finally {button.disabled = false;}
  });
  on(document, 'click',async function (event) {
    var copy = event.target.closest('[data-copy-new-token]'), revoke = event.target.closest('[data-revoke-token]');
    try {
      if(copy){await window.UI.copy(tokenForm.querySelector('[data-new-token]').value);if(window.UI)window.UI.message.success('令牌已复制');}
      if(revoke){
        if(!await window.UI.confirm({title:'撤销访问令牌',description:'使用该令牌的脚本会立即失去访问权限。',confirmText:'撤销',danger:true}))return;
        await requestJson('DELETE','/oauth/personal-access-tokens/' + encodeURIComponent(revoke.dataset.revokeToken));
        if(window.UI)window.UI.message.success('令牌已撤销');revoke.closest('tr').remove();
      }
    }catch(error){if(window.UI)window.UI.message.error(error.message);}
  });
  function clearToken(){if(tokenForm){tokenForm.querySelector('[data-new-token]').value='';tokenForm.querySelector('[data-token-result]').hidden=true;}}
  on(window, 'pagehide',clearToken);
  on(document,'site:before-render',clearToken);
}

function unmount() {
  active?.abort();
  active = undefined;
}

export const ApplicationActions = { mount, unmount };

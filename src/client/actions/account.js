export function initAccount({ on, signal, api, confirmAction, showMessage, navigate }) {
  document.querySelectorAll('form[data-action="unlink-identity"]').forEach(function (form) {
    on(form, 'submit', async function (event) {
      event.preventDefault();
      if (!await confirmAction({title:'解除绑定',description:'确认解除此第三方账号与本站的绑定？',danger:true})) return;
      var button=form.querySelector('[type="submit"]'); button.disabled=true;
      try {
        var response=await fetch(form.action,{method:'POST',credentials:'same-origin',headers:{Accept:'application/json'},body:new URLSearchParams(new FormData(form))});
        var data=await response.json();
        if(!response.ok||data.code===1)throw new Error(data.message||'解绑失败');
        navigate('/user/connections?notice=unlinked');
      } catch(error) { button.disabled=false; showMessage(error.message, true); }
    });
  });

  var quote = document.querySelector('[data-site-quote]');
  if(quote)fetch('/user/quote',{credentials:'same-origin',signal:signal}).then(function(response){return response.ok&&response.status!==204?response.json():null;}).then(function(data){if(!signal.aborted&&data&&typeof data.text==='string'){var english=document.documentElement.lang==='en';quote.textContent=data.text;quote.title=(english?'Source: ':'来源：')+data.source+(data.stale?(english?' (cached or fallback)':'（缓存或备用内容）'):'');}}).catch(function(){});

  /* --- Sign-in bonus --------------------------------------------------------- */
  var signBtn = document.getElementById('sign-btn');
  function refreshUsage() {
    var container=document.querySelector('[data-account-usage]');
    if(!container)return;
    fetch('/user/usage',{credentials:'same-origin',signal:signal}).then(function(response){return response.ok?response.json():null;}).then(function(data){
      if(!data||signal.aborted)return;
      container.querySelectorAll('[data-usage-value]').forEach(function(node){var path=node.dataset.usageValue.split('.'),value=data[path[0]];if(path[1])value=value[path[1]];node.textContent=value===null?'∞':String(value);});
      container.querySelectorAll('[data-usage-progress]').forEach(function(node){var item=data[node.dataset.usageProgress];node.hidden=item.limit===null;node.max=Math.max(1,item.limit||1);node.value=Math.min(item.used,node.max);});
    }).catch(function(){});
  }
  if (signBtn) {
    on(signBtn, 'click', function () {
      signBtn.disabled = true;
      api('POST', '/user/sign').then(function (data) {
        showMessage(data.message || '签到成功');
        var score = document.querySelector('[data-user-score]');
        if (score) score.textContent = String(parseInt(score.textContent, 10) + data.acquired);
        refreshUsage();
        var message = document.getElementById('sign-msg');
        if (message) message.textContent = '今天已签到';
      }).catch(function (error) {
        signBtn.disabled = false;
        showMessage(error.message, true);
      });
    });
  }

  document.querySelectorAll('[data-notification-id]').forEach(function (item) {
    on(item, 'toggle', function () {
      if (!item.open || item.dataset.unread !== 'true' || item.dataset.readPending === 'true') return;
      item.dataset.readPending = 'true';
      api('POST','/user/notifications/' + item.dataset.notificationId).then(function () {
        item.dataset.unread = 'false'; item.querySelector('[data-read-state]').textContent = '已读';
      }).catch(function (error) { showMessage(error.message,true); }).finally(function () { item.dataset.readPending = 'false'; });
    });
  });

  document.querySelectorAll('[data-refresh-captcha]').forEach(function(button){on(button, 'click',function(){button.querySelector('img').src='/auth/captcha?refresh='+Date.now();});});
}

export function accountActions({ api, showMessage, refreshPage }) {
  return {
    async "read-all-notifications"(element) {
      element.disabled = true;
      try { var read = await api('POST','/user/notifications/all'); showMessage(read.message); refreshPage(); }
      finally { element.disabled = false; }
    },
  };
}

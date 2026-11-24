export function initManagement({ on, api, showMessage, formError, closeDialogOf, confirmAction, refreshPage }) {
  /* --- Inline admin selects -------------------------------------------------- */
  on(document, 'change', function (event) {
    var select = event.target.closest('[data-action="admin-set-user"]');
    if (!select) return;
    api('PUT', '/api/admin/user/' + select.getAttribute('data-uid'), {
      field: select.getAttribute('data-field'),
      value: select.value,
    }).then(function (data) {
      showMessage(data.message || '已更新');
    }).catch(function (error) {
      showMessage(error.message, true);
      refreshPage();
    });
  });

  /* --- Admin user form ------------------------------------------------------- */
  document.querySelectorAll('form[data-action="admin-save-user"]').forEach(function (form) {
    on(form, 'submit', function (event) {
      event.preventDefault();
      var uid = form.dataset.uid;
      if (!uid) return;
      var updates = [
        { field: 'email', value: form.querySelector('[name="email"]').value },
        { field: 'nickname', value: form.querySelector('[name="nickname"]').value },
        { field: 'score', value: form.querySelector('[name="score"]').value },
      ];
      var password = form.querySelector('[name="password"]').value;
      if (password) updates.push({ field: 'password', value: password });
      Promise.all(updates.map(function (update) {
        return api('PUT', '/api/admin/user/' + uid, update);
      })).then(function () {
        showMessage('已保存');
        closeDialogOf(form);
        refreshPage();
      }).catch(function (error) {
        formError(form, error.message);
      });
    });
  });

  /* --- Admin player form ----------------------------------------------------- */
  document.querySelectorAll('form[data-action="admin-save-player"]').forEach(function (form) {
    on(form, 'submit', function (event) {
      event.preventDefault();
      var pid = form.dataset.pid;
      if (!pid) return;
      var updates = [
        { field: 'name', value: form.querySelector('[name="name"]').value },
        { field: 'owner', value: form.querySelector('[name="uid"]').value },
        { field: 'skin', value: form.querySelector('[name="skin"]').value },
        { field: 'cape', value: form.querySelector('[name="cape"]').value },
      ];
      Promise.all(updates.map(function (update) {
        return api('PUT', '/api/admin/player/' + pid, update);
      })).then(function () {
        showMessage('已保存');
        closeDialogOf(form);
        refreshPage();
      }).catch(function (error) {
        formError(form, error.message);
      });
    });
  });

  document.querySelectorAll('form[data-action="send-notification"]').forEach(function (form) {
    var receiver = form.elements.receiver;
    on(receiver, 'change', function () {
      form.querySelectorAll('[data-recipient]').forEach(function (field) { field.hidden = field.dataset.recipient !== receiver.value; });
    });
    on(form, 'submit', async function (event) {
      event.preventDefault();
      var button = form.querySelector('[type="submit"]'); button.disabled = true;
      var errorField = form.querySelector('[data-form-error]'); if (errorField) errorField.classList.add('hidden');
      try {
        if (['all','normal'].indexOf(receiver.value) >= 0 && !await confirmAction({title:'确认群发通知',description:'将向' + (receiver.value === 'all' ? '全站用户' : '所有普通用户') + '发送这条通知，确认发送？',confirmText:'发送通知'})) return;
        var result = await api('POST','/api/admin/notifications',Object.fromEntries(new FormData(form)));
        showMessage('已向 ' + result.sent + ' 位用户发送通知');
      } catch (error) { formError(form,error.message); }
      finally { button.disabled = false; }
    });
  });
  document.querySelectorAll('form[data-action="admin-add-closet"]').forEach(function (form) {
    on(form, 'submit', async function (event) {
      event.preventDefault(); var button = form.querySelector('[type="submit"]'); button.disabled = true;
      try { var result = await api('POST','/api/admin/closet/' + form.dataset.owner,{tid:Number(form.elements.tid.value)}); showMessage(result.message); refreshPage(); }
      catch (error) { button.disabled = false; showMessage(error.message,true); }
    });
  });
}

export function managementActions({ api, confirmAction, showMessage, refreshPage }) {
  return {
    async "review-report"(element) {
      var approve = element.getAttribute('data-approve') === '1';
      if (approve) {
        var confirmApprove = await confirmAction({ title: '同意举报', description: '确认同意举报并删除该材质？', confirmText: '同意并删除', danger: true });
        if (!confirmApprove) return;
      }
      var reviewed = await api('POST', '/api/admin/report/' + element.getAttribute('data-id') + '/review', { approve: approve ? '1' : '0' });
      showMessage(reviewed.message || '已处理');
      refreshPage();
    },
    async "admin-edit-user"(element) {
      var userDialog = document.getElementById('dialog-edit-user');
      if (!userDialog) return;
      document.getElementById('edit-user-uid').textContent = '#' + element.getAttribute('data-uid');
      var userForm = userDialog.querySelector('form');
      userForm.dataset.uid = element.getAttribute('data-uid');
      userForm.querySelector('[name="email"]').value = element.getAttribute('data-email') || '';
      userForm.querySelector('[name="nickname"]').value = element.getAttribute('data-nickname') || '';
      userForm.querySelector('[name="score"]').value = element.getAttribute('data-score') || '0';
      userForm.querySelector('[name="password"]').value = '';
      var userError = userForm.querySelector('[data-form-error]');
      if (userError) userError.classList.add('hidden');
      window.UI.showDialog(userDialog);
    },
    async "admin-delete-user"(element) {
      var removeUser = await confirmAction({ title: '删除用户', description: '确认删除该用户？其角色与衣柜将一并删除。', confirmText: '删除', danger: true });
      if (!removeUser) return;
      var userDeleted = await api('DELETE', '/api/admin/user/' + element.getAttribute('data-uid'));
      showMessage(userDeleted.message || '用户已删除');
      refreshPage();
    },
    async "admin-edit-player"(element) {
      var playerDialog = document.getElementById('dialog-edit-player');
      if (!playerDialog) return;
      document.getElementById('edit-player-pid').textContent = '#' + element.getAttribute('data-pid');
      var playerForm = playerDialog.querySelector('form');
      playerForm.dataset.pid = element.getAttribute('data-pid');
      playerForm.querySelector('[name="name"]').value = element.getAttribute('data-name') || '';
      playerForm.querySelector('[name="uid"]').value = element.getAttribute('data-uid') || '0';
      playerForm.querySelector('[name="skin"]').value = element.getAttribute('data-skin') || '0';
      playerForm.querySelector('[name="cape"]').value = element.getAttribute('data-cape') || '0';
      var playerError = playerForm.querySelector('[data-form-error]');
      if (playerError) playerError.classList.add('hidden');
      window.UI.showDialog(playerDialog);
    },
    async "admin-delete-player"(element) {
      var removePlayer = await confirmAction({ title: '删除角色', description: '确认删除该角色？', confirmText: '删除', danger: true });
      if (!removePlayer) return;
      var playerDeleted = await api('DELETE', '/api/admin/player/' + element.getAttribute('data-pid'));
      showMessage(playerDeleted.message || '角色已删除');
      refreshPage();
    },
    async "admin-delete-texture"(element) {
      var removeTextureAdmin = await confirmAction({ title: '删除材质', description: '确认删除该材质？', confirmText: '删除', danger: true });
      if (!removeTextureAdmin) return;
      var adminTextureDeleted = await api('DELETE', '/api/skinlib/' + element.getAttribute('data-tid'));
      showMessage(adminTextureDeleted.message || '材质已删除');
      refreshPage();
    },
  };
}

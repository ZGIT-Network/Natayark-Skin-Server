export function initPlayers({ on, api, closeDialogOf, formError, refreshPage }) {
  document.querySelectorAll('form[data-action="add-player"]').forEach(function (form) {
    on(form, 'submit', function (event) {
      event.preventDefault();
      var input = form.querySelector('[name="name"]');
      var name = input ? input.value.trim() : '';
      if (!name) return;
      var submit = form.querySelector('[type="submit"]');
      if (submit) submit.disabled = true;
      api('POST', '/api/player', { name: name }).then(function () {
        closeDialogOf(form);
        refreshPage();
      }).catch(function (error) {
        if (submit) submit.disabled = false;
        formError(form, error.message);
      });
    });
  });
}

export function playerActions({ api, confirmAction, promptAction, showMessage, closeDialogOf, refreshPage }) {
  return {
    async "rename-player"(element) {
      var newName = await promptAction({
        title: '重命名角色', label: '新的角色名', value: element.getAttribute('data-name') || '', maxLength: 16,
      });
      if (!newName) return;
      var renamed = await api('PUT', '/api/player/' + element.getAttribute('data-pid') + '/name', { name: newName });
      showMessage(renamed.message || '重命名成功');
      refreshPage();
    },
    async "delete-player"(element) {
      var deleteName = element.getAttribute('data-name') || '该角色';
      var confirmed = await confirmAction({
        title: '删除角色',
        description: '确认删除角色「' + deleteName + '」？此操作不可撤销。',
        confirmText: '删除',
        danger: true,
      });
      if (!confirmed) return;
      var deleted = await api('DELETE', '/api/player/' + element.getAttribute('data-pid'));
      showMessage(deleted.message || '角色已删除');
      refreshPage();
    },
    async "use-texture"(element) {
      var pid = element.getAttribute('data-pid');
      var type = element.getAttribute('data-type');
      var tid = parseInt(element.getAttribute('data-tid'), 10);
      var body = type === 'cape' ? { cape: tid } : { skin: tid };
      var used = await api('PUT', '/api/player/' + pid + '/textures', body);
      showMessage(used.message || '材质已更新');
      closeDialogOf(element);
      refreshPage();
    },
    async "clear-texture"(element) {
      var cleared = await api('DELETE', '/api/player/' + element.getAttribute('data-pid') + '/textures/' + element.getAttribute('data-type'));
      showMessage(cleared.message || '材质已清除');
      closeDialogOf(element);
      refreshPage();
    },
    async "apply-texture"(element) {
      element.disabled = true;
      var applyType = element.getAttribute('data-type');
      var applyBody = applyType === 'cape'
        ? { cape: parseInt(element.getAttribute('data-tid'), 10) }
        : { skin: parseInt(element.getAttribute('data-tid'), 10) };
      var applied;
      try {
        applied = await api('PUT', '/api/player/' + element.getAttribute('data-pid') + '/textures', applyBody);
      } catch (error) {
        element.disabled = false;
        throw error;
      }
      element.textContent = element.getAttribute('data-player-name') + ' · 已应用';
      showMessage(applied.message || '材质已应用');
    },
  };
}

export function initTextures({ on, signal, api, showMessage, formError, closeDialogOf, navigate, refreshPage }) {
  document.querySelectorAll('form[data-action="texture-model"]').forEach(function (form) {
    on(form, 'submit', function (event) {
      event.preventDefault();
      var button = form.querySelector('[type="submit"]');
      button.disabled = true;
      api('PUT', '/texture/' + form.dataset.tid + '/type', { type: form.elements.type.value }).then(function () {
        showMessage('皮肤模型已更新'); refreshPage();
      }).catch(function (error) { button.disabled = false; showMessage(error.message, true); });
    });
  });
  document.querySelectorAll('form[data-action="save-description"]').forEach(function (form) {
    on(form, 'submit', function (event) {
      event.preventDefault();
      var submit = form.querySelector('[type="submit"]'); submit.disabled = true;
      api('PUT', '/api/skinlib/' + form.dataset.tid + '/description', {
        description: form.querySelector('[name="description"]').value,
      }).then(function (data) {
        showMessage(data.message || '已保存');
        const description = document.getElementById('texture-description');
        if (!description || signal.aborted) return;
        description.innerHTML = data.html || '<p class="text-muted-foreground">暂无描述</p>';
      }).catch(function (error) {
        showMessage(error.message, true);
      }).finally(function () { submit.disabled = false; });
    });
  });

  /* --- Report form ----------------------------------------------------------- */
  document.querySelectorAll('form[data-action="submit-report"]').forEach(function (form) {
    on(form, 'submit', function (event) {
      event.preventDefault();
      api('POST', '/api/skinlib/' + form.dataset.tid + '/report', {
        reason: form.querySelector('[name="reason"]').value,
      }).then(function (data) {
        showMessage(data.message || '举报已提交');
        closeDialogOf(form);
        refreshPage();
      }).catch(function (error) {
        formError(form, error.message);
      });
    });
  });

  /* --- Upload ---------------------------------------------------------------- */
  var uploadForm = document.getElementById('upload-form');
  if (uploadForm) {
    var uploadFile = uploadForm.querySelector('[name="file"]');
    var uploadName = uploadForm.querySelector('[name="name"]');
    var uploadType = uploadForm.querySelector('[name="type"]');
    var uploadModel = uploadForm.querySelector('[name="model"]');
    var estimate = document.getElementById('upload-estimate');
    function updateUploadEstimate() {
      uploadModel.disabled = uploadType.value === 'cape';
      var file = uploadFile.files && uploadFile.files[0];
      if (!estimate) return;
      estimate.hidden = !file;
      if (!file) return;
      var size = Math.ceil(file.size / 1024);
      var visibility = uploadForm.querySelector('[name="public"]:checked');
      var rate = Number(visibility && visibility.value === '1' ? uploadForm.dataset.publicStorage : uploadForm.dataset.privateStorage);
      var cost = size * rate + Number(uploadForm.dataset.closetCost);
      var possibleAward = Math.max(0, Number(uploadForm.dataset.uploadAward));
      var insufficient = cost - possibleAward > Number(uploadForm.dataset.score);
      estimate.textContent = '文件 ' + size + ' KB · 存储与衣柜费用 ' + cost + ' 积分' + (possibleAward ? '，符合首次内容及每日次数规则时可抵扣奖励 ' + possibleAward + ' 积分' : '') + (insufficient ? '，当前积分不足。' : '。');
      estimate.classList.toggle('text-destructive', insufficient);
      estimate.classList.toggle('text-muted-foreground', !insufficient);
    }
    on(uploadFile, 'change', function () {
      var file = uploadFile.files && uploadFile.files[0];
      if (file && !uploadName.value.trim()) uploadName.value = file.name.replace(/\.png$/i, '').slice(0, 50);
    });
    on(uploadForm, 'change', updateUploadEstimate);
    updateUploadEstimate();
    on(uploadForm, 'submit', function (event) {
      event.preventDefault();
      var errorElement = document.getElementById('upload-error');
      if (errorElement) errorElement.classList.add('hidden');
      var data = new FormData(uploadForm);
      data.append('csrf', window.__CSRF || '');
      var button = uploadForm.querySelector('[type="submit"]');
      if (button) button.disabled = true;
      fetch('/api/skinlib', { method: 'POST', body: data, credentials: 'same-origin' })
        .then(function (response) { return response.json(); })
        .then(function (result) {
          if (result.code === 0 && result.redirect) {
            navigate(result.redirect);
          } else if (result.code === 2 && result.redirect) {
            showMessage(result.message || '该材质已存在');
            navigate(result.redirect);
          } else {
            throw new Error(result.message || '上传失败');
          }
        })
        .catch(function (error) {
          if (errorElement) {
            errorElement.textContent = error.message;
            errorElement.classList.remove('hidden');
          }
          showMessage(error.message, true);
          if (button) button.disabled = false;
        });
    });
  }
}

export function textureActions({ api, confirmAction, promptAction, showMessage, navigate, refreshPage }) {
  return {
    async "rename-texture"(element) {
      var textureName = await promptAction({ title: '重命名材质', label: '材质名称', value: element.getAttribute('data-name') || '', maxLength: 50 });
      if (!textureName) return;
      await api('PUT', '/texture/' + element.getAttribute('data-tid') + '/name', { name: textureName });
      showMessage('材质名称已更新');
      refreshPage();
    },
    async "rename-closet"(element) {
      var closetName = await promptAction({
        title: '重命名衣柜物品', label: '新的名称', value: element.getAttribute('data-name') || '', maxLength: 50,
      });
      if (closetName === null) return;
      var closetRenamed = await api('PUT', '/api/closet/' + element.getAttribute('data-tid'), { name: closetName });
      showMessage(closetRenamed.message || '重命名成功');
      refreshPage();
    },
    async "remove-closet"(element) {
      var remove = await confirmAction({ title: '移出衣柜', description: '确认将这件材质移出衣柜？', confirmText: '移除', danger: true });
      if (!remove) return;
      var managedOwner = element.getAttribute('data-owner');
      var removed = await api('DELETE', managedOwner ? '/api/admin/closet/' + managedOwner : '/api/closet/' + element.getAttribute('data-tid'), managedOwner ? {tid:Number(element.getAttribute('data-tid'))} : undefined);
      showMessage(removed.message || '已移出衣柜');
      refreshPage();
    },
    async "add-closet"(element) {
      var added = await api('POST', '/api/closet', { tid: parseInt(element.getAttribute('data-tid'), 10) });
      showMessage(added.message || '已添加到衣柜');
      refreshPage();
    },
    async "toggle-privacy"(element) {
      var makePublic = element.getAttribute('data-public') !== '1';
      var toggled = await api('PUT', '/api/skinlib/' + element.getAttribute('data-tid') + '/privacy', { public: makePublic ? '1' : '0' });
      showMessage(toggled.message || '已更新');
      refreshPage();
    },
    async "delete-texture"(element) {
      var removeTexture = await confirmAction({
        title: '删除材质', description: '确认删除该材质？使用它的角色将失去该材质。', confirmText: '删除', danger: true,
      });
      if (!removeTexture) return;
      var textureDeleted = await api('DELETE', '/api/skinlib/' + element.getAttribute('data-tid'));
      showMessage(textureDeleted.message || '材质已删除');
      navigate('/skinlib');
    },
  };
}

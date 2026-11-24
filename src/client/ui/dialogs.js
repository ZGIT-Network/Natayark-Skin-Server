import { qs, qsa } from '../dom.js';
import { afterExit, cancelExit } from './transitions.js';

export function showDialog(idOrElement) {
  var dialog = typeof idOrElement === 'string' ? document.getElementById(idOrElement) : idOrElement;
  if (!dialog) return null;
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
  var autofocus = qs('[autofocus]', dialog) || qs('input:not([type=hidden]), textarea, select', dialog);
  if (autofocus && typeof autofocus.focus === 'function') {
    setTimeout(function () { autofocus.focus(); }, 30);
  }
  return dialog;
}

export function closeDialog(idOrElement) {
  var dialog = typeof idOrElement === 'string' ? document.getElementById(idOrElement) : idOrElement;
  if (!dialog) return;
  afterExit(dialog, function () {
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  });
}

export function initDialogs(on, signal) {
  initLogout(on, signal);
  initConfirmForms(on, signal);
  qsa('dialog.dialog').forEach(function (dialog) {
    on(dialog, 'cancel', function (event) { event.preventDefault(); closeDialog(dialog); });
    on(dialog, 'click', function (event) {
      if (event.target === dialog) closeDialog(dialog);
    });
  });
  on(document, 'click', function (event) {
    var opener = event.target.closest('[data-dialog-open]');
    if (opener) {
      event.preventDefault();
      showDialog(opener.getAttribute('data-dialog-open'));
      return;
    }
    var closer = event.target.closest('[data-dialog-close]');
    if (closer) {
      event.preventDefault();
      closeDialog(closer.closest('dialog'));
    }
  });
}

export function closeDialogs() {
  qsa('dialog[open]').forEach(dialog => {
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    cancelExit(dialog);
    if (dialog.open && dialog.close) dialog.close();
  });
}

function makeDialog() {
  var dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  dialog.innerHTML =
    '<div class="dialog-header"><div class="dialog-title"></div><div class="dialog-description"></div></div>' +
    '<div class="dialog-body"></div>' +
    '<div class="dialog-footer"><button type="button" class="btn btn-outline" data-cancel></button><button type="button" class="btn" data-confirm></button></div>';
  document.body.appendChild(dialog);
  return dialog;
}

export function confirmDialog(options) {
  options = options || {};
  return new Promise(function (resolve) {
    var dialog = makeDialog();
    dialog.querySelector('.dialog-title').textContent = options.title || '确认操作';
    var description = dialog.querySelector('.dialog-description');
    if (options.description) description.textContent = options.description;
    else description.remove();
    var body = dialog.querySelector('.dialog-body');
    body.remove();
    var cancel = dialog.querySelector('[data-cancel]');
    var confirm = dialog.querySelector('[data-confirm]');
    cancel.textContent = options.cancelText || '取消';
    confirm.textContent = options.confirmText || '确认';
    if (options.danger) confirm.classList.add('btn-destructive');
    else confirm.classList.add('btn-primary');
    function finish(value) {
      closeDialog(dialog);
      setTimeout(function () { dialog.remove(); }, 150);
      resolve(value);
    }
    cancel.addEventListener('click', () => finish(false));
    confirm.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
    dialog.addEventListener('click', event => { if (event.target === dialog) finish(false); });
    showDialog(dialog);
    confirm.focus();
  });
}

export function promptDialog(options) {
  options = options || {};
  return new Promise(function (resolve) {
    var dialog = makeDialog();
    dialog.querySelector('.dialog-title').textContent = options.title || '请输入';
    var description = dialog.querySelector('.dialog-description');
    if (options.description) description.textContent = options.description;
    else description.remove();
    var body = dialog.querySelector('.dialog-body');
    body.innerHTML = '<label class="field"><span class="label"></span><input class="input" type="text"></label>';
    body.querySelector('.label').textContent = options.label || '';
    var input = body.querySelector('input');
    input.value = options.value || '';
    input.maxLength = options.maxLength || 255;
    if (options.placeholder) input.placeholder = options.placeholder;
    var cancel = dialog.querySelector('[data-cancel]');
    var confirm = dialog.querySelector('[data-confirm]');
    cancel.textContent = options.cancelText || '取消';
    confirm.textContent = options.confirmText || '确定';
    confirm.classList.add('btn-primary');
    function finish(value) {
      closeDialog(dialog);
      setTimeout(function () { dialog.remove(); }, 150);
      resolve(value);
    }
    cancel.addEventListener('click', () => finish(null));
    confirm.addEventListener('click', () => finish(input.value.trim()));
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(input.value.trim());
      }
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(null); });
    dialog.addEventListener('click', event => { if (event.target === dialog) finish(null); });
    showDialog(dialog);
    input.focus();
    input.select();
  });
}

function initLogout(on, signal) {
  on(document, 'click', async function (event) {
    var link = event.target.closest('a[data-logout-confirm]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.dataset.confirming === 'true') return;
    link.dataset.confirming = 'true';
    var scope = signal;
    try {
      var confirmed = await confirmDialog({
        title: link.dataset.confirmTitle,
        description: link.dataset.confirm,
        confirmText: link.dataset.confirmText,
        cancelText: link.dataset.cancelText,
      });
      if (!confirmed || scope.aborted || !link.isConnected) return;
      var form = document.createElement('form');
      form.method = 'post';
      form.action = link.href;
      form.hidden = true;
      var csrf = document.createElement('input');
      csrf.type = 'hidden';
      csrf.name = 'csrf';
      csrf.value = window.__CSRF || '';
      form.appendChild(csrf);
      document.body.appendChild(form);
      form.submit();
    } finally { delete link.dataset.confirming; }
  });
}

function initConfirmForms(on, signal) {
  on(document, 'submit', function (event) {
    var form = event.target.closest('form[data-confirm]');
    if (!form || form.dataset.confirmed === '1') return;
    event.preventDefault();
    var message = form.getAttribute('data-confirm') || '确认执行此操作？';
    confirmDialog({ title: form.getAttribute('data-confirm-title') || '确认操作', description: message, danger: form.hasAttribute('data-confirm-danger'), confirmText: form.getAttribute('data-confirm-text') || '确认', cancelText: form.getAttribute('data-cancel-text') || '取消' }).then(function (ok) {
      if (!ok || signal.aborted || !form.isConnected) return;
      form.dataset.confirmed = '1';
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.submit();
    });
  });
}

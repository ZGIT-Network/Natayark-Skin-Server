import { listenWith } from '../dom.js';
import { requestJson } from '../request.js';
import { accountActions, initAccount } from './account.js';
import { initManagement, managementActions } from './management.js';
import { initPlayers, playerActions } from './players.js';
import { initTextures, textureActions } from './textures.js';

let active;

function unmount() {
  active?.abort();
  active = undefined;
}

function mount() {
  unmount();
  if (document.body?.dataset.pageShell === 'home') return;
  active = new AbortController();
  const { signal } = active;
  const on = listenWith(signal);
  function showMessage(content, isError) {
    if (!signal.aborted) window.UI?.message(content, isError ? 'error' : 'success');
  }
  const context = {
    on, signal, showMessage, api: requestJson,
    confirmAction: options => window.UI?.confirm(options) ?? Promise.resolve(window.confirm(options.description || '确认操作？')),
    promptAction: options => window.UI?.prompt(options) ?? Promise.resolve(window.prompt(options.title || '请输入', options.value || '')),
    closeDialogOf(element) {
      const dialog = element.closest('dialog');
      if (dialog) window.UI?.closeDialog(dialog);
    },
    formError(form, message) {
      if (signal.aborted) return;
      const field = form.querySelector('[data-form-error]');
      if (field) {
        field.textContent = message;
        field.classList.remove('hidden');
      } else showMessage(message, true);
    },
    refreshPage() {
      if (signal.aborted) return;
      if (window.SiteNavigation) window.SiteNavigation.refresh();
      else location.reload();
    },
    navigate(url) {
      if (signal.aborted) return;
      if (window.SiteNavigation) window.SiteNavigation.visit(url);
      else location.assign(url);
    },
  };

  initAccount(context);
  initPlayers(context);
  initTextures(context);
  initManagement(context);
  const actions = {
    ...accountActions(context), ...playerActions(context), ...textureActions(context), ...managementActions(context),
  };
  on(document, 'click', async event => {
    const element = event.target.closest('[data-action]');
    const action = element?.dataset.action;
    if (!Object.hasOwn(actions, action)) return;
    try { await actions[action](element); }
    catch (error) { showMessage(error.message, true); }
  });
  on(document, 'click', event => {
    const button = event.target.closest('[data-submit-form]');
    const dialog = button?.closest('dialog');
    if (!dialog) return;
    const form = Array.from(dialog.querySelectorAll('form')).find(item => item.dataset.action === button.dataset.submitForm);
    form?.requestSubmit();
  });
}

export const AppActions = { mount, unmount };

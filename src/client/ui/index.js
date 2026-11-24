import { listenWith } from '../dom.js';
import { copyText, initCopy } from './copy.js';
import { closeDialog, closeDialogs, confirmDialog, initDialogs, promptDialog, showDialog } from './dialogs.js';
import { initFeedback, message, toast } from './feedback.js';
import { initFileInputs, initImagePlaceholders } from './forms.js';
import { closeDropdowns, initDropdowns, initSidebar } from './menus.js';
import { initLocale, initTheme } from './preferences.js';

let scope;
let closeSidebar;

function mount() {
  unmount();
  scope = new AbortController();
  const on = listenWith(scope.signal);
  initTheme(on);
  initLocale(on, scope.signal);
  closeSidebar = initSidebar(on);
  initDropdowns(on);
  initDialogs(on, scope.signal);
  initCopy(on, scope.signal);
  initFileInputs(on);
  initImagePlaceholders(on);
  initFeedback();
}

function unmount() {
  if (!scope) return;
  closeDropdowns();
  closeDialogs();
  closeSidebar?.();
  scope.abort();
  scope = undefined;
  closeSidebar = undefined;
}

export const UI = {
  mount,
  unmount,
  message,
  toast: (content, type, title) => title ? toast(content, type, title) : message(content, type),
  notify: toast,
  confirm: confirmDialog,
  prompt: promptDialog,
  showDialog,
  closeDialog,
  copy: copyText,
  localeVersion: 0,
  localePending: null,
};

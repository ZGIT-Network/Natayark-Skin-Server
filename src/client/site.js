import { AppActions } from './actions/index.js';
import { SettingsActions, legacySettingsDestination } from './actions/settings.js';
import { ApplicationActions } from './applications.js';
import { initNavigation } from './navigation.js';
import { SkinPreviews } from './previews.js';
import { UI } from './ui/index.js';

// Keep the existing globals available to site operators' scripts.
Object.assign(window, { UI, AppActions, ApplicationActions, SkinPreviews });
const modules = [UI, AppActions, ApplicationActions, SettingsActions, SkinPreviews];
const page = {
  mount() { for (const module of modules) module.mount(); },
  unmount() { for (const module of modules) module.unmount(); },
};

function start() {
  const legacyUrl = legacySettingsDestination(document, new URL(location.href));
  if (legacyUrl) {
    if (legacyUrl.pathname !== location.pathname) {
      location.replace(legacyUrl);
      return;
    }
    history.replaceState(history.state, '', legacyUrl);
  }
  initNavigation(page);
  page.mount();
}

window.addEventListener('pagehide', event => {
  if (!event.persisted) page.unmount();
});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

import { paletteVariables } from '../../ui/palette.ts';
import { listenWith } from '../dom.js';

let scope;

function unmount() {
  scope?.abort();
  scope = undefined;
}

function mount() {
  unmount();
  const form = document.querySelector('[data-appearance-form]');
  if (!form) return;
  scope = new AbortController();
  const on = listenWith(scope.signal);
  function refreshPreview() {
    for (const input of form.querySelectorAll('input[type="color"]')) {
      form.querySelector('[data-color-value="' + input.name + '"]').textContent = input.value;
    }
    const radius = Number(form.elements.theme_radius.selectedOptions[0]?.dataset.radius ?? 0);
    for (const sample of form.querySelectorAll('[data-color-sample]')) {
      const suffix = sample.dataset.colorSample === 'dark' ? '_dark' : '';
      const colors = paletteVariables(form.elements['theme_primary' + suffix].value, form.elements['theme_background' + suffix].value);
      sample.style.setProperty('--sample-color', colors.primary);
      sample.style.setProperty('--sample-button-text', colors['primary-foreground']);
      sample.style.setProperty('--sample-background', colors.card);
      sample.style.setProperty('--sample-text', colors['card-foreground']);
      sample.style.setProperty('--sample-link', colors.brand);
      sample.style.setProperty('--sample-border', colors.border);
      sample.style.setProperty('--sample-radius', radius + 'px');
      sample.style.setProperty('--sample-control-radius', radius * 0.75 + 'px');
    }
  }
  on(form, 'input', refreshPreview);
  on(form, 'change', refreshPreview);
  for (const button of form.querySelectorAll('[data-palette-primary]')) {
    on(button, 'click', () => {
      form.elements.theme_primary.value = button.dataset.palettePrimary;
      form.elements.theme_primary_dark.value = button.dataset.paletteDark;
      form.elements.theme_background.value = button.dataset.paletteBackground;
      form.elements.theme_background_dark.value = button.dataset.paletteNight;
      refreshPreview();
    });
  }
  refreshPreview();
}

export function legacySettingsDestination(page, url) {
  const marker = page.querySelector('[data-settings-legacy]');
  if (!marker || !url.hash) return null;
  const links = JSON.parse(marker.dataset.settingsLegacy);
  const key = url.hash.slice(1);
  if (!Object.hasOwn(links, key)) return null;
  return new URL(links[key] + url.search, url);
}

export const SettingsActions = { mount, unmount };

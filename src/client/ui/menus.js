import { qs, qsa } from '../dom.js';
import { afterExit, cancelExit } from './transitions.js';

/* --- Sidebar --------------------------------------------------------------- */
export function initSidebar(on) {
  const sidebar = qs('[data-sidebar]');
  if (!sidebar) return;
  const content = qs('.app-main');
  const triggers = qsa('[data-sidebar-toggle]');
  const desktop = window.matchMedia('(min-width: 1024px)');
  let backdrop, trigger, previousOverflow;

  function close({ immediate = false, restoreFocus = true } = {}) {
    if (!sidebar.classList.contains('open')) return;
    sidebar.classList.remove('open');
    triggers.forEach(button => button.setAttribute('aria-expanded', 'false'));
    if (backdrop) {
      const previous = backdrop;
      backdrop = undefined;
      if (immediate) previous.remove();
      else afterExit(previous, () => previous.remove());
    }
    content.inert = false;
    document.body.style.overflow = previousOverflow;
    if (restoreFocus && !desktop.matches) trigger?.focus();
  }

  function open(button) {
    trigger = button;
    previousOverflow = document.body.style.overflow;
    sidebar.classList.add('open');
    triggers.forEach(toggle => toggle.setAttribute('aria-expanded', 'true'));
    backdrop = document.createElement('div');
    backdrop.className = 'sidebar-backdrop lg:hidden';
    on(backdrop, 'click', () => close());
    document.body.appendChild(backdrop);
    document.body.style.overflow = 'hidden';
    content.inert = true;
    qs('[data-sidebar-close]', sidebar)?.focus();
  }

  triggers.forEach(button => {
    on(button, 'click', () => {
      if (sidebar.classList.contains('open')) close();
      else if (!desktop.matches) open(button);
    });
  });
  on(qs('[data-sidebar-close]', sidebar), 'click', () => close());
  on(sidebar, 'click', event => {
    if (event.target.closest('a') && !desktop.matches) close();
  });
  on(document, 'keydown', event => {
    if (event.key === 'Escape') close();
  });
  on(desktop, 'change', event => {
    if (event.matches) close();
  });
  return () => {
    close({ immediate: true, restoreFocus: false });
    qsa('.sidebar-backdrop').forEach(node => node.remove());
  };
}

/* --- Dropdowns ------------------------------------------------------------- */
var openDropdown = null;

export function closeDropdown(dropdown, immediate) {
  if (!dropdown) return;
  var menu = qs('[data-dropdown-menu]', dropdown);
  var trigger = qs('[data-dropdown-trigger]', dropdown);
  if (menu) {
    if (immediate) { cancelExit(menu); menu.hidden = true; }
    else afterExit(menu, function () { menu.hidden = true; });
  }
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
  if (openDropdown === dropdown) openDropdown = null;
}

export function initDropdowns(on) {
  openDropdown = null;
  qsa('[data-dropdown]').forEach(function (dropdown) {
    var trigger = qs('[data-dropdown-trigger]', dropdown);
    var menu = qs('[data-dropdown-menu]', dropdown);
    if (!trigger || !menu) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    on(trigger, 'click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (openDropdown && openDropdown !== dropdown) closeDropdown(openDropdown, true);
      var willOpen = trigger.getAttribute('aria-expanded') !== 'true';
      if (!willOpen) { closeDropdown(dropdown); return; }
      cancelExit(menu);
      menu.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', String(willOpen));
      openDropdown = willOpen ? dropdown : null;
    });
    on(menu, 'click', function (event) {
      if (event.target.closest('[data-dropdown-item]')) closeDropdown(dropdown);
    });
  });
  on(document, 'click', function (event) {
    if (openDropdown && !openDropdown.contains(event.target)) closeDropdown(openDropdown);
  });
  on(document, 'keydown', function (event) {
    if (event.key === 'Escape' && openDropdown) {
      var trigger = qs('[data-dropdown-trigger]', openDropdown);
      closeDropdown(openDropdown);
      if (trigger) trigger.focus();
    }
  });
}

export function closeDropdowns() {
  closeDropdown(openDropdown, true);
}

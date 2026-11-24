import { qs, qsa } from '../dom.js';
import { message } from './feedback.js';
import { closeDropdown } from './menus.js';

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme(theme, persist) {
  var root = document.documentElement;
  if (['system', 'light', 'dark'].indexOf(theme) < 0) theme = root.dataset.themeDefault || 'system';
  root.dataset.themeMode = theme;
  var dark = theme === 'dark' || (theme === 'system' && systemTheme.matches);
  root.classList.toggle('dark', dark);
  if (persist) {
    try { localStorage.setItem('mcnskin-theme', theme); } catch (e) {}
  }
  qsa('[data-theme-choice]').forEach(function (button) {
    button.setAttribute('aria-checked', String(button.dataset.themeChoice === theme));
  });
  qsa('[data-theme-symbol]').forEach(function (symbol) { symbol.hidden = symbol.dataset.themeSymbol !== theme; });
  qsa('[data-theme-select]').forEach(function (select) { select.value = theme; });
  window.dispatchEvent(new CustomEvent('themechange', { detail: { mode: theme, dark: dark } }));
}

export function initTheme(on) {
  let saved;
  try { saved = localStorage.getItem('mcnskin-theme'); } catch {}
  applyTheme(saved, false);
  qsa('[data-theme-choice]').forEach(function (button) {
    on(button, 'click', function () {
      applyTheme(button.dataset.themeChoice, true);
      closeDropdown(button.closest('[data-dropdown]'));
    });
  });
  qsa('[data-theme-select]').forEach(function (select) { on(select, 'change', function () { applyTheme(select.value, true); }); });
  on(systemTheme, 'change', function () {
    if (document.documentElement.dataset.themeMode === 'system') applyTheme('system', false);
  });
  on(window, 'storage', function (event) {
    if (event.key === 'mcnskin-theme' || event.key === null) applyTheme(event.newValue, false);
  });
}

export function initLocale(on, pageSignal) {
  on(document, 'submit', async function (event) {
    var form=event.target.closest('[data-locale-form]');
    if(!form || !window.fetch)return;
    event.preventDefault();
    if(form.dataset.saving==='true')return;
    var choice=event.submitter || qs('[name="locale"][aria-checked="true"]',form);
    if(!choice)return;
    var body=new URLSearchParams(new FormData(form)),destination=new URL(location.href);
    destination.searchParams.delete('lang');
    body.set('locale',choice.value);body.set('redirect',destination.pathname+destination.search+destination.hash);
    var buttons=qsa('button',form),scope=pageSignal,controller=new AbortController();
    var fallback=document.documentElement.lang==='en'?'Unable to save language. Please try again.':'语言保存失败，请稍后重试。';
    form.dataset.saving='true';buttons.forEach(function(button){button.disabled=true;});
    var timer=setTimeout(function(){controller.abort();},10000);
    var operation=(async function(){
      var response=await fetch(form.action,{method:'POST',credentials:'same-origin',headers:{Accept:'application/json'},body:body,signal:controller.signal});
      var data=await response.json();
      if(!response.ok || data.code!==0)throw new Error(data.message || fallback);
      window.UI.localeVersion=(window.UI.localeVersion||0)+1;
      return data;
    })();
    window.UI.localePending=operation;
    try{
      var result=await operation;
      if(scope.aborted || window.SiteNavigation?.isNavigating)return;
      if(window.SiteNavigation)await window.SiteNavigation.visit(result.redirect,{replace:true,keepScroll:true});
      else location.assign(result.redirect);
    }catch(error){if(!scope.aborted)message.error(error.name==='AbortError'?fallback:error.message || fallback);}
    finally{
      clearTimeout(timer);if(window.UI.localePending===operation)window.UI.localePending=null;
      delete form.dataset.saving;buttons.forEach(function(button){button.disabled=false;});
    }
  });
}

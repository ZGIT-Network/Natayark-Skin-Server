import { qs, qsa } from '../dom.js';
import { message } from './feedback.js';

export function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise(function (resolve, reject) {
    var area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy') ? resolve() : reject(new Error('copy failed'));
    } catch (error) {
      reject(error);
    } finally {
      area.remove();
    }
  });
}

export function initCopy(on, signal) {
  initPrivateIdentifiers(on, signal);
  on(document, 'dragstart', function (event) {
    var source = event.target.closest('[data-launcher-drag]');
    if (!source || !event.dataTransfer) return;
    var root = source.dataset.launcherDrag;
    event.dataTransfer.setData('text/plain', 'authlib-injector:yggdrasil-server:' + encodeURIComponent(root));
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.dropEffect = 'copy';
  });
  on(document, 'click', function (event) {
    var button = event.target.closest('[data-copy], [data-copy-text]');
    if (!button) return;
    var selector = button.getAttribute('data-copy');
    var source = selector ? qs(selector) : null;
    var text = button.getAttribute('data-copy-text');
    if (source) text = source.value !== undefined && /^(INPUT|TEXTAREA)$/.test(source.tagName) ? source.value : source.textContent.trim();
    if (!text) return;
    copyText(text)
      .then(function () { message('已复制到剪贴板', 'success'); })
      .catch(function () { message('复制失败，请手动选择文本', 'error'); });
  });
}

function initPrivateIdentifiers(on, signal) {
  var resetters = [];
  qsa('[data-private-identifier]').forEach(function (container) {
    var value = qs('[data-private-value]', container);
    var toggle = qs('[data-private-toggle]', container);
    var copy = qs('[data-private-copy]', container);
    if (!toggle || !copy || !value) return;
    var masked = value.textContent, pending, uuid;
    function reset() {
      value.textContent = masked;
      toggle.setAttribute('aria-pressed', 'false');
      toggle.setAttribute('aria-label', '显示完整 UUID');
    }
    resetters.push(reset);
    function load() {
      if (uuid) return Promise.resolve(uuid);
      if (!pending) pending = fetch(container.dataset.uuidUrl, {credentials:'same-origin',headers:{Accept:'application/json'},signal})
        .then(function (response) { if (!response.ok) throw new Error('无法读取 UUID，请刷新页面后重试'); return response.json(); })
        .then(function (data) { if (!/^[a-f0-9]{32}$/i.test(data.uuid)) throw new Error('UUID 无效'); uuid = data.uuid; return uuid; })
        .finally(function () { pending = null; });
      return pending;
    }
    on(toggle, 'click', function () {
      if (toggle.getAttribute('aria-pressed') === 'true') { reset(); return; }
      toggle.disabled = true;
      load().then(function (text) {
        if (document.hidden || signal.aborted) return;
        value.textContent = text;
        toggle.setAttribute('aria-pressed', 'true');
        toggle.setAttribute('aria-label', '隐藏完整 UUID');
      }).catch(function (error) { if (!signal.aborted) message.error(error.message); }).finally(function () { toggle.disabled = false; });
    });
    on(copy, 'click', function () {
      copy.disabled = true;
      load().then(copyText).then(function () { message.success('UUID 已复制'); })
        .catch(function (error) { message.error(error.message); }).finally(function () { copy.disabled = false; });
    });
  });
  function resetAll() { resetters.forEach(function (reset) { reset(); }); }
  on(window, 'pagehide', resetAll);
  on(document, 'site:before-render', resetAll);
  on(document, 'visibilitychange', function () { if (document.hidden) resetAll(); });
}

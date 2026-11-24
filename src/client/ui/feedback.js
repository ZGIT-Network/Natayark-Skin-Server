import { qs, qsa } from '../dom.js';
import { reducedMotion } from './transitions.js';

export function toast(message, type, title) {
  var region = qs('.toast-region');
  if (!region) {
    region = document.createElement('div');
    region.className = 'toast-region';
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
  }
  var variant = type === 'error' || type === 'destructive' ? 'error' : type === 'success' ? 'success' : 'info';
  var node = document.createElement('div');
  node.className = 'toast toast-' + variant;
  node.setAttribute('role', 'status');
  node.innerHTML =
    '<div class="toast-text">' +
    (title ? '<div class="toast-title"></div>' : '') +
    '<div class="toast-body"></div></div>' +
    '<button type="button" class="toast-close" aria-label="关闭通知">关闭</button>';
  if (title) node.querySelector('.toast-title').textContent = title;
  node.querySelector('.toast-body').textContent = message;
  node.querySelector('.toast-close').addEventListener('click', function () { node.remove(); });
  region.appendChild(node);
  setTimeout(function () {
    node.style.opacity = '0';
    node.style.transform = 'translateY(6px)';
    node.style.transition = reducedMotion.matches ? 'none' : 'opacity .14s ease, transform .14s ease';
    setTimeout(function () { node.remove(); }, 200);
  }, type === 'error' ? 5200 : 3400);
  return node;
}

export function message(content, type, duration) {
  if (content && typeof content === 'object') { type = content.type; duration = content.duration; content = content.content; }
  content = String(content || '').slice(0, 500);
  type = ['success','error','warning','info'].indexOf(type) >= 0 ? type : 'info';
  var region = qs('.message-region');
  if (!region) {
    region = document.createElement('div'); region.className = 'message-region';
    region.setAttribute('aria-label', '操作反馈'); region.setAttribute('popover', 'manual');
    document.body.appendChild(region);
  }
  if (region.showPopover) {
    if (region.matches(':popover-open') && qs('dialog[open]')) region.hidePopover();
    if (!region.matches(':popover-open')) region.showPopover();
  }
  var previous = Array.from(region.children).find(function (node) { return !node.classList.contains('is-leaving') && node.dataset.content === content && node.dataset.type === type; });
  if (previous) { previous.__restart(); return previous.__handle; }
  if (region.children.length >= 3) region.firstElementChild.__handle.destroy(true);
  var node = document.createElement('div'); node.className = 'message message-' + type;
  node.dataset.content = content; node.dataset.type = type;
  node.setAttribute('role', type === 'error' ? 'alert' : 'status');
  var icons = window.__UI_ICONS || {};
  node.innerHTML = '<span class="message-icon" aria-hidden="true">' + (icons[type] || '') + '</span><span class="message-content"></span><button type="button" class="message-close" aria-label="关闭消息">' + (icons.close || '关闭') + '</button>';
  qs('.message-content',node).textContent = content;
  var timer, removed = false;
  function destroy(immediate) {
    if (removed) return; removed = true; clearTimeout(timer);
    function finish() { node.remove(); if (!region.children.length && region.hidePopover && region.matches(':popover-open')) region.hidePopover(); }
    if (immediate || reducedMotion.matches) { finish(); return; }
    node.classList.add('is-leaving'); setTimeout(finish, 140);
  }
  node.__handle = {destroy:destroy};
  node.__restart = function () { clearTimeout(timer); timer = setTimeout(destroy, duration || (type === 'error' ? 4500 : 2600)); };
  qs('.message-close',node).addEventListener('click',function () { destroy(); });
  region.appendChild(node); node.__restart(); return node.__handle;
}
['success','error','warning','info'].forEach(function (type) { message[type] = function (content) { return message(content,type); }; });

export function initFeedback() {
  qsa('[data-feedback-message]').forEach(function (node) { message(node.dataset.feedbackMessage,node.dataset.messageType || 'success'); node.remove(); });
  var url = new URL(location.href), notice = url.searchParams.get('notice');
  var notices = {linked:'第三方账号已绑定',unlinked:'已解除第三方绑定','grant-revoked':'已撤销应用授权','sharing-disabled':'分享注册功能未启用','permission-denied':'需要管理员权限','session-expired':'会话已过期，请刷新页面后重试','registration-link-created':'注册链接已生成','registration-link-deleted':'注册链接已删除','registration-link-missing':'注册链接不存在或不属于你'};
  if (Object.hasOwn(notices, notice)) { message(notices[notice],['sharing-disabled','permission-denied','session-expired','registration-link-missing'].includes(notice)?'warning':'success'); url.searchParams.delete('notice'); history.replaceState(history.state,'',url); }
}

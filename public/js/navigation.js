/* Progressive HTML navigation for server-rendered pages. */
(function () {
  'use strict';
  if (window.SiteNavigation || !window.fetch || !window.AbortController) return;

  var pending, currentEntry, serial = 0;
  var currentUrl = location.href;
  var positions = new Map();
  var runtime = document.querySelector('[data-site-runtime]')?.getAttribute('src');
  var stylesheet = document.querySelector('[data-site-styles]')?.getAttribute('href');
  var reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  var customJs, pageTransition;

  function emit(name, detail) {
    document.dispatchEvent(new CustomEvent(name, { detail: detail }));
  }
  function animatePage(main) {
    pageTransition?.cancel();
    pageTransition = null;
    if (reducedMotion.matches || !main?.animate) return;
    pageTransition = main.animate([
      { opacity: 0.76, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], { id: 'page-enter', duration: 200, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  function eligible(url) {
    return url.origin === location.origin && !url.searchParams.has('download') && /^\/(?:$|user(?:\/|$)|admin(?:\/|$)|skinlib(?:\/|$))/.test(url.pathname);
  }
  function entryState(state) {
    if (state?.natayarkNavigation?.id) return state;
    return Object.assign({}, state, { natayarkNavigation: { id: Date.now().toString(36) + '-' + (++serial) } });
  }
  function trackEntry(state) {
    var tagged = entryState(state);
    if (tagged !== state) history.replaceState(tagged, '', location.href);
    currentEntry = tagged.natayarkNavigation.id;
    currentUrl = location.href;
  }
  function rememberPosition() {
    var position = { x: scrollX, y: scrollY, sidebar: document.querySelector('[data-sidebar] nav')?.scrollTop || 0 };
    if (currentEntry) positions.set(currentEntry, position);
    return position;
  }
  function scriptText(doc) {
    return doc.querySelector('[data-site-custom-js]')?.textContent || '';
  }
  function useNativePage(next) {
    return !next.body.dataset.pageShell || next.body.dataset.pageShell === 'auth' ||
      next.body.dataset.userId !== document.body.dataset.userId ||
      next.querySelector('[data-site-runtime]')?.getAttribute('src') !== runtime ||
      next.querySelector('[data-site-styles]')?.getAttribute('href') !== stylesheet || scriptText(next) !== customJs;
  }
  function syncContents(current, fresh) {
    if (current && fresh && !current.isEqualNode(fresh)) current.replaceChildren(...fresh.childNodes);
  }
  function updateHead(next) {
    document.title = next.title;
    document.documentElement.lang = next.documentElement.lang;
    for (var selector of ['meta[name="csrf-token"]', 'meta[name="description"]', '#site-theme', 'style[data-site-custom-css]', 'link[rel="shortcut icon"]']) {
      var current = document.head.querySelector(selector);
      var fresh = next.head.querySelector(selector);
      if (current && fresh) {
        if (!current.isEqualNode(fresh)) current.replaceWith(fresh);
      } else if (fresh) document.head.append(fresh);
      else current?.remove();
    }
    window.__CSRF = document.head.querySelector('meta[name="csrf-token"]')?.content || '';
    window.__USER_ID = Number(next.body.dataset.userId) || 0;
  }
  function replacePage(next, main, fresh) {
    var shell = document.body.dataset.pageShell;
    var nextShell = next.body.dataset.pageShell;
    if (shell === 'app' && nextShell === 'app') {
      var sidebar = document.querySelector('[data-sidebar]');
      var nextSidebar = next.querySelector('[data-sidebar]');
      var nav = sidebar.querySelector('nav');
      var position = nav.scrollTop;
      syncContents(nav, nextSidebar.querySelector('nav'));
      syncContents(sidebar.querySelector('a[href="/user"]'), nextSidebar.querySelector('a[href="/user"]'));
      syncContents(sidebar.querySelector('.sidebar-brand'), nextSidebar.querySelector('.sidebar-brand'));
      syncContents(sidebar.querySelector('.sidebar-footer'), nextSidebar.querySelector('.sidebar-footer'));
      var topbar = document.querySelector('.topbar');
      var nextTopbar = next.querySelector('.topbar');
      if (document.documentElement.lang !== next.documentElement.lang) syncContents(topbar, nextTopbar);
      else {
        syncContents(topbar.querySelector('[data-topbar-actions]'), nextTopbar.querySelector('[data-topbar-actions]'));
        syncContents(topbar.querySelector('.topbar-brand'), nextTopbar.querySelector('.topbar-brand'));
        var quote = topbar.querySelector('[data-site-quote]');
        var nextQuote = nextTopbar.querySelector('[data-site-quote]');
        if (quote && !nextQuote) quote.remove();
        if (!quote && nextQuote) topbar.insertBefore(nextQuote, topbar.querySelector('[data-topbar-actions]'));
      }
      syncContents(document.querySelector('.page-footer'), next.querySelector('.page-footer'));
      main.replaceWith(fresh);
      if (nav.scrollTop !== position) nav.scrollTop = position;
    } else if (shell === 'home' && nextShell === 'home') {
      main.replaceWith(fresh);
      var header = document.querySelector('.home-header');
      var nextHeader = next.querySelector('.home-header');
      syncContents(header, nextHeader);
      header.className = nextHeader.className;
      syncContents(document.querySelector('.home-footer'), next.querySelector('.home-footer'));
    } else {
      document.body.replaceChildren(...next.body.childNodes);
    }
    document.body.className = next.body.className;
    document.body.dataset.pageShell = nextShell;
    document.body.dataset.userId = next.body.dataset.userId;
  }
  function stopProgress(task) {
    if (task !== pending) return;
    task.main?.removeAttribute('aria-busy');
    document.documentElement.removeAttribute('data-navigation-pending');
    pending = null;
    window.SiteNavigation.isRendering = false;
    window.SiteNavigation.isNavigating = false;
    emit('site:navigation-end', {});
  }

  async function visit(href, options = {}) {
    var url = new URL(href, location.href);
    var replace = options.pop || options.replace;
    function nativeVisit(destination) {
      if (replace) location.replace(destination);
      else location.assign(destination);
    }
    if (!eligible(url) || document.body.dataset.pageShell === 'auth') {
      nativeVisit(url.href);
      return;
    }

    pending?.controller.abort('superseded');
    var task = pending = { controller: new AbortController(), pop: !!options.pop, refresh: !!options.refresh, main: document.querySelector('[data-page-content]') };
    var signal = task.controller.signal;
    window.SiteNavigation.isNavigating = true;
    document.documentElement.setAttribute('data-navigation-pending', '');
    task.main?.setAttribute('aria-busy', 'true');
    var timeout = setTimeout(function () { task.controller.abort('timeout'); }, 15000);
    emit('site:navigation-start', { url: url.href });
    try {
      var response, html, destination, localeVersion;
      do {
        // Revalidate if a language change completes during the request.
        if (window.UI?.localePending) await window.UI.localePending.catch(function () {});
        if (task !== pending) return;
        localeVersion = window.UI?.localeVersion || 0;
        response = await fetch(url.href, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'text/html' }, signal: signal });
        if (task !== pending) return;
        if (signal.aborted) throw new Error('Navigation interrupted');
        destination = new URL(response.url);
        if (destination.origin !== location.origin || !response.headers.get('content-type')?.includes('text/html') || response.headers.get('content-disposition')?.includes('attachment')) {
          nativeVisit(destination.href);
          return;
        }
        html = await response.text();
        if (window.UI?.localePending) await window.UI.localePending.catch(function () {});
      } while (!signal.aborted && localeVersion !== (window.UI?.localeVersion || 0));
      if (task !== pending) return;
      if (signal.aborted) throw new Error('Navigation interrupted');
      if (destination.pathname === url.pathname && destination.search === url.search && !destination.hash) destination.hash = url.hash;

      var next = new DOMParser().parseFromString(html, 'text/html');
      var fresh = next.querySelector('[data-page-content]');
      if (!task.main || !fresh || useNativePage(next)) {
        nativeVisit(destination.href);
        return;
      }
      // Keep response scripts inert. The shared runtime mounts the new content itself.
      next.querySelectorAll('script').forEach(script => script.remove());
      var state = entryState(options.pop ? options.state : replace ? history.state : null);
      var previousPosition = rememberPosition();
      var position = options.pop ? positions.get(state.natayarkNavigation.id) || state.natayarkNavigation : options.keepScroll ? previousPosition : null;

      window.SiteNavigation.isRendering = true;
      emit('site:before-render', { url: destination.href });
      if (task !== pending || signal.aborted) return;
      for (var module of ['UI', 'AppActions', 'ApplicationActions', 'SkinPreviews']) window[module]?.unmount();
      task.committed = true;
      replacePage(next, task.main, fresh);
      updateHead(next);
      if (replace) history.replaceState(state, '', destination.href);
      else history.pushState(state, '', destination.href);
      currentEntry = state.natayarkNavigation.id;
      for (var module of ['UI', 'AppActions', 'ApplicationActions', 'SkinPreviews']) window[module]?.mount();

      if (position) {
        scrollTo({ left: position.x || 0, top: position.y || 0, behavior: 'instant' });
        var sidebar = document.querySelector('[data-sidebar] nav');
        if (sidebar && options.pop) sidebar.scrollTop = position.sidebar || 0;
      } else if (destination.hash) {
        try { document.getElementById(decodeURIComponent(destination.hash.slice(1)))?.scrollIntoView({ behavior: 'instant' }); } catch {}
      } else scrollTo({ left: 0, top: 0, behavior: 'instant' });

      var heading = fresh.querySelector('h1');
      if (heading && !options.keepScroll) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      currentUrl = location.href;
      animatePage(options.refresh ? null : fresh);
      emit('site:page-load', { url: currentUrl });
    } catch {
      if (task !== pending || signal.aborted && signal.reason !== 'timeout') return;
      if (task.committed || options.pop) { location.replace(url.href); return; }
      var english = document.documentElement.lang === 'en';
      window.UI?.message.error(signal.reason === 'timeout'
        ? (english ? 'Page load timed out. Please try again.' : '页面加载超时，请重试。')
        : (english ? 'Unable to load this page. Please try again.' : '页面加载失败，请检查网络后重试。'));
    } finally {
      clearTimeout(timeout);
      stopProgress(task);
    }
  }

  window.SiteNavigation = {
    visit: visit,
    refresh: function () {
      if (!pending || pending.refresh) return visit(location.href, { replace: true, keepScroll: true, refresh: true });
    },
    isRendering: false,
    isNavigating: false,
  };
  function init() {
    customJs = scriptText(document);
    history.scrollRestoration = 'manual';
    trackEntry(history.state);
    animatePage(document.querySelector('[data-page-content]'));
    reducedMotion.addEventListener('change', function () {
      if (reducedMotion.matches) animatePage(null);
    });
    document.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var anchor = event.target.closest('a[href]');
      if (!anchor || anchor.hasAttribute('download') || anchor.target && anchor.target !== '_self' || anchor.closest('[data-native-navigation]') || anchor.isContentEditable) return;
      var url = new URL(anchor.href, location.href);
      if (!eligible(url)) return;
      if (url.pathname === location.pathname && url.search === location.search) {
        if (!url.hash && !pending?.pop) event.preventDefault();
        return;
      }
      event.preventDefault();
      void visit(url.href);
    });
    document.addEventListener('submit', function (event) {
      var form = event.target;
      if (event.defaultPrevented || form.method.toLowerCase() !== 'get' || form.target && form.target !== '_self' || form.closest('[data-native-navigation]')) return;
      var url = new URL(form.action || location.href, location.href);
      if (!eligible(url)) return;
      var params = new URLSearchParams(new FormData(form));
      if (event.submitter?.name) params.append(event.submitter.name, event.submitter.value);
      url.search = params.toString();
      event.preventDefault();
      void visit(url.href);
    });
    window.addEventListener('popstate', function (event) {
      var from = new URL(currentUrl), to = new URL(location.href);
      if (!pending && from.pathname === to.pathname && from.search === to.search && from.hash !== to.hash) {
        trackEntry(event.state);
        return;
      }
      void visit(location.href, { pop: true, state: event.state });
    });
    window.addEventListener('hashchange', function () { if (!pending) trackEntry(history.state); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && pending && !pending.pop) pending.controller.abort('cancelled');
    });
    window.addEventListener('pagehide', function () {
      animatePage(null);
      if (pending) {
        pending.controller.abort('cancelled');
        stopProgress(pending);
      }
      emit('site:before-render', {});
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

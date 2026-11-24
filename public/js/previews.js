/* Load the renderer when a preview enters view. Keep controls independent of WebGL. */
const rendererUrl = '/vendor/skinview3d.js?v=9';
const defaultSkin = '/app/default-skin.png';
const defaultFlatSkin = '/preview/default?v=4&png';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let rendererModule, unmountPage;

function readImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

function createPreview(container) {
  const scope = new AbortController();
  const { signal } = scope;
  const stage = container.querySelector('.viewer-stage');
  const viewport = container.querySelector('[data-viewer-viewport]');
  const flat = container.querySelector('[data-viewer-flat]');
  const flatSkinImage = flat.querySelector('[data-viewer-flat-skin]');
  const flatCapeImage = flat.querySelector('[data-viewer-flat-cape]');
  const status = container.querySelector('[data-viewer-status]');
  const sceneLabel = container.querySelector('[data-viewer-scene]');
  const swatches = container.querySelectorAll('[data-viewer-background]');
  const modeButtons = container.querySelectorAll('[data-viewer-mode]');
  const runButton = container.querySelector('[data-viewer-action="run"]');
  const rotateButton = container.querySelector('[data-viewer-action="rotate"]');
  const pauseButton = container.querySelector('[data-viewer-action="pause"]');
  const pauseIcon = container.querySelector('[data-viewer-pause-icon]');
  const playIcon = container.querySelector('[data-viewer-play-icon]');
  const dialog = container.closest('dialog');
  const upload = container.closest('[data-upload-viewer]') && document.getElementById('upload-form');
  const english = document.documentElement.lang === 'en';

  let skin = container.dataset.skinUrl || defaultSkin;
  let cape = container.dataset.capeUrl || '';
  let model = container.dataset.model === 'slim' ? 'slim' : 'default';
  let flatSkin = container.dataset.flatSkin || defaultFlatSkin;
  let flatCape = container.dataset.flatCape || '';
  let visible = false, mode = '3d', failed3d = false, ready = false, loading = true, error = '';
  let width = 0, height = 0, staticFrame = 0, generation = 0, sceneRequest = 0;
  let viewer, classes, creating, objectUrl, uploadFile;
  const state = { run: false, paused: reducedMotion.matches, rotate: !reducedMotion.matches, stopped: false, scene: -1 };

  function canRender() {
    return visible && mode === '3d' && !document.hidden && !signal.aborted && (!dialog || dialog.open);
  }

  function drawStatic() {
    if (!viewer?.renderPaused || !ready || !canRender() || staticFrame) return;
    staticFrame = requestAnimationFrame(() => {
      staticFrame = 0;
      if (viewer?.renderPaused && ready && canRender()) viewer.render();
    });
  }

  function updateRendering() {
    if (!viewer) return;
    const paused = !ready || !canRender() || state.paused || state.stopped;
    if (viewer.renderPaused !== paused) viewer.renderPaused = paused;
    drawStatic();
  }

  function syncAnimation() {
    container.dataset.animation = state.stopped ? 'stopped' : state.run ? 'run' : 'walk';
    container.dataset.paused = String(state.paused);
    container.dataset.rotating = String(state.rotate && !state.paused && !state.stopped);
    runButton.setAttribute('aria-pressed', String(state.run));
    rotateButton.setAttribute('aria-pressed', String(state.rotate));
    pauseButton.setAttribute('aria-pressed', String(state.paused));
    pauseButton.setAttribute('aria-label', state.paused ? '播放动画' : '暂停动画');
    playIcon.hidden = !state.paused;
    pauseIcon.hidden = state.paused;
    if (!viewer) return;

    const { RunningAnimation, WalkingAnimation } = classes;
    if (state.stopped) viewer.animation = null;
    else if (state.run && !(viewer.animation instanceof RunningAnimation)) {
      viewer.animation = new RunningAnimation();
      viewer.animation.speed = 0.6;
    } else if (!state.run && !(viewer.animation instanceof WalkingAnimation)) viewer.animation = new WalkingAnimation();
    if (viewer.animation) viewer.animation.paused = state.paused;
    viewer.autoRotate = state.rotate && !state.paused && !state.stopped;
    updateRendering();
  }

  function updateImages() {
    for (const [image, url] of [[flatSkinImage, flatSkin], [flatCapeImage, flatCape]]) {
      image.hidden = !url;
      if (url && image.getAttribute('src') !== url) image.src = url;
      if (!url) image.removeAttribute('src');
    }
  }

  function renderStatus() {
    container.dataset.loading = String(mode === '3d' && loading);
    const message = mode === '2d' && !failed3d ? '' : (mode === '3d' && loading
      ? (english ? 'Loading preview…' : '正在加载预览…')
      : error);
    status.textContent = message;
    status.hidden = !message;
  }

  function setMode(next) {
    mode = failed3d ? '2d' : next;
    container.dataset.mode = mode;
    viewport.hidden = mode === '2d';
    flat.hidden = mode === '3d';
    for (const button of modeButtons) {
      const is3d = button.dataset.viewerMode === '3d';
      button.setAttribute('aria-pressed', String(button.dataset.viewerMode === mode));
      button.disabled = is3d && failed3d;
    }
    if (mode === '2d') updateImages();
    else void initialize();
    renderStatus();
    updateRendering();
  }

  async function loadSources() {
    const version = ++generation;
    ready = false;
    loading = true;
    error = '';
    container.dataset.ready = 'false';
    renderStatus();
    updateRendering();
    try {
      const [skinImage, capeImage] = await Promise.all([readImage(skin), cape ? readImage(cape) : null]);
      if (version !== generation) return;
      viewer.loadSkin(skinImage, { model });
      if (capeImage) viewer.loadCape(capeImage);
      else viewer.resetCape();
      ready = true;
      container.dataset.ready = 'true';
    } catch {
      if (version !== generation) return;
      error = english ? 'Unable to load the texture. Choose a different file or reload.' : '材质无法加载，请重新选择文件或刷新页面。';
    }
    if (version !== generation) return;
    loading = false;
    renderStatus();
    updateRendering();
  }

  async function initialize() {
    if (viewer || creating || failed3d || !canRender() || !width || !height) return;
    creating = true;
    try {
      rendererModule ||= import(rendererUrl);
      classes = await rendererModule;
      if (!canRender() || !width || !height) return;
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-label', english ? 'Interactive 3D character preview' : '可拖动和缩放的角色三维预览');
      viewer = new classes.SkinViewer({
        canvas,
        width,
        height,
        zoom: 0.7,
        pixelRatio: Math.min(devicePixelRatio || 1, 2),
        renderPaused: true,
      });
      viewport.append(canvas);
      viewer.controls.addEventListener('change', drawStatic);
      container.__viewer = viewer;
      syncAnimation();
      void loadSources();
    } catch {
      if (signal.aborted) return;
      releaseViewer();
      failed3d = true;
      container.dataset.fallback = '2d';
      error = english ? '3D preview unavailable. Showing the 2D preview.' : '当前设备无法显示 3D，已切换为 2D 预览。';
      setMode('2d');
    } finally {
      creating = false;
    }
  }

  function releaseViewer() {
    generation++;
    if (staticFrame) cancelAnimationFrame(staticFrame);
    staticFrame = 0;
    if (!viewer) return;
    viewer.controls.removeEventListener('change', drawStatic);
    viewer.dispose();
    viewer.composer.dispose();
    viewer.renderer.forceContextLoss();
    viewer.canvas.remove();
    viewer = undefined;
    delete container.__viewer;
    ready = false;
    loading = true;
    container.dataset.ready = 'false';
  }

  const resize = new ResizeObserver(([entry]) => {
    const nextWidth = Math.round(entry.contentRect.width);
    const nextHeight = Math.round(entry.contentRect.height);
    if (width === nextWidth && height === nextHeight) return;
    width = nextWidth;
    height = nextHeight;
    if (!width || !height) return;
    if (viewer) {
      viewer.setSize(width, height);
      drawStatic();
    } else void initialize();
  });
  resize.observe(viewport);

  document.addEventListener('visibilitychange', () => {
    void initialize();
    updateRendering();
  }, { signal });
  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches) return;
    state.paused = true;
    state.rotate = false;
    syncAnimation();
  }, { signal });
  if (dialog) dialog.addEventListener('close', () => {
    if (dialog.open) return;
    releaseViewer();
    renderStatus();
  }, { signal });

  async function changeScene(action) {
    const scene = state.scene = action === 'next-background'
      ? (state.scene + 1) % 7
      : (state.scene <= 0 ? 6 : state.scene - 1);
    const request = ++sceneRequest;
    const url = '/app/preview-backgrounds/' + (scene + 1) + '.webp';
    try {
      await readImage(url);
      if (request !== sceneRequest || signal.aborted) return;
      stage.style.background = 'url("' + url + '") center / cover';
      sceneLabel.textContent = (scene + 1) + ' / 7';
      for (const button of swatches) button.setAttribute('aria-pressed', 'false');
    } catch {
      if (request === sceneRequest && !signal.aborted) window.UI?.toast(english ? 'Unable to load the preview background' : '预览背景无法加载', 'error');
    }
  }

  container.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { viewerMode, viewerBackground, viewerAction } = button.dataset;
    if (viewerMode) {
      setMode(viewerMode);
      return;
    }
    if (viewerBackground) {
      sceneRequest++;
      stage.style.background = viewerBackground === 'auto' ? '' : viewerBackground;
      state.scene = -1;
      sceneLabel.textContent = '';
      for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch === button));
      return;
    }
    switch (viewerAction) {
      case 'run': state.run = !state.run; state.stopped = false; break;
      case 'rotate': state.rotate = !state.rotate; break;
      case 'pause':
        state.paused = !state.paused;
        if (!state.paused) state.stopped = false;
        break;
      case 'reset':
        state.stopped = true;
        state.paused = true;
        state.rotate = false;
        if (viewer) {
          viewer.resetCameraPose();
          viewer.zoom = 0.7;
          viewer.playerObject.rotation.set(0, 0, 0);
        }
        break;
      case 'next-background':
      case 'previous-background':
        void changeScene(viewerAction);
        return;
      default: return;
    }
    syncAnimation();
  }, { signal });

  if (upload) {
    const updateUpload = () => {
      const file = upload.elements.file.files?.[0];
      if (uploadFile !== file) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = file ? URL.createObjectURL(file) : undefined;
        uploadFile = file;
      }
      const isCape = upload.elements.type.value === 'cape';
      skin = !isCape && objectUrl ? objectUrl : defaultSkin;
      cape = isCape && objectUrl ? objectUrl : '';
      model = upload.elements.model.value === 'slim' ? 'slim' : 'default';
      flatSkin = isCape ? '' : objectUrl || defaultFlatSkin;
      flatCape = cape;
      container.dataset.model = model;
      if (mode === '2d') updateImages();
      if (viewer) void loadSources();
      else void initialize();
    };
    upload.addEventListener('change', event => {
      if (['file', 'type', 'model'].includes(event.target.name)) updateUpload();
    }, { signal });
    if (upload.elements.file.files?.length) updateUpload();
  }

  syncAnimation();
  return {
    setVisible(inView) {
      visible = inView;
      void initialize();
      updateRendering();
    },
    dispose() {
      scope.abort();
      resize.disconnect();
      releaseViewer();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
  };
}

function unmount() {
  unmountPage?.();
  unmountPage = undefined;
}

function mount() {
  unmount();
  const containers = document.querySelectorAll('[data-skin-viewer]');
  if (!containers.length) return;
  const previews = new Map();
  let mounted = true;
  const observer = new IntersectionObserver(entries => {
    if (!mounted) return;
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && !previews.has(target)) previews.set(target, createPreview(target));
      previews.get(target)?.setVisible(isIntersecting);
    }
  });
  for (const container of containers) observer.observe(container);
  unmountPage = () => {
    mounted = false;
    observer.disconnect();
    for (const preview of previews.values()) preview.dispose();
    previews.clear();
  };
}

window.SkinPreviews = { mount, unmount };
mount();
window.addEventListener('pagehide', event => { if (!event.persisted) unmount(); });

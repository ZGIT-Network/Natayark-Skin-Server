import { qs, qsa } from '../dom.js';

export function initFileInputs(on) {
  qsa('[data-file-input]').forEach(function (input) {
    var nameTarget = input.getAttribute('data-file-name') ? qs(input.getAttribute('data-file-name')) : null;
    var preview = input.getAttribute('data-file-preview') ? qs(input.getAttribute('data-file-preview')) : null;
    var previewPanel = input.getAttribute('data-file-preview-panel') ? qs(input.getAttribute('data-file-preview-panel')) : null;
    var dropzone=input.closest('[data-file-dropzone]'),dropError=dropzone&&dropzone.parentElement.querySelector('[data-file-drop-error]'),dragDepth=0;
    function fileError(text){if(dropError){dropError.textContent=text||'';dropError.hidden=!text;}}
    if(dropzone){
      on(dropzone,'dragenter',function(event){if(!event.dataTransfer||!Array.from(event.dataTransfer.types).includes('Files'))return;event.preventDefault();dragDepth++;dropzone.classList.add('is-dragging');});
      on(dropzone,'dragover',function(event){if(!event.dataTransfer||!Array.from(event.dataTransfer.types).includes('Files'))return;event.preventDefault();event.dataTransfer.dropEffect='copy';});
      on(dropzone,'dragleave',function(event){event.preventDefault();if(--dragDepth<=0){dragDepth=0;dropzone.classList.remove('is-dragging');}});
      on(dropzone,'drop',function(event){
        event.preventDefault();dragDepth=0;dropzone.classList.remove('is-dragging');
        if(input.disabled||!event.dataTransfer)return;
        var files=event.dataTransfer.files;
        if(files.length!==1){fileError(dropzone.dataset.dropCountError);return;}
        var file=files[0];
        if(!/\.png$/i.test(file.name)&&file.type!=='image/png'){fileError(dropzone.dataset.dropTypeError);return;}
        if(file.size>Number(dropzone.dataset.maxFileSize)){fileError(dropzone.dataset.dropSizeError);return;}
        try{var transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));}
        catch(error){fileError(document.documentElement.lang==='en'?'Please click to choose the file in this browser.':'此浏览器请点击选择文件。');}
      });
    }
    on(input, 'change', function () {
      fileError('');
      var file = input.files && input.files[0];
      if (nameTarget) nameTarget.textContent = file ? file.name : '';
      if (previewPanel) previewPanel.hidden = !file;
      if (preview) {
        if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
        if (!file) {
          delete preview.dataset.objectUrl;
          preview.removeAttribute('src');
          preview.hidden = true;
          return;
        }
        var url = URL.createObjectURL(file);
        preview.dataset.objectUrl = url;
        preview.src = url;
        preview.hidden = false;
      }
    });
  });
}

/* --- Switches -------------------------------------------------------------- */

export function initImagePlaceholders(on) {
  var selector = '.library-preview > img, .texture-preview > img';
  function finish(img, failed) {
    var parent = img.parentElement;
    var skeleton = qs('.image-skeleton', parent);
    parent.dataset.imageState = failed ? 'error' : 'ready';
    parent.removeAttribute('aria-busy');
    if (!failed) { skeleton?.remove(); return; }
    img.hidden = true;
    if (skeleton) {
      skeleton.textContent = document.documentElement.lang === 'en' ? 'Preview unavailable' : '预览暂不可用';
      skeleton.removeAttribute('aria-hidden');
    }
  }
  function onImage(event) {
    if (event.target.matches?.(selector)) finish(event.target, event.type === 'error');
  }
  on(document, 'load', onImage, true);
  on(document, 'error', onImage, true);
  qsa(selector).forEach(function (img) {
    if (img.complete) finish(img, !img.naturalWidth);
  });
}

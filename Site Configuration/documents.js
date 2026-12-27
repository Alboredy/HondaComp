'use strict';

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const state = { manifest: null, type: 'all', query: '', folder: '' };
  const labels = { all: 'كل الملفات', image: 'صور', pdf: 'PDF', spreadsheet: 'جداول', text: 'نصوص', audio: 'صوت', video: 'فيديو', document: 'مستندات', file: 'أنواع أخرى' };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function asset(path) { return window.hondaAssetUrl(path); }
  function formatSize(bytes) {
    if (bytes < 1024) return `${new Intl.NumberFormat('ar-EG').format(bytes)} بايت`;
    if (bytes < 1048576) return `${(bytes / 1024).toLocaleString('ar-EG', { maximumFractionDigits: 1 })} كيلوبايت`;
    return `${(bytes / 1048576).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ميغابايت`;
  }
  function folderCount(folder) {
    const prefix = folder ? `Non_WA_Media/${folder}/` : 'Non_WA_Media/';
    return state.manifest.files.filter(file => file.path.startsWith(prefix)).length;
  }

  function renderFilters() {
    const host = $('#file-filters'); host.replaceChildren();
    const types = ['all', 'image', 'pdf', 'spreadsheet', 'text', 'audio', 'video', 'document', 'file'];
    types.forEach(type => {
      const button = make('button', 'filter-chip', labels[type]); button.type = 'button';
      button.setAttribute('aria-pressed', String(state.type === type));
      button.addEventListener('click', () => { state.type = type; renderFilters(); renderFiles(); });
      host.append(button);
    });
  }

  function buildFolderTree() {
    const host = $('#folder-tree'); host.replaceChildren();
    const folders = [...(state.manifest.folders || [])].sort((a, b) => a.localeCompare(b));
    const rootButton = make('button', 'folder-button'); rootButton.type = 'button'; rootButton.setAttribute('aria-current', String(state.folder === ''));
    rootButton.append(make('span', '', '▣  Non_WA_Media'));
    rootButton.append(make('span', 'folder-count', new Intl.NumberFormat('ar-EG').format(state.manifest.fileCount)));
    rootButton.addEventListener('click', () => { state.folder = ''; buildFolderTree(); renderFiles(); });
    host.append(rootButton);
    folders.forEach(folder => {
      const depth = folder.split('/').length - 1;
      const button = make('button', 'folder-button'); button.type = 'button'; button.style.marginInlineStart = `${Math.min(depth + 1, 4) * 8}px`;
      button.setAttribute('aria-current', String(state.folder === folder));
      const label = folder.split('/').pop();
      button.append(make('span', '', `▰  ${label}`));
      button.append(make('span', 'folder-count', new Intl.NumberFormat('ar-EG').format(folderCount(folder))));
      button.title = `Non_WA_Media/${folder}`;
      button.addEventListener('click', () => { state.folder = folder; buildFolderTree(); renderFiles(); });
      host.append(button);
    });
  }

  function imageLightbox(url, name) {
    $('#lightbox-image').src = url; $('#lightbox-image').alt = `معاينة كاملة: ${name}`;
    $('#lightbox').hidden = false; $('#lightbox-close').focus();
  }

  function addPreview(card, file) {
    const url = asset(file.path);
    if (file.type === 'image') {
      const image = make('img', 'file-preview'); image.src = url; image.alt = `معاينة: ${file.name}`; image.loading = 'lazy';
      image.addEventListener('click', () => imageLightbox(url, file.name)); card.append(image);
    } else if (file.type === 'pdf') {
      const frame = make('iframe', 'file-preview'); frame.src = `${url}#toolbar=1&view=FitH`; frame.title = `معاينة PDF: ${file.name}`; frame.loading = 'lazy'; card.append(frame);
    } else if (file.type === 'text') {
      const preview = make('pre', 'text-preview', 'جارٍ تحميل معاينة النص…'); card.append(preview);
      fetch(url).then(response => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.text(); })
        .then(text => { preview.textContent = text || '(ملف فارغ)'; })
        .catch(error => { preview.textContent = `تعذّرت معاينة النص (${error.message}). افتح الملف الأصلي بدلاً من ذلك.`; });
    } else if (file.type === 'audio') {
      const audio = document.createElement('audio'); audio.className = 'file-preview'; audio.controls = true; audio.preload = 'none'; audio.src = url; audio.setAttribute('aria-label', `تشغيل الملف الصوتي ${file.name}`); card.append(audio);
    } else if (file.type === 'video') {
      const video = document.createElement('video'); video.className = 'file-preview'; video.controls = true; video.preload = 'metadata'; video.src = url; video.setAttribute('aria-label', `تشغيل الفيديو ${file.name}`); card.append(video);
    } else {
      card.append(make('p', 'preview-note', file.type === 'spreadsheet' ? 'تُحفظ ورقة العمل بصيغتها الأصلية؛ نزّلها أو افتحها لمراجعة الأوراق.' : 'لا تتوفر معاينة داخل المتصفح لهذا النوع؛ استخدم رابط الملف الأصلي.'));
    }
  }

  function renderCard(file) {
    const card = make('article', 'file-card');
    const info = make('div', 'file-info');
    const top = make('div', 'file-topline'); top.append(make('span', 'file-type', labels[file.type] || labels.file), make('span', 'file-ext', file.name.split('.').pop() || 'ملف'));
    info.append(top, make('h3', 'file-name', file.name), make('p', 'file-path', file.path.replace(/^Non_WA_Media\//, '')));
    card.append(info); addPreview(card, file);
    const actions = make('div', 'file-actions');
    const open = make('a', 'file-action', 'فتح الملف'); open.href = asset(file.path); open.target = '_blank'; open.rel = 'noopener noreferrer';
    const download = make('a', 'file-action secondary', 'تنزيل'); download.href = asset(file.path); download.download = file.name;
    actions.append(open, download); card.append(actions);
    return card;
  }

  function renderFiles() {
    const host = $('#file-grid'); host.replaceChildren();
    const query = state.query.trim().toLocaleLowerCase();
    const folderPrefix = state.folder ? `Non_WA_Media/${state.folder}/` : 'Non_WA_Media/';
    const files = state.manifest.files.filter(file => {
      const inFolder = file.path.startsWith(folderPrefix);
      const matchesType = state.type === 'all' || file.type === state.type;
      const matchesQuery = !query || `${file.name} ${file.path} ${labels[file.type] || ''}`.toLocaleLowerCase().includes(query);
      return inFolder && matchesType && matchesQuery;
    });
    $('#file-count').textContent = `${new Intl.NumberFormat('ar-EG').format(files.length)} / ${new Intl.NumberFormat('ar-EG').format(state.manifest.fileCount)} ملف`;
    const active = state.folder ? `Non_WA_Media / ${state.folder.split('/').join(' / ')}` : 'Non_WA_Media / كل المجلدات';
    $('#active-folder').replaceChildren(make('strong', '', active), make('span', '', `${new Intl.NumberFormat('ar-EG').format(files.length)} عنصر`));
    if (!files.length) { host.append(make('p', 'file-empty', query ? 'لا توجد ملفات تطابق البحث والتصفية.' : 'لا توجد ملفات في هذا المجلد.')); return; }
    files.forEach(file => host.append(renderCard(file)));
  }

  function update(manifest) {
    const previousFolder = state.folder;
    state.manifest = manifest;
    if (previousFolder && !(manifest.folders || []).includes(previousFolder)) state.folder = '';
    renderFilters(); buildFolderTree(); renderFiles();
  }

  function init(manifest) {
    $('#file-search').addEventListener('input', event => { state.query = event.target.value; renderFiles(); });
    $('#lightbox-close').addEventListener('click', () => { $('#lightbox').hidden = true; $('#lightbox-image').removeAttribute('src'); });
    $('#lightbox').addEventListener('click', event => { if (event.target === $('#lightbox')) { $('#lightbox').hidden = true; $('#lightbox-image').removeAttribute('src'); } });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') { $('#lightbox').hidden = true; $('#lightbox-image').removeAttribute('src'); } });
    update(manifest);
  }

  window.HondaEvidence = { init, update };
})();

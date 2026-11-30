'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const state = { manifest: null, type: 'all', query: '' };

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function relativeUrl(path) {
  return path.split('/').map(part => encodeURIComponent(part)).join('/');
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderFilters() {
  const host = $('#file-filters');
  host.replaceChildren();
  const types = [['all', 'All files'], ['image', 'Images'], ['pdf', 'PDF'], ['spreadsheet', 'Spreadsheets'], ['text', 'Text']];
  for (const [type, label] of types) {
    const button = make('button', 'filter', label);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(state.type === type));
    button.addEventListener('click', () => {
      state.type = type;
      renderFilters();
      renderFiles();
    });
    host.append(button);
  }
}

function addPreview(card, file) {
  const url = relativeUrl(file.path);
  if (file.type === 'image') {
    const image = make('img', 'file-preview');
    image.src = url;
    image.alt = `Preview of ${file.name}`;
    image.loading = 'lazy';
    image.addEventListener('click', () => {
      $('#lightbox-image').src = url;
      $('#lightbox-image').alt = `Full-size preview: ${file.name}`;
      $('#lightbox').classList.add('open');
      $('#lightbox-close').focus();
    });
    card.append(image);
  } else if (file.type === 'pdf') {
    const frame = make('iframe', 'file-preview');
    frame.src = `${url}#toolbar=1&view=FitH`;
    frame.title = `PDF preview: ${file.name}`;
    card.append(frame);
  } else if (file.type === 'text') {
    const preview = make('pre', 'text-preview', 'Loading text preview…');
    card.append(preview);
    fetch(url).then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    }).then(text => { preview.textContent = text || '(empty file)'; })
      .catch(error => { preview.textContent = `Could not load text preview (${error.message}). Open the original file instead.`; });
  } else {
    card.append(make('p', 'unsupported-preview', 'This spreadsheet is kept in its original XLSX format. Open or download the workbook to inspect its sheets.'));
  }
}

function renderFileCard(file) {
  const card = make('article', 'file-card');
  const info = make('div', 'file-info');
  const top = make('div', 'topline');
  top.append(make('span', 'category', file.category), make('span', 'extension', file.name.split('.').pop()));
  info.append(top, make('h3', 'file-name', file.name));
  info.append(make('p', 'file-meta', `${formatSize(file.sizeBytes)} · ${file.path}`));
  card.append(info);
  addPreview(card, file);
  const actions = make('div', 'file-actions');
  const open = make('a', 'file-action', 'Open original');
  open.href = relativeUrl(file.path);
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  const download = make('a', 'file-action secondary', 'Download');
  download.href = relativeUrl(file.path);
  download.download = file.name;
  actions.append(open, download);
  card.append(actions);
  return card;
}

function renderFiles() {
  const host = $('#file-list');
  host.replaceChildren();
  const query = state.query.trim().toLocaleLowerCase();
  const files = state.manifest.files.filter(file => {
    const matchesType = state.type === 'all' || file.type === state.type;
    const matchesQuery = !query || `${file.name} ${file.category} ${file.path}`.toLocaleLowerCase().includes(query);
    return matchesType && matchesQuery;
  });
  $('#file-count').textContent = `${files.length} of ${state.manifest.fileCount} files`;
  if (!files.length) {
    host.append(make('p', 'empty', 'No files match this search/filter.'));
    return;
  }
  for (const file of files) host.append(renderFileCard(file));
}

function closeLightbox() {
  $('#lightbox').classList.remove('open');
  $('#lightbox-image').removeAttribute('src');
}

async function init() {
  const status = $('#load-status');
  try {
    const response = await fetch('non-wa-files.json');
    if (!response.ok) throw new Error(`Could not load non-wa-files.json (HTTP ${response.status})`);
    state.manifest = await response.json();
    if (state.manifest.files.length !== state.manifest.fileCount) throw new Error('Manifest file count does not match its entries');
    status.hidden = true;
    renderFilters();
    renderFiles();
    $('#file-search').addEventListener('input', event => { state.query = event.target.value; renderFiles(); });
    $('#lightbox-close').addEventListener('click', closeLightbox);
    $('#lightbox').addEventListener('click', event => { if (event.target === $('#lightbox')) closeLightbox(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeLightbox(); });
    $('#theme-toggle').addEventListener('click', () => {
      document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    });
  } catch (error) {
    status.hidden = false;
    status.classList.add('error');
    status.textContent = `${error.message}. Serve the repository root over HTTP/HTTPS so the explorer can load its manifest.`;
  }
}

init();

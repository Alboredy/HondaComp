'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const appState = {
  data: null,
  selectedEventId: null,
  activeTab: 'evidence',
  evidenceType: 'all',
  callId: null,
  transcriptLines: [],
  transcriptText: '',
  activeTranscriptLine: -1
};

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function relativeUrl(path) {
  return path.split('/').map(part => encodeURIComponent(part)).join('/');
}

function getEvent(eventId) {
  return appState.data.milestones.find(event => event.id === eventId);
}

function getItem(itemId) {
  return appState.data.items.find(item => item.id === itemId);
}

function getRefsForEvent(eventId) {
  return appState.data.items.flatMap(item => item.links
    .filter(link => link.eventId === eventId)
    .flatMap(link => link.chatRefs.map(ref => ({ ...ref, itemId: item.id }))));
}

function getEventDateLabel(event) {
  const start = event.date.display;
  if (event.dateEnd) return `${start} – ${event.dateEnd.display}`;
  const additional = (event.additionalDates || []).map(stamp => stamp.display);
  return [start, ...additional].join(' · ');
}

function chatPageUrl(eventId) {
  return eventId ? `chat.html?event=${encodeURIComponent(eventId)}` : 'chat.html';
}

function renderTimeline() {
  const track = $('#timeline-track');
  track.replaceChildren();
  const orderedMilestones = [...appState.data.milestones]
    .sort((a, b) => a.date.value.localeCompare(b.date.value));
  for (const event of orderedMilestones) {
    const button = make('button', 'timeline-node');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(event.id === appState.selectedEventId));
    const dateLabel = make('span', 'node-date');
    const dateStamp = make('span', '', getEventDateLabel(event));
    dateStamp.dataset.sortDate = event.date.value;
    dateStamp.title = event.dateDetail;
    dateLabel.append(dateStamp);
    button.append(dateLabel);
    button.append(make('span', 'node-dot'));
    const title = make('strong', 'node-title', event.title);
    button.append(title);
    button.append(make('span', 'node-title-ar', event.titleAr));
    const count = appState.data.items.filter(item => item.links.some(link => link.eventId === event.id)).length;
    button.append(make('span', 'node-count', `${count} linked ${count === 1 ? 'item' : 'items'}`));
    button.addEventListener('click', () => selectEvent(appState.selectedEventId === event.id ? null : event.id));
    track.append(button);
  }
  renderEventDetail();
}

function renderEventDetail() {
  const host = $('#event-detail');
  host.replaceChildren();
  if (!appState.selectedEventId) {
    host.append(make('p', 'quiet', 'Select a milestone to focus its linked evidence. Open its linked WhatsApp messages in the separate conversation page.'));
    return;
  }
  const event = getEvent(appState.selectedEventId);
  if (!event) return;
  const heading = make('div', 'event-detail-heading');
  const titleBlock = make('div');
  titleBlock.append(make('h3', '', event.title));
  const arabic = make('p', 'arabic-title', event.titleAr);
  arabic.lang = 'ar';
  arabic.dir = 'rtl';
  titleBlock.append(arabic);
  heading.append(titleBlock, make('span', 'event-date-chip', getEventDateLabel(event)));
  host.append(heading, make('p', 'event-date-detail', event.dateDetail));
  host.append(make('p', 'event-summary', event.summary));
  const source = make('p', 'source-line', event.citation);
  host.append(source);
  const actions = make('div', 'inline-actions');
  const chatRefs = getRefsForEvent(event.id);
  if (chatRefs.length) {
    const chatButton = make('a', 'secondary-button', `Open ${chatRefs.length} linked WhatsApp message${chatRefs.length === 1 ? '' : 's'}`);
    chatButton.href = chatPageUrl(event.id);
    actions.append(chatButton);
  }
  host.append(actions);
}

function statusText(status) {
  if (status === 'confirmed') return 'Confirmed overlap';
  if (status === 'probable') return 'Probable link';
  if (status === 'uncertain') return 'Uncertain';
  if (status === 'unsupported') return 'Unsupported / not linked';
  return 'No timeline link';
}

function typeText(type) {
  return ({ marketplace: 'Marketplace', image: 'Image', screenshot: 'Screenshot', call: 'Call', workbook: 'Workbook', note: 'Text note', whatsapp: 'WhatsApp' })[type] || type;
}

function statusClass(status) {
  return `status-pill status-${status}`;
}

function renderSourceLinks(item, host) {
  const details = make('details', 'source-files');
  const summary = make('summary', '', `Repository source files (${item.files.length})`);
  details.append(summary);
  const list = make('ul');
  for (const path of item.files) {
    const row = make('li');
    const anchor = make('a', 'source-link', path);
    anchor.href = relativeUrl(path);
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.title = `Open ${path}`;
    row.append(anchor);
    list.append(row);
  }
  details.append(list);
  host.append(details);
}

function openEvidence(item) {
  if (item.type === 'call') {
    selectCall(item.id);
    setTab('calls');
    return;
  }
  const firstLinked = item.links[0];
  if (item.type === 'whatsapp') {
    window.location.href = chatPageUrl(firstLinked && firstLinked.eventId);
    return;
  }
  if (firstLinked) {
    selectEvent(firstLinked.eventId);
  }
}

function renderItemCard(item) {
  const card = make('article', 'evidence-card');
  card.id = `evidence-${item.id}`;
  card.dataset.type = item.type;
  const top = make('div', 'card-topline');
  const tags = make('div', 'tag-row');
  tags.append(make('span', 'type-pill', typeText(item.type)));
  tags.append(make('span', statusClass(item.status), statusText(item.status)));
  top.append(tags, make('span', 'exhibit-id', item.id.toUpperCase()));
  card.append(top, make('h3', 'card-title', item.label));
  card.append(make('p', 'card-summary', item.summary));

  const firstImage = item.files.find(path => /\.(jpe?g|png|webp|gif)$/i.test(path));
  if (firstImage) {
    const img = make('img', 'evidence-thumb');
    img.src = relativeUrl(firstImage);
    img.alt = item.label;
    img.loading = 'lazy';
    img.addEventListener('click', () => openLightbox(img.src, item.label));
    card.append(img);
  }

  const links = make('div', 'event-links');
  if (!item.links.length) {
    links.append(make('p', 'no-link-note', 'No timeline association established from this item alone.'));
  } else {
    for (const link of item.links) {
      const row = make('div', 'event-link');
      const title = make('div', 'event-link-title');
      const event = getEvent(link.eventId);
      title.append(make('strong', '', event ? event.title : link.eventId));
      title.append(make('span', statusClass(link.strength), statusText(link.strength)));
      row.append(title, make('p', 'event-relationship', link.relationship), make('p', 'event-why', link.why));
      const citations = make('details', 'citation-details');
      citations.append(make('summary', '', `Source basis (${link.citations.length})`));
      const citationList = make('ul');
      for (const citation of link.citations) citationList.append(make('li', '', citation));
      citations.append(citationList);
      row.append(citations);
      if (link.chatRefs.length) {
        const open = make('a', 'text-button', `Show ${link.chatRefs.length} linked chat message${link.chatRefs.length === 1 ? '' : 's'}`);
        open.href = chatPageUrl(link.eventId);
        row.append(open);
      }
      links.append(row);
    }
  }
  card.append(links);

  if (item.caveats && item.caveats.length) {
    const caveatDetails = make('details', 'caveat-details');
    caveatDetails.append(make('summary', '', `Limits / caveats (${item.caveats.length})`));
    const caveatList = make('ul');
    for (const caveat of item.caveats) caveatList.append(make('li', '', caveat));
    caveatDetails.append(caveatList);
    card.append(caveatDetails);
  }

  const actions = make('div', 'card-actions');
  if (item.type === 'call') {
    const button = make('button', 'primary-button', 'Listen and read transcript');
    button.type = 'button';
    button.addEventListener('click', () => openEvidence(item));
    actions.append(button);
  } else if (item.type === 'whatsapp') {
    const button = make('a', 'primary-button', 'Open WhatsApp conversation');
    button.href = chatPageUrl(item.links.length ? item.links[0].eventId : null);
    actions.append(button);
  } else {
    for (const path of item.files) {
      if (/\.(xlsx?|pdf|txt|zip|docx|pptx)$/i.test(path)) {
        const anchor = make('a', 'secondary-button', /\.xlsx?$/i.test(path) ? 'Open / download workbook' : 'Open source file');
        anchor.href = relativeUrl(path);
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        actions.append(anchor);
        break;
      }
    }
  }
  if (item.files.length > 1 || item.type === 'whatsapp') renderSourceLinks(item, card);
  if (actions.childNodes.length) card.append(actions);
  return card;
}

function renderEvidence() {
  const host = $('#evidence-list');
  host.replaceChildren();
  const filtered = appState.data.items.filter(item => {
    const matchesType = appState.evidenceType === 'all' || item.type === appState.evidenceType;
    const matchesEvent = !appState.selectedEventId || item.links.some(link => link.eventId === appState.selectedEventId);
    return matchesType && matchesEvent;
  });
  $('#evidence-count').textContent = `${filtered.length} ${filtered.length === 1 ? 'item' : 'items'}`;
  for (const item of filtered) host.append(renderItemCard(item));
  if (!filtered.length) host.append(make('p', 'empty-state', 'No evidence items match the selected filters.'));
}

function renderEvidenceFilters() {
  const host = $('#evidence-filters');
  host.replaceChildren();
  const types = [['all', 'All'], ['marketplace', 'Marketplace'], ['image', 'Images'], ['screenshot', 'Screenshots'], ['call', 'Calls'], ['workbook', 'Documents'], ['whatsapp', 'WhatsApp'], ['note', 'Notes']];
  for (const [type, label] of types) {
    const button = make('button', 'filter-chip', label);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(appState.evidenceType === type));
    button.addEventListener('click', () => {
      appState.evidenceType = type;
      renderEvidenceFilters();
      renderEvidence();
    });
    host.append(button);
  }
}

function selectEvent(eventId) {
  appState.selectedEventId = eventId;
  renderTimeline();
  renderEvidence();
}

function setTab(tab) {
  appState.activeTab = tab;
  $$('.tab-button').forEach(button => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
  $$('.view-panel').forEach(panel => { panel.hidden = panel.id !== `view-${tab}`; });
  if (tab === 'calls') syncTranscriptActiveLine();
  if (tab === 'evidence') renderEvidence();
}

function secondsFromTimestamp(value) {
  const parts = value.split(':').map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function parseTranscript(text) {
  const lines = text.split(/\r?\n/);
  const timeLineRegex = /^\[(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)\s*-\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)\]\s*(.*)$/;
  const transcriptLines = [];
  for (const sourceLine of lines) {
    const match = sourceLine.match(timeLineRegex);
    if (match) {
      transcriptLines.push({ startText: match[1], endText: match[2], start: secondsFromTimestamp(match[1]), end: secondsFromTimestamp(match[2]), text: match[3] });
    }
  }
  return { transcriptLines, rawLines: lines };
}

function getCurrentCall() {
  return getItem(appState.callId);
}

async function selectCall(itemId) {
  const item = getItem(itemId);
  if (!item || item.type !== 'call') return;
  appState.callId = itemId;
  const selector = $('#call-select');
  selector.value = itemId;
  const audio = $('#call-audio');
  audio.pause();
  audio.removeAttribute('src');
  audio.src = relativeUrl(item.audio);
  audio.load();
  $('#call-title').textContent = item.label;
  $('#call-source-link').href = relativeUrl(item.audio);
  $('#transcript-source-link').href = relativeUrl(item.transcript);
  $('#call-caveats').replaceChildren();
  for (const caveat of item.caveats) $('#call-caveats').append(make('li', '', caveat));
  $('#transcript-status').textContent = 'Loading supplied transcript…';
  $('#transcript-summary').replaceChildren();
  $('#transcript-lines').replaceChildren();
  appState.transcriptLines = [];
  appState.activeTranscriptLine = -1;
  try {
    const response = await fetch(relativeUrl(item.transcript));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    appState.transcriptText = await response.text();
    const parsed = parseTranscript(appState.transcriptText);
    appState.transcriptLines = parsed.transcriptLines;
    const headingIndex = parsed.rawLines.findIndex(line => /^\[\d{1,2}:\d{2}/.test(line.trim()));
    const summaryLines = headingIndex > 0 ? parsed.rawLines.slice(0, headingIndex) : [];
    const summaryText = summaryLines.join('\n').trim();
    if (summaryText) {
      const details = make('details', 'transcript-preface');
      details.append(make('summary', '', 'Transcript cover notes and summary (Arabic)'));
      const pre = make('pre', 'transcript-cover', summaryText);
      pre.lang = 'ar';
      pre.dir = 'rtl';
      details.append(pre);
      $('#transcript-summary').append(details);
    }
    renderTranscriptLines();
    $('#transcript-status').textContent = `${appState.transcriptLines.length} timestamped transcript segments. Select a segment to seek the recording.`;
  } catch (error) {
    $('#transcript-status').textContent = `Could not load transcript (${error.message}). Use the source link to open it.`;
  }
}

function renderTranscriptLines() {
  const host = $('#transcript-lines');
  host.replaceChildren();
  const query = $('#transcript-search').value.trim().toLocaleLowerCase();
  appState.transcriptLines.forEach((line, index) => {
    if (query && !line.text.toLocaleLowerCase().includes(query)) return;
    const button = make('button', 'transcript-line');
    button.type = 'button';
    button.dataset.lineIndex = String(index);
    button.append(make('span', 'transcript-time', line.startText));
    const text = make('span', 'transcript-text', line.text);
    text.lang = 'ar';
    text.dir = 'rtl';
    button.append(text);
    button.addEventListener('click', () => {
      const audio = $('#call-audio');
      audio.currentTime = line.start;
      if (audio.paused) audio.play().catch(() => {});
      syncTranscriptActiveLine();
    });
    host.append(button);
  });
  syncTranscriptActiveLine();
}

function syncTranscriptActiveLine() {
  const audio = $('#call-audio');
  if (!audio || !appState.transcriptLines.length) return;
  const time = Number(audio.currentTime || 0);
  let active = -1;
  for (let i = 0; i < appState.transcriptLines.length; i += 1) {
    const line = appState.transcriptLines[i];
    if (time >= line.start && time < Math.max(line.end, line.start + 0.2)) active = i;
  }
  $$('.transcript-line', $('#transcript-lines')).forEach(button => {
    const selected = Number(button.dataset.lineIndex) === active;
    button.classList.toggle('active', selected);
    if (selected && active !== appState.activeTranscriptLine && !audio.paused) button.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  appState.activeTranscriptLine = active;
}

function renderCallChoices() {
  const select = $('#call-select');
  select.replaceChildren();
  const calls = appState.data.items.filter(item => item.type === 'call');
  for (const item of calls) {
    const option = make('option', '', item.label);
    option.value = item.id;
    select.append(option);
  }
  if (calls.length) selectCall(calls[0].id);
}

function openLightbox(src, description) {
  const modal = $('#lightbox');
  $('#lightbox-image').src = src;
  $('#lightbox-image').alt = description || 'Full-size evidence image';
  modal.classList.add('open');
  $('#lightbox-close').focus();
}

function closeLightbox() {
  $('#lightbox').classList.remove('open');
  $('#lightbox-image').removeAttribute('src');
}

function renderPrivacyAndCoverage() {
  const timeline = $('#timeline-notes');
  timeline.replaceChildren();
  for (const note of appState.data.timelineNotes) timeline.append(make('li', '', note));
  const warning = make('div', 'public-warning');
  warning.append(make('strong', '', 'Privacy and access warning: '));
  warning.append(document.createTextNode('The password prompt is a client-side viewing barrier, not secure access control. Repository files remain accessible directly by their URLs, and the password can be inspected in the page code. Review and redact source material before sharing; do not treat this viewer as private.'));
  $('#privacy-warning').replaceChildren(warning);
}

async function init() {
  const status = $('#load-status');
  try {
    const dataResponse = await fetch('evidence-map.json');
    if (!dataResponse.ok) throw new Error(`Could not load evidence-map.json (HTTP ${dataResponse.status})`);
    appState.data = await dataResponse.json();
    const requestedEvent = new URLSearchParams(window.location.search).get('event');
    if (requestedEvent && appState.data.milestones.some(event => event.id === requestedEvent)) {
      appState.selectedEventId = requestedEvent;
    }
    status.hidden = true;
    renderPrivacyAndCoverage();
    renderTimeline();
    renderEvidenceFilters();
    renderEvidence();
    renderCallChoices();
    $$('.tab-button').forEach(button => button.addEventListener('click', () => setTab(button.dataset.tab)));
    $('#timeline-earlier').addEventListener('click', () => { $('#timeline-wrap').scrollBy({ left: -380, behavior: 'smooth' }); });
    $('#timeline-later').addEventListener('click', () => { $('#timeline-wrap').scrollBy({ left: 380, behavior: 'smooth' }); });
    $('#clear-event').addEventListener('click', () => selectEvent(null));
    $('#call-select').addEventListener('change', event => selectCall(event.target.value));
    $('#call-audio').addEventListener('timeupdate', syncTranscriptActiveLine);
    $('#call-audio').addEventListener('seeked', syncTranscriptActiveLine);
    $('#call-audio').addEventListener('play', syncTranscriptActiveLine);
    $('#call-audio').addEventListener('error', () => { $('#call-playback-note').textContent = 'The browser could not play this source file. Use the recording link to open or download it directly.'; });
    $('#playback-rate').addEventListener('change', event => { $('#call-audio').playbackRate = Number(event.target.value); });
    $('#transcript-search').addEventListener('input', renderTranscriptLines);
    $('#lightbox-close').addEventListener('click', closeLightbox);
    $('#lightbox').addEventListener('click', event => { if (event.target === $('#lightbox')) closeLightbox(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeLightbox(); });
    $('#theme-toggle').addEventListener('click', () => {
      const root = document.documentElement;
      const isDark = root.dataset.theme === 'dark' || (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
      root.dataset.theme = isDark ? 'light' : 'dark';
    });
  } catch (error) {
    status.hidden = false;
    status.classList.add('error');
    status.textContent = `${error.message}. Serve the repository root over HTTP/HTTPS; file:// URLs cannot fetch the evidence map.`;
  }
}

init();

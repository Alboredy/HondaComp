'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const appState = { data: null, messages: [], chatDateOrder: 'dmy', selectedEventId: null, query: '' };
const messageRegex = /^(\d{1,2}\/\d{1,2}\/\d{2,4},\s\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?)\s-\s([^:]+):\s(.*)$/;
const systemRegex = /^(\d{1,2}\/\d{1,2}\/\d{2,4},\s\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?)\s-\s(.*)$/;
const attachmentRegex = /^([^\r\n]+?\.(jpg|jpeg|png|webp|gif|opus|ogg|mp3|m4a|mp4|mov|pdf|docx|xlsx|xls|pptx|txt|zip))\s*\(file attached\)(.*)$/is;
const imageTypes = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const audioTypes = new Set(['opus', 'ogg', 'mp3', 'm4a']);
const videoTypes = new Set(['mp4', 'mov']);
const RIGHT_SIDE_SENDER = 'fahad';

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function relativeUrl(path) {
  return path.split('/').map(part => encodeURIComponent(part)).join('/');
}

function normalizeText(value) {
  return String(value || '').replace(/[\u200e\u200f\u200b\u00a0]/g, '').replace(/\s+/g, ' ').trim();
}

function parseChat(rawText) {
  appState.messages = [];
  appState.chatDateOrder = 'dmy';
  const lines = rawText.split(/\r?\n/);
  for (const originalLine of lines) {
    const dateMatch = originalLine.replace(/[\u200e\u200f]/g, '').match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4},/);
    if (!dateMatch) continue;
    const first = Number(dateMatch[1]);
    const second = Number(dateMatch[2]);
    if (first > 12 || second > 12) {
      appState.chatDateOrder = first > 12 ? 'dmy' : 'mdy';
      break;
    }
  }
  for (const originalLine of lines) {
    const line = originalLine.replace(/[\u200e\u200f]/g, '');
    const messageMatch = line.match(messageRegex);
    if (messageMatch) {
      const [, time, rawSender, content] = messageMatch;
      appState.messages.push({ type: 'msg', time, sender: rawSender.trim(), content });
      continue;
    }
    const systemMatch = line.match(systemRegex);
    if (systemMatch) {
      const [, time, content] = systemMatch;
      appState.messages.push({ type: 'sys', time, content });
    } else if (appState.messages.length && line.trim() !== '') {
      appState.messages[appState.messages.length - 1].content += `\n${line}`;
    }
  }
}

// The export has no source timezone; preserve its clock values as Cairo-local wall time.
function getCairoTimestampParts(value) {
  const match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),\s(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s?([APap][Mm]))?$/);
  if (!match) return { dateKey: value, dateLabel: value, timeLabel: '' };
  let [, firstDatePart, secondDatePart, year, hour, minute, second = '0', meridiem] = match;
  year = Number(year);
  if (year < 100) year += year < 50 ? 2000 : 1900;
  const month = Number(appState.chatDateOrder === 'dmy' ? secondDatePart : firstDatePart);
  const day = Number(appState.chatDateOrder === 'dmy' ? firstDatePart : secondDatePart);
  hour = Number(hour);
  minute = Number(minute);
  second = Number(second);
  if (meridiem) {
    const isPm = meridiem.toUpperCase() === 'PM';
    hour = (hour % 12) + (isPm ? 12 : 0);
  }
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  const intendedWallTime = Date.UTC(year, month - 1, day, hour, minute, second);
  let instant = intendedWallTime;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant))
      .filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
    const cairoWallTime = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const correction = intendedWallTime - cairoWallTime;
    instant += correction;
    if (correction === 0) break;
  }
  const cairoDate = new Date(instant);
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(cairoDate).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return {
    dateKey: `${dateParts.year}-${dateParts.month}-${dateParts.day}`,
    dateLabel: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    }).format(cairoDate),
    timeLabel: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(cairoDate)
  };
}

function getRefsForEvent(eventId) {
  if (!eventId || !appState.data) return [];
  return appState.data.items.flatMap(item => item.links
    .filter(link => link.eventId === eventId)
    .flatMap(link => link.chatRefs.map(ref => ({ ...ref, itemId: item.id }))));
}

function messageMatchesRef(message, ref) {
  if (message.time !== ref.timestamp) return false;
  return !ref.excerpt || normalizeText(message.content).includes(normalizeText(ref.excerpt));
}

function isRightSide(sender) {
  return sender.trim().toLocaleLowerCase() === RIGHT_SIDE_SENDER;
}

function displaySender(sender) {
  return isRightSide(sender) ? '+20 10 90667899' : sender;
}

function openLightbox(src, description) {
  $('#lightbox-image').src = src;
  $('#lightbox-image').alt = description || 'Full-size chat image';
  $('#lightbox').classList.add('open');
  $('#lightbox-close').focus();
}

function closeLightbox() {
  $('#lightbox').classList.remove('open');
  $('#lightbox-image').removeAttribute('src');
}

function renderAttachment(parent, content) {
  const match = content.match(attachmentRegex);
  if (!match) {
    parent.append(make('div', 'message-text', content));
    return;
  }
  const [, fileName, rawExtension, rawCaption] = match;
  const extension = rawExtension.toLowerCase();
  const url = relativeUrl(fileName);
  let element;
  if (imageTypes.has(extension)) {
    element = make('img', 'chat-image');
    element.src = url;
    element.loading = 'lazy';
    element.alt = `Image attachment: ${fileName}`;
    element.addEventListener('click', () => openLightbox(url, fileName));
  } else if (audioTypes.has(extension)) {
    element = document.createElement('audio');
    element.controls = true;
    element.preload = 'none';
    element.src = url;
    element.setAttribute('aria-label', `Audio attachment ${fileName}`);
  } else if (videoTypes.has(extension)) {
    element = document.createElement('video');
    element.className = 'chat-video';
    element.controls = true;
    element.preload = 'metadata';
    element.src = url;
    element.setAttribute('aria-label', `Video attachment ${fileName}`);
  } else {
    element = make('a', 'file-link', `▤  ${fileName}`);
    element.href = url;
    element.target = '_blank';
    element.rel = 'noopener noreferrer';
  }
  parent.append(element);
  if (rawCaption.trim()) parent.append(make('div', 'message-text', rawCaption.trim()));
}

function renderChat() {
  const box = $('#chat-box');
  if (!box) return;
  box.replaceChildren();
  const query = appState.query.trim().toLocaleLowerCase();
  const refs = getRefsForEvent(appState.selectedEventId);
  const fragment = document.createDocumentFragment();
  let visible = 0;
  let previousDate = '';
  let highlighted = 0;
  appState.messages.forEach((item, index) => {
    const searchable = `${item.content} ${item.sender || ''}`.toLocaleLowerCase();
    if (query && !searchable.includes(query)) return;
    visible += 1;
    const timestamp = getCairoTimestampParts(item.time);
    if (timestamp.dateKey !== previousDate) {
      const divider = make('div', 'date-divider', timestamp.dateLabel);
      divider.id = `date-${timestamp.dateKey}`;
      divider.setAttribute('role', 'separator');
      divider.setAttribute('aria-label', timestamp.dateLabel);
      fragment.append(divider);
      previousDate = timestamp.dateKey;
    }
    const rightSide = item.type === 'msg' && isRightSide(item.sender);
    const bubble = make('article', `message ${item.type === 'sys' ? 'system-message' : (rightSide ? 'sent' : 'received')}`);
    bubble.id = `chat-message-${index}`;
    bubble.dataset.timestamp = item.time;
    if (item.type === 'sys') {
      bubble.textContent = item.content;
    } else {
      if (!rightSide) bubble.append(make('div', 'message-sender', displaySender(item.sender)));
      renderAttachment(bubble, item.content);
      bubble.append(make('time', 'message-time', timestamp.timeLabel));
      if (refs.some(ref => messageMatchesRef(item, ref))) {
        bubble.classList.add('linked-highlight');
        highlighted += 1;
      }
    }
    fragment.append(bubble);
  });
  if (!visible) fragment.append(make('p', 'empty-state', query ? 'No messages match that search.' : 'This chat archive is empty.'));
  box.append(fragment);
  $('#msg-count').textContent = query ? `${visible} of ${appState.messages.length} messages` : `${appState.messages.length} messages`;
  const event = appState.selectedEventId && appState.data.milestones.find(item => item.id === appState.selectedEventId);
  if (event) {
    $('#chat-focus-note').textContent = `All messages are visible. ${highlighted} matching message${highlighted === 1 ? '' : 's'} linked to: ${event.title}.`;
    $('#timeline-link').href = `index.html?event=${encodeURIComponent(event.id)}`;
    requestAnimationFrame(() => {
      const first = $('.linked-highlight', box);
      if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  } else {
    $('#chat-focus-note').textContent = 'All conversation messages are shown. Open the timeline to view and follow milestone links.';
    $('#timeline-link').href = 'index.html';
  }
}

async function init() {
  const status = $('#load-status');
  try {
    const [mapResponse, chatResponse] = await Promise.all([fetch('evidence-map.json'), fetch('chat.txt')]);
    if (!mapResponse.ok) throw new Error(`Could not load evidence-map.json (HTTP ${mapResponse.status})`);
    if (!chatResponse.ok) throw new Error(`Could not load chat.txt (HTTP ${chatResponse.status})`);
    appState.data = await mapResponse.json();
    const eventId = new URLSearchParams(window.location.search).get('event');
    if (eventId && appState.data.milestones.some(event => event.id === eventId)) appState.selectedEventId = eventId;
    parseChat(await chatResponse.text());
    status.hidden = true;
    renderChat();
    $('#chat-search').addEventListener('input', event => {
      appState.query = event.target.value;
      renderChat();
    });
    $('#lightbox-close').addEventListener('click', closeLightbox);
    $('#lightbox').addEventListener('click', event => { if (event.target === $('#lightbox')) closeLightbox(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeLightbox(); });
    $('#theme-toggle').addEventListener('click', () => {
      const root = document.documentElement;
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    });
  } catch (error) {
    status.hidden = false;
    status.classList.add('error');
    status.textContent = `${error.message}. Serve the repository root over HTTP/HTTPS; file:// URLs cannot load the conversation and evidence data.`;
  }
}

init();

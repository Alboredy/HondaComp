'use strict';

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const state = { manifest: null, messages: [], dateOrder: 'dmy', query: '', selectedPath: '' };
  const messageRegex = /^(\d{1,2}\/\d{1,2}\/\d{2,4},\s\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?)\s-\s([^:]+):\s(.*)$/;
  const systemRegex = /^(\d{1,2}\/\d{1,2}\/\d{2,4},\s\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?)\s-\s(.*)$/;
  const attachmentRegex = /^([^\r\n]+?\.(jpg|jpeg|png|webp|gif|opus|ogg|mp3|m4a|mp4|mov|pdf|docx|xlsx|xls|pptx|txt|zip))\s*\(file attached\)(.*)$/is;
  const imageTypes = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
  const audioTypes = new Set(['opus', 'ogg', 'mp3', 'm4a']);
  const videoTypes = new Set(['mp4', 'mov']);
  const phone = '+20 10 90667899';

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function normalizeText(value) {
    return String(value || '').replace(/[\u200e\u200f\u200b\u00a0]/g, '').replace(/\s+/g, ' ').trim();
  }

  function parseChat(raw) {
    state.messages = [];
    state.dateOrder = 'dmy';
    const lines = raw.split(/\r?\n/);
    for (const original of lines) {
      const match = original.replace(/[\u200e\u200f]/g, '').match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4},/);
      if (!match) continue;
      const first = Number(match[1]);
      const second = Number(match[2]);
      if (first > 12 || second > 12) { state.dateOrder = first > 12 ? 'dmy' : 'mdy'; break; }
    }
    for (const original of lines) {
      const line = original.replace(/[\u200e\u200f]/g, '');
      const message = line.match(messageRegex);
      if (message) {
        state.messages.push({ type: 'message', time: message[1], sender: message[2].trim(), content: message[3] });
        continue;
      }
      const system = line.match(systemRegex);
      if (system) state.messages.push({ type: 'system', time: system[1], content: system[2] });
      else if (state.messages.length && line.trim()) state.messages[state.messages.length - 1].content += `\n${line}`;
    }
  }

  function timestampParts(value) {
    const match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),\s(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s?([APap][Mm]))?$/);
    if (!match) return { dateKey: value, dateLabel: value, timeLabel: '' };
    let [, a, b, year, hour, minute, second = '0', meridiem] = match;
    year = Number(year); if (year < 100) year += year < 50 ? 2000 : 1900;
    const day = Number(state.dateOrder === 'dmy' ? a : b);
    const month = Number(state.dateOrder === 'dmy' ? b : a);
    hour = Number(hour); minute = Number(minute); second = Number(second);
    if (meridiem) hour = (hour % 12) + (meridiem.toUpperCase() === 'PM' ? 12 : 0);
    const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dateLabel = new Intl.DateTimeFormat('ar-EG', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
    const timeLabel = new Intl.DateTimeFormat('ar-EG', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
    return { dateKey, dateLabel, timeLabel };
  }

  function isRightSide(sender) {
    const value = normalizeText(sender).toLocaleLowerCase();
    return value === 'mahmoud' || value === 'fahad' || value === phone.toLocaleLowerCase() || value.replace(/\D/g, '') === '201090667899';
  }

  function asset(path) { return window.hondaAssetUrl(path); }

  function attachmentURL(filename) {
    const clean = filename.replace(/^.*[\\/]/, '');
    return asset(`WhatsApp Chat/${clean}`);
  }

  function openImage(url, description) {
    const modal = $('#lightbox');
    $('#lightbox-image').src = url;
    $('#lightbox-image').alt = description;
    modal.hidden = false;
    $('#lightbox-close').focus();
  }

  function renderAttachment(parent, content) {
    const match = content.match(attachmentRegex);
    if (!match) {
      const text = make('div', 'message-text', content);
      text.dir = 'auto';
      parent.append(text);
      return;
    }
    const [, filename, rawExt, caption] = match;
    const ext = rawExt.toLowerCase();
    const url = attachmentURL(filename);
    let node;
    if (imageTypes.has(ext)) {
      node = make('img', 'chat-image'); node.src = url; node.loading = 'lazy'; node.alt = `صورة مرفقة: ${filename}`;
      node.addEventListener('click', () => openImage(url, filename));
    } else if (audioTypes.has(ext)) {
      node = document.createElement('audio'); node.controls = true; node.preload = 'none'; node.src = url; node.setAttribute('aria-label', `رسالة صوتية: ${filename}`);
    } else if (videoTypes.has(ext)) {
      node = document.createElement('video'); node.className = 'chat-video'; node.controls = true; node.preload = 'metadata'; node.src = url; node.setAttribute('aria-label', `مقطع فيديو: ${filename}`);
    } else {
      node = make('a', 'file-link', `▤  ${filename}`); node.href = url; node.target = '_blank'; node.rel = 'noopener noreferrer';
    }
    parent.append(node);
    if (caption.trim()) { const text = make('div', 'message-text', caption.trim()); text.dir = 'auto'; parent.append(text); }
  }

  function render() {
    const host = $('#chat-box');
    if (!host) return;
    host.replaceChildren();
    const query = state.query.trim().toLocaleLowerCase();
    const fragment = document.createDocumentFragment();
    let priorDate = '';
    let visible = 0;
    for (let messageIndex = 0; messageIndex < state.messages.length; messageIndex += 1) {
      const item = state.messages[messageIndex];
      const searchable = `${item.content} ${item.sender || ''}`.toLocaleLowerCase();
      if (query && !searchable.includes(query)) continue;
      visible += 1;
      const stamp = timestampParts(item.time);
      if (stamp.dateKey !== priorDate) {
        const divider = make('div', 'date-divider', stamp.dateLabel);
        divider.setAttribute('role', 'separator'); divider.setAttribute('aria-label', stamp.dateLabel);
        fragment.append(divider); priorDate = stamp.dateKey;
      }
      const sent = item.type === 'message' && isRightSide(item.sender);
      const bubble = make('article', `message ${item.type === 'system' ? 'system-message' : sent ? 'sent' : 'received'}`);
      bubble.dataset.messageIndex = String(messageIndex);
      bubble.dir = 'auto';
      if (item.type === 'system') bubble.textContent = item.content;
      else {
        if (!sent) bubble.append(make('div', 'message-sender', item.sender));
        renderAttachment(bubble, item.content);
        const time = make('time', 'message-time', stamp.timeLabel); time.dateTime = item.time; bubble.append(time);
      }
      fragment.append(bubble);
    }
    if (!visible) fragment.append(make('p', 'chat-empty', query ? 'لا توجد رسائل تطابق البحث.' : 'لا توجد رسائل في هذا التصدير.'));
    host.append(fragment);
    $('#chat-count').textContent = `${new Intl.NumberFormat('ar-EG').format(visible)} رسالة`;
    $('#chat-info').textContent = `${new Intl.NumberFormat('ar-EG').format(visible)} من ${new Intl.NumberFormat('ar-EG').format(state.messages.length)} رسالة — رسائل ${phone} تظهر على اليمين.`;
    host.scrollTop = host.scrollHeight;
  }

  function openMessage(date, time, match) {
    state.query = '';
    render();
    const wantedDate = String(date).split('-');
    let wantedKey = date;
    if (wantedDate.length === 3) {
      wantedKey = `${wantedDate[0]}-${wantedDate[1]}-${wantedDate[2]}`;
    }
    const normalizedMatch = normalizeText(match);
    let messageIndex = state.messages.findIndex(item => {
      const stamp = timestampParts(item.time);
      const content = normalizeText(item.content);
      const rawTime = item.time.match(/,\s(\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?)$/);
      const rawClock = rawTime ? rawTime[1].replace(/\s?[APap][Mm]$/, '') : '';
      return stamp.dateKey === wantedKey &&
        (!time || rawClock === time || stamp.timeLabel.replace(/\D/g, '') === time.replace(/\D/g, '') ||
          stamp.timeLabel === time) &&
        (!normalizedMatch || content.includes(normalizedMatch));
    });
    if (messageIndex < 0) {
      messageIndex = state.messages.findIndex(item =>
        timestampParts(item.time).dateKey === wantedKey &&
        normalizeText(item.content).includes(normalizedMatch));
    }
    if (messageIndex < 0) return;
    requestAnimationFrame(() => {
      const bubble = $(`.message[data-message-index="${messageIndex}"]`, $('#chat-box'));
      if (!bubble) return;
      bubble.classList.add('evidence-highlight');
      bubble.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  async function choose(path) {
    const chat = state.manifest && state.manifest.chats.find(item => item.path === path);
    if (!chat) return;
    state.selectedPath = path;
    const picker = $('#chat-picker'); if (picker) picker.value = path;
    $('#chat-title').textContent = chat.name.replace(/\.txt$/i, '');
    $('#chat-box').replaceChildren(make('p', 'chat-empty', 'جارٍ تحميل المحادثة…'));
    try {
      const response = await fetch(asset(chat.path), { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      parseChat(await response.text());
      render();
    } catch (error) {
      $('#chat-box').replaceChildren(make('p', 'chat-empty', `تعذّر تحميل المحادثة (${error.message}).`));
    }
  }

  async function update(manifest) {
    const previous = state.selectedPath;
    state.manifest = manifest;
    const chats = manifest.chats || [];
    $('#chat-count').textContent = `${new Intl.NumberFormat('ar-EG').format(chats.length)} ملف محادثة`;
    const pickerWrap = $('#chat-picker-wrap');
    const picker = $('#chat-picker');
    picker.replaceChildren();
    chats.forEach(chat => {
      const option = document.createElement('option'); option.value = chat.path; option.textContent = chat.name; picker.append(option);
    });
    pickerWrap.hidden = chats.length < 2;
    if (!chats.length) {
      state.messages = []; $('#chat-box').replaceChildren(make('p', 'chat-empty', 'لا توجد ملفات محادثة نصية في مجلد WhatsApp Chat.'));
      return;
    }
    const selected = chats.some(chat => chat.path === previous) ? previous : chats[0].path;
    await choose(selected);
  }

  function init(manifest) {
    $('#chat-search').addEventListener('input', event => { state.query = event.target.value; render(); });
    $('#chat-picker').addEventListener('change', event => choose(event.target.value));
    $('#lightbox-close').addEventListener('click', () => { $('#lightbox').hidden = true; $('#lightbox-image').removeAttribute('src'); });
    $('#lightbox').addEventListener('click', event => { if (event.target === $('#lightbox')) { $('#lightbox').hidden = true; $('#lightbox-image').removeAttribute('src'); } });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') { $('#lightbox').hidden = true; $('#lightbox-image').removeAttribute('src'); } });
    return update(manifest);
  }

  window.HondaChat = { init, update, openMessage };
})();

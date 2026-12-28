'use strict';

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const state = { callsManifest: null, chatManifest: null, evidenceManifest: null, selectedCall: null, transcriptLines: [], activeLine: -1, query: '', playerActivated: false, refreshing: false };
  const audio = $('#persistent-audio');
  const playerFrame = $('#player-frame');
  const controlsRow = $('#controls-row');
  const encoder = new TextEncoder();
  const arabicNumber = new Intl.NumberFormat('ar-EG');
  const sourceDirectory = decodeURIComponent(location.pathname).split('/').includes('Site Configuration');
  const rootPrefix = sourceDirectory ? '../' : './';

  window.hondaAssetUrl = path => {
    const safePath = String(path).split('/').map(part => encodeURIComponent(part)).join('/');
    return new URL(`${rootPrefix}${safePath}`, location.href).href;
  };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatDate(dateText) {
    const [year, month, day] = dateText.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 12));
    return new Intl.DateTimeFormat('ar-EG', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(Number(seconds))) return 'المدة غير متاحة';
    const total = Math.max(0, Math.round(Number(seconds)));
    const minutes = Math.floor(total / 60);
    const remain = total % 60;
    return `${arabicNumber.format(minutes)}:${String(remain).padStart(2, '0').replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])} دقيقة`;
  }

  function timeToSeconds(value) {
    const parts = value.split(':').map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  }

  function getCall(id) { return state.callsManifest?.calls.find(call => call.id === id) || null; }

  function updatePlayerLayout() {
    const visible = !playerFrame.hidden;
    controlsRow.classList.toggle('player-centered', visible && document.body.dataset.view === 'calls');
    controlsRow.classList.toggle('player-docked', visible && document.body.dataset.view !== 'calls');
  }

  function setView(name, focusTab = false) {
    if (!['calls', 'whatsapp', 'evidence'].includes(name)) name = 'calls';
    document.body.dataset.view = name;
    $$('.view-tab').forEach(tab => {
      const active = tab.dataset.view === name;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (focusTab && active) tab.focus();
    });
    $$('.view-panel').forEach(panel => { panel.hidden = panel.id !== `view-${name}`; });
    updatePlayerLayout();
    history.replaceState(null, '', `#${name}`);
    if (name === 'whatsapp') $('#chat-search').focus({ preventScroll: true });
  }

  function renderCallHistory() {
    const host = $('#call-history'); host.replaceChildren();
    const calls = state.callsManifest?.calls || [];
    calls.forEach(call => {
      const item = make('button', 'call-history-item');
      item.type = 'button'; item.setAttribute('role', 'listitem'); item.setAttribute('aria-current', String(call.id === state.selectedCall?.id));
      item.title = call.summary || call.audioName;
      item.append(make('span', 'history-date', formatDate(call.date)));
      item.append(make('span', 'history-duration', formatDuration(call.durationSeconds)));
      item.append(make('span', 'history-time', `الساعة ${call.time}`));
      item.addEventListener('click', () => selectCall(call.id));
      host.append(item);
    });
    $('#call-count').textContent = `${arabicNumber.format(calls.length)} مكالمات`;
  }

  function renderTranscript() {
    const host = $('#transcript-lines'); host.replaceChildren();
    const query = state.query.trim().toLocaleLowerCase();
    const lines = state.transcriptLines;
    let shown = 0;
    lines.forEach((line, index) => {
      if (query && !line.text.toLocaleLowerCase().includes(query)) return;
      shown += 1;
      const button = make('button', `transcript-line${index === state.activeLine ? ' active' : ''}`);
      button.type = 'button'; button.dataset.index = String(index); button.title = `الانتقال إلى ${line.startText}`;
      button.append(make('span', 'transcript-time', line.startText));
      const text = make('span', 'transcript-text', line.text); text.lang = 'ar'; text.dir = 'rtl'; button.append(text);
      button.addEventListener('click', () => {
        if (!state.selectedCall) return;
        if (!audio.src || audio.dataset.callId !== state.selectedCall.id) loadAudioSource(state.selectedCall);
        audio.currentTime = line.start;
        state.playerActivated = true; playerFrame.hidden = false; updatePlayerLayout();
        if (audio.paused) audio.play().catch(() => { $('#download-status').textContent = 'اضغط تشغيل من مشغل الصوت لبدء الاستماع.'; });
        setActiveLine(index);
      });
      host.append(button);
    });
    if (!shown) host.append(make('p', 'transcript-empty', query ? 'لا توجد مقاطع تطابق البحث.' : 'لا توجد مقاطع موقّتة في ملف التفريغ.'));
    $('#transcript-status').textContent = `${arabicNumber.format(shown)} مقطع موقّت${query ? ' مطابق للبحث' : ''} — اضغط على سطر للانتقال إلى توقيته.`;
  }

  function setActiveLine(index) {
    state.activeLine = index;
    $$('.transcript-line', $('#transcript-lines')).forEach(button => {
      const active = Number(button.dataset.index) === index;
      button.classList.toggle('active', active);
      if (active && !audio.paused) button.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  function syncTranscript() {
    if (!state.transcriptLines.length) return;
    const time = Number(audio.currentTime || 0);
    let active = -1;
    state.transcriptLines.forEach((line, index) => { if (time >= line.start && time < Math.max(line.end, line.start + .2)) active = index; });
    if (active !== state.activeLine) setActiveLine(active);
  }

  function parseTranscript(text) {
    const regex = /^\[(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)\s*-\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)\]\s*(.*)$/;
    const lines = [];
    text.split(/\r?\n/).forEach(source => {
      const match = source.match(regex);
      if (match) lines.push({ startText: match[1], endText: match[2], start: timeToSeconds(match[1]), end: timeToSeconds(match[2]), text: match[3] });
    });
    return lines;
  }

  function loadAudioSource(call) {
    if (audio.dataset.callId === call.id && audio.src) return;
    audio.pause(); audio.removeAttribute('src'); delete audio.dataset.callId;
    audio.src = window.hondaAssetUrl(call.audio); audio.dataset.callId = call.id; audio.load();
  }

  async function selectCall(id, options = {}) {
    const call = getCall(id); if (!call) return;
    state.selectedCall = call; state.query = $('#transcript-search').value.trim(); state.activeLine = -1;
    $('#selected-call-title').textContent = call.audioName;
    $('#selected-call-date').textContent = `${formatDate(call.date)} · ${call.time}`;
    $('#selected-duration').textContent = formatDuration(call.durationSeconds);
    $('#selected-summary').textContent = call.summary || 'لا يتضمن ملف التفريغ ملخصاً منفصلاً قبل المقاطع الموقّتة.';
    $('#selected-summary').title = 'ملخص مستخرج من ملف التفريغ النصي المرافق';
    $('#download-transcript').disabled = false; $('#download-audio').disabled = false; $('#download-both').disabled = false;
    $('#download-status').textContent = '';
    renderCallHistory();
    if (!options.preserveAudio && audio.dataset.callId && audio.dataset.callId !== call.id) {
      audio.pause(); audio.removeAttribute('src'); delete audio.dataset.callId;
    }
    $('#transcript-status').textContent = 'جارٍ تحميل التفريغ…';
    $('#transcript-lines').replaceChildren(make('p', 'transcript-empty', 'جارٍ تحميل التفريغ…'));
    try {
      const response = await fetch(window.hondaAssetUrl(call.transcript), { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      state.transcriptLines = parseTranscript(await response.text());
      renderTranscript();
    } catch (error) {
      state.transcriptLines = [];
      $('#transcript-status').textContent = `تعذّر تحميل التفريغ (${error.message}).`;
      $('#transcript-lines').replaceChildren(make('p', 'transcript-empty', 'يمكن تنزيل ملف التفريغ من أزرار المكالمة.'));
    }
  }

  function setDownload(url, filename) {
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.hidden = true;
    document.body.append(anchor); anchor.click(); anchor.remove();
  }

  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function zipStored(files) {
    const chunks = []; const central = []; let offset = 0;
    for (const file of files) {
      const name = encoder.encode(file.name); const bytes = file.bytes; const checksum = crc32(bytes);
      const local = new Uint8Array(30 + name.length); const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034B50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true); lv.setUint32(14, checksum, true); lv.setUint32(18, bytes.length, true); lv.setUint32(22, bytes.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
      chunks.push(local, bytes);
      const record = new Uint8Array(46 + name.length); const cv = new DataView(record.buffer);
      cv.setUint32(0, 0x02014B50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true); cv.setUint32(16, checksum, true); cv.setUint32(20, bytes.length, true); cv.setUint32(24, bytes.length, true);
      cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true); cv.setUint16(34, 0, true); cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true); cv.setUint32(42, offset, true); record.set(name, 46); central.push(record);
      offset += local.length + bytes.length;
    }
    const centralStart = offset; const centralSize = central.reduce((sum, item) => sum + item.length, 0);
    const end = new Uint8Array(22); const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054B50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, centralStart, true); ev.setUint16(20, 0, true);
    return new Blob([...chunks, ...central, end], { type: 'application/zip' });
  }

  async function downloadBoth() {
    const call = state.selectedCall; if (!call) return;
    const status = $('#download-status'); status.textContent = 'جارٍ تجهيز الملف المضغوط…';
    try {
      const [transcriptResponse, audioResponse] = await Promise.all([
        fetch(window.hondaAssetUrl(call.transcript)), fetch(window.hondaAssetUrl(call.audio))
      ]);
      if (!transcriptResponse.ok || !audioResponse.ok) throw new Error('تعذّر تنزيل أحد الملفين');
      const [transcript, recording] = await Promise.all([transcriptResponse.arrayBuffer(), audioResponse.arrayBuffer()]);
      const blob = zipStored([
        { name: call.transcriptName, bytes: new Uint8Array(transcript) },
        { name: call.audioName, bytes: new Uint8Array(recording) }
      ]);
      const url = URL.createObjectURL(blob);
      setDownload(url, `${call.date}_${call.time.replace(/:/g, '')}_call.zip`);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status.textContent = 'تم تجهيز تنزيل الصوت والتفريغ.';
    } catch (error) { status.textContent = `تعذّر إعداد الملف المضغوط: ${error.message}`; }
  }

  function bindCallActions() {
    $('#start-call').addEventListener('click', async () => {
      const call = state.selectedCall; if (!call) return;
      loadAudioSource(call); state.playerActivated = true; playerFrame.hidden = false; updatePlayerLayout();
      try { await audio.play(); $('#download-status').textContent = ''; }
      catch (_) { $('#download-status').textContent = 'تعذّر بدء التشغيل تلقائياً؛ استخدم أزرار مشغل الصوت بالأعلى.'; }
    });
    $('#download-transcript').addEventListener('click', () => { if (state.selectedCall) setDownload(window.hondaAssetUrl(state.selectedCall.transcript), state.selectedCall.transcriptName); });
    $('#download-audio').addEventListener('click', () => { if (state.selectedCall) setDownload(window.hondaAssetUrl(state.selectedCall.audio), state.selectedCall.audioName); });
    $('#download-both').addEventListener('click', downloadBoth);
    $('#transcript-search').addEventListener('input', event => { state.query = event.target.value; renderTranscript(); });
    audio.addEventListener('play', () => { state.playerActivated = true; playerFrame.hidden = false; $('#player-title').textContent = state.selectedCall?.audioName || 'تسجيل المكالمة'; updatePlayerLayout(); });
    audio.addEventListener('loadedmetadata', () => { if (Number.isFinite(audio.duration) && state.selectedCall) $('#selected-duration').textContent = formatDuration(audio.duration); });
    audio.addEventListener('pause', () => {
      state.playerActivated = false; playerFrame.hidden = true; updatePlayerLayout(); syncTranscript();
    });
    audio.addEventListener('timeupdate', syncTranscript); audio.addEventListener('seeked', syncTranscript);
    audio.addEventListener('error', () => { if (state.selectedCall) $('#download-status').textContent = 'تعذّر تشغيل هذا الملف في المتصفح؛ يمكن تنزيل التسجيل مباشرةً.'; });
  }

  async function updateCalls(manifest, preservePlayback = false) {
    const previousId = state.selectedCall?.id;
    state.callsManifest = manifest;
    if (preservePlayback && previousId && getCall(previousId)) {
      state.selectedCall = getCall(previousId); renderCallHistory();
      $('#selected-call-title').textContent = state.selectedCall.audioName;
      $('#selected-call-date').textContent = `${formatDate(state.selectedCall.date)} · ${state.selectedCall.time}`;
      $('#selected-duration').textContent = formatDuration(state.selectedCall.durationSeconds);
      $('#selected-summary').textContent = state.selectedCall.summary || 'لا يتضمن ملف التفريغ ملخصاً منفصلاً قبل المقاطع الموقّتة.';
      if (audio.dataset.callId === state.selectedCall.id && !audio.paused) return;
      await selectCall(state.selectedCall.id, { preserveAudio: true });
      return;
    }
    renderCallHistory();
    const first = manifest.calls?.[0];
    if (first) await selectCall(first.id);
    else {
      $('#call-history').replaceChildren(make('p', 'transcript-empty', 'لا توجد تسجيلات مكالمات في المجلد.'));
      $('#selected-call-title').textContent = 'لا توجد مكالمات'; $('#selected-summary').textContent = '';
      $('#call-count').textContent = '٠ مكالمات';
    }
  }

  async function fetchManifest(name) {
    const response = await fetch(new URL(name, location.href), { cache: 'no-store' });
    if (!response.ok) throw new Error(`تعذّر تحميل ${name} (HTTP ${response.status})`);
    return response.json();
  }

  async function refreshInventories() {
    if (state.refreshing) return;
    state.refreshing = true;
    try {
      const [calls, chat, evidence] = await Promise.all([
        fetchManifest('call-recordings.json'), fetchManifest('whatsapp-files.json'), fetchManifest('non-wa-files.json')
      ]);
      const changed = calls.version !== state.callsManifest.version || chat.version !== state.chatManifest.version || evidence.version !== state.evidenceManifest.version;
      if (changed) {
        const wasPlaying = !audio.paused && !audio.ended;
        await updateCalls(calls, wasPlaying);
        await window.HondaChat.update(chat);
        window.HondaEvidence.update(evidence);
        state.chatManifest = chat; state.evidenceManifest = evidence;
        $('#update-status').textContent = 'تم تحديث فهارس الملفات من أحدث نشر للمستودع.'; $('#update-status').hidden = false;
        setTimeout(() => { $('#update-status').hidden = true; }, 8000);
      }
    } catch (_) {
      // A transient CDN/deployment response should not interrupt reading or playback.
    } finally { state.refreshing = false; }
  }

  function bindNavigation() {
    $$('.view-tab').forEach(tab => tab.addEventListener('click', () => setView(tab.dataset.view)));
    $('#view-nav')?.addEventListener('keydown', event => {
      const tabs = $$('.view-tab'); const index = tabs.indexOf(document.activeElement);
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault(); const delta = event.key === 'ArrowLeft' ? 1 : -1; setView(tabs[(index + delta + tabs.length) % tabs.length].dataset.view, true);
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault(); const tab = event.key === 'Home' ? tabs[0] : tabs[tabs.length - 1]; setView(tab.dataset.view, true);
      }
    });
  }

  async function openCallEvidence(callId, start) {
    setView('calls');
    await selectCall(callId);
    const call = getCall(callId);
    if (!call) return;
    loadAudioSource(call);
    const seekToEvidence = () => {
      if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(Number(start), audio.duration);
      else audio.currentTime = Number(start);
    };
    if (audio.readyState >= 1) seekToEvidence();
    else audio.addEventListener('loadedmetadata', seekToEvidence, { once: true });
    audio.addEventListener('canplay', seekToEvidence, { once: true });
    setTimeout(seekToEvidence, 500);
    setTimeout(seekToEvidence, 1500);
    playerFrame.hidden = false;
    $('#player-title').textContent = call.audioName;
    updatePlayerLayout();
    const targetLine = state.transcriptLines.findIndex(line => Number(start) >= line.start && Number(start) <= line.end);
    if (targetLine >= 0) setActiveLine(targetLine);
    $('#view-calls').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function openChatEvidence(date, time, match) {
    setView('whatsapp');
    await window.HondaChat.openMessage(date, time, match);
  }

  function bindEvidenceReview() {
    $$('.evidence-row').forEach(row => {
      const open = () => {
        if (row.dataset.call) openCallEvidence(row.dataset.call, row.dataset.start);
        if (row.dataset.chatDate) openChatEvidence(row.dataset.chatDate, row.dataset.chatTime, row.dataset.chatMatch);
      };
      row.addEventListener('click', open);
      row.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      });
    });
  }

  async function init() {
    bindNavigation(); bindCallActions(); bindEvidenceReview();
    const requested = location.hash.slice(1);
    setView(['calls', 'whatsapp', 'evidence'].includes(requested) ? requested : 'calls');
    try {
      const [calls, chat, evidence] = await Promise.all([
        fetchManifest('call-recordings.json'), fetchManifest('whatsapp-files.json'), fetchManifest('non-wa-files.json')
      ]);
      state.callsManifest = calls; state.chatManifest = chat; state.evidenceManifest = evidence;
      $('#load-status').hidden = true;
      await updateCalls(calls);
      await window.HondaChat.init(chat);
      window.HondaEvidence.init(evidence);
      setInterval(refreshInventories, 60000);
      window.HondaApp = { setView, refreshInventories, state };
    } catch (error) {
      const status = $('#load-status'); status.classList.add('error');
      status.textContent = `${error.message}. تأكد من فتح الموقع عبر HTTP/HTTPS وأن ملفات البيانات متاحة.`;
    }
  }

  init();
})();

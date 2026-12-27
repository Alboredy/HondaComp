'use strict';

(() => {
  const PAGE_SCRIPTS = new Set(['app.js', 'chat.js', 'documents.js', 'viewer.js']);
  const scriptTag = document.currentScript;
  const pageScript = scriptTag && scriptTag.dataset.pageScript;
  const gate = document.getElementById('access-gate');
  const form = document.getElementById('access-form');
  const input = document.getElementById('access-password');
  const error = document.getElementById('access-error');
  const SESSION_KEY = 'hondaEvidenceViewerUnlocked';
  const PASSWORD = '13262';

  if (!PAGE_SCRIPTS.has(pageScript) || !gate || !form || !input || !error) return;

  function loadPageScript() {
    const page = document.createElement('script');
    page.src = pageScript;
    page.onerror = () => {
      error.textContent = 'تعذّر تحميل محتوى العارض. حدّث الصفحة وحاول مرة أخرى.';
      gate.hidden = false;
      document.body.classList.add('site-locked');
    };
    document.body.append(page);
  }

  function unlock() {
    document.body.classList.remove('site-locked');
    gate.hidden = true;
    loadPageScript();
  }

  try {
    if (sessionStorage.getItem(SESSION_KEY) === '1') {
      unlock();
      return;
    }
  } catch (_) {
    // Continue without remembered unlock state if storage is disabled.
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (input.value.trim() !== PASSWORD) {
      error.textContent = 'كلمة المرور غير صحيحة. حاول مرة أخرى.';
      input.select();
      return;
    }
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch (_) {
      // The current page can still be unlocked when storage is disabled.
    }
    error.textContent = '';
    unlock();
  });
})();

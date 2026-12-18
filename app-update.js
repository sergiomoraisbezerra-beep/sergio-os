/* Version check and user-mediated reload: never erase browser storage or reload an active edit. */
(function (root) {
  'use strict';

  function create(options) {
    const win = options.window;
    const doc = options.document;
    const currentBuild = String(options.build || '');
    const fetchImpl = options.fetchImpl || win.fetch.bind(win);
    const reload = options.reload || (() => win.location.reload());
    const flushLocal = options.flushLocal || (() => true);
    const syncSafe = options.syncSafe || (() => true);
    const setTimer = options.setTimeout || win.setTimeout.bind(win);
    const clearTimer = options.clearTimeout || win.clearTimeout.bind(win);
    let lastCheck = 0;
    let availableBuild = '';
    let monitorTimer = null;
    let running = false;
    let lastNoticeKey = '';

    function hasOpenEdit() {
      const active = doc.activeElement;
      const typing = !!(active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)));
      const hasSheet = !!doc.querySelector('#sheets .sheet, .sheet[role="dialog"]');
      // A persistent, unfocused Agenda search is navigation/filter UI, not an edit.
      // Keep every other form protected; focused controls are caught by `typing`.
      const passiveAgendaSearch = doc.querySelector('form.ag-search[data-form="agendaSearch"]');
      const hasForm = Array.from(doc.querySelectorAll('form')).some(form => form !== passiveAgendaSearch);
      const hasContentEditor = !!doc.querySelector('[contenteditable="true"]');
      const locked = !!doc.getElementById('lock');
      return typing || hasContentEditor || hasSheet || hasForm || locked;
    }

    function safeToReload() {
      return !doc.hidden && !hasOpenEdit() && !!syncSafe();
    }

    function ensureNotice() {
      let el = doc.getElementById('app-update-notice');
      if (el) return el;
      el = doc.createElement('aside');
      el.id = 'app-update-notice';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.hidden = true;
      el.style.cssText = 'position:fixed;z-index:10000;top:env(safe-area-inset-top, 0px);left:12px;right:12px;max-width:560px;margin:8px auto;padding:13px 16px;border:1px solid #ffffff2b;border-radius:16px;background:#17191df2;color:#fff;box-shadow:0 8px 30px #0005;font:500 14px/1.4 system-ui,sans-serif;';
      doc.body.appendChild(el);
      return el;
    }

    function render() {
      if (!availableBuild) return;
      const el = ensureNotice();
      const safe = safeToReload();
      el.hidden = false;
      const syncPending = !syncSafe();
      const reason = doc.hidden ? 'Volte ao app para atualizar com segurança.' : hasOpenEdit() ? 'Conclua a edição e feche formulários ou folhas para atualizar com segurança.' : syncPending ? 'A sincronização está pendente; aguarde antes de atualizar.' : 'Seus dados locais serão preservados.';
      const noticeKey = (safe ? 'safe:' : 'blocked:') + reason;
      if (!el.hidden && noticeKey === lastNoticeKey) return;
      lastNoticeKey = noticeKey;
      el.innerHTML = '<div style="display:flex;align-items:center;gap:12px;justify-content:space-between"><span><strong>Nova versão pronta.</strong><br>' +
        reason +
        '</span><button type="button" data-update-reload style="flex:0 0 auto;border:0;border-radius:10px;padding:9px 12px;background:#78a9ff;color:#07111f;font:600 14px system-ui,sans-serif"' +
        (safe ? '' : ' disabled aria-disabled="true"') + '>Atualizar</button></div>';
      const button = el.querySelector('[data-update-reload]');
      if (button) button.addEventListener('click', applyUpdate, { once: true });
    }

    function applyUpdate() {
      if (!availableBuild || !safeToReload()) { render(); return false; }
      try {
        if (flushLocal() === false) { render(); return false; }
      } catch (e) { render(); return false; }
      // Reload only after a deliberate tap, with no active form/sheet and no sync in flight.
      reload();
      return true;
    }

    async function check(force) {
      if (running || (!force && Date.now() - lastCheck < 60000)) return false;
      lastCheck = Date.now();
      running = true;
      try {
        const response = await fetchImpl('./index.html?build-check=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' });
        if (!response || !response.ok) return false;
        const text = await response.text();
        const match = text.match(/const BUILD = ['"]([0-9]+)['"]/);
        if (!match || Number(match[1]) <= Number(currentBuild)) return false;
        const isNewBuild = !availableBuild || Number(match[1]) > Number(availableBuild);
        availableBuild = match[1];
        if (isNewBuild && options.onAvailable) {
          try { Promise.resolve(options.onAvailable(availableBuild)).catch(() => {}); } catch (e) {}
        }
        render();
        return true;
      } catch (e) {
        return false;
      } finally {
        running = false;
      }
    }

    function onSafeStateChange() {
      if (availableBuild) render();
    }
    function onVisible() {
      if (doc.hidden) return;
      check(true);
      onSafeStateChange();
    }
    const onFocusOut = () => setTimer(onSafeStateChange, 0);
    function start() {
      if (options.start !== false) check(true);
      doc.addEventListener('visibilitychange', onVisible);
      win.addEventListener('focus', onVisible);
      doc.addEventListener('focusin', onSafeStateChange);
      doc.addEventListener('focusout', onFocusOut);
      doc.addEventListener('input', onSafeStateChange);
      // Watch sheet/form insertion/removal and sync settling without any storage reads/writes.
      if (options.monitor !== false) {
        monitorTimer = setTimer(function monitor() {
          if (availableBuild) onSafeStateChange();
          monitorTimer = setTimer(monitor, 1500);
        }, 1500);
      }
    }
    function stop() {
      if (monitorTimer !== null) clearTimer(monitorTimer);
      monitorTimer = null;
      doc.removeEventListener('visibilitychange', onVisible);
      win.removeEventListener('focus', onVisible);
      doc.removeEventListener('focusin', onSafeStateChange);
      doc.removeEventListener('focusout', onFocusOut);
      doc.removeEventListener('input', onSafeStateChange);
    }
    return { start, stop, check, applyUpdate, safeToReload, get availableBuild() { return availableBuild; } };
  }

  root.SergioAppUpdate = { create };
})(typeof window !== 'undefined' ? window : globalThis);

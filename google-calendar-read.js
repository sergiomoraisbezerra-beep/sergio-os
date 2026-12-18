/* Read-only Google Calendar client. Tokens and returned events exist only in this page's memory. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SergioGoogleCalendarRead = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const API_ROOT = 'https://www.googleapis.com/calendar/v3';
  const READONLY_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
  const DEFAULT_TIME_ZONE = 'America/Araguaina';
  const dateISO = (d, timeZone = DEFAULT_TIME_ZONE) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const part = type => parts.find(x => x.type === type).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  const plusDays = (iso, days) => {
    const [y, m, d] = iso.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d + days));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  };
  const localMidnightIso = (iso, timeZone = DEFAULT_TIME_ZONE) => {
    const [y, m, d] = iso.split('-').map(Number);
    const target = Date.UTC(y, m - 1, d);
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(target));
    const value = type => Number(parts.find(x => x.type === type).value);
    const represented = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
    return new Date(target - (represented - target)).toISOString();
  };
  function visibleRange(dateISOValue, mode) {
    const [y, m, d] = dateISOValue.split('-').map(Number);
    const selected = new Date(Date.UTC(y, m - 1, d));
    if (mode === 'day') return { start: dateISOValue, end: plusDays(dateISOValue, 1) };
    if (mode === 'week') {
      const mondayOffset = (selected.getUTCDay() + 6) % 7;
      const start = plusDays(dateISOValue, -mondayOffset);
      return { start, end: plusDays(start, 7) };
    }
    if (mode === 'list') {
      const start = `${dateISOValue.slice(0, 7)}-01`;
      const [monthYear, month] = [Number(start.slice(0, 4)), Number(start.slice(5, 7))];
      const endDate = new Date(Date.UTC(monthYear, month, 1));
      const end = `${endDate.getUTCFullYear()}-${String(endDate.getUTCMonth() + 1).padStart(2, '0')}-${String(endDate.getUTCDate()).padStart(2, '0')}`;
      return { start, end };
    }
    // Month grid shows six complete Monday-first weeks.
    const first = new Date(Date.UTC(y, m - 1, 1));
    const start = plusDays(`${dateISOValue.slice(0, 7)}-01`, -((first.getUTCDay() + 6) % 7));
    return { start, end: plusDays(start, 42) };
  }
  function toEvent(item, timeZone = DEFAULT_TIME_ZONE) {
    if (!item || !item.id || !item.start || !item.end) return null;
    const start = item.start, end = item.end;
    let startDate, endDate, formEndDate = '', startTime = '', endTime = '', allDay = false;
    if (start.date && end.date) {
      allDay = true;
      startDate = start.date;
      endDate = plusDays(end.date, -1); // Calendar API end.date is exclusive.
    } else if (start.dateTime && end.dateTime) {
      const a = new Date(start.dateTime), b = new Date(end.dateTime);
      if (!Number.isFinite(a.getTime()) || !Number.isFinite(b.getTime())) return null;
      startDate = dateISO(a, timeZone);
      endDate = dateISO(new Date(b.getTime() - 1), timeZone);
      // endDate is the last calendar day on which the event is visible; the edit
      // form needs the actual local date of Google's exclusive end instant.
      formEndDate = dateISO(b, timeZone);
      const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      startTime = clock.format(a);
      endTime = clock.format(b);
    } else return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return null;
    return {
      id: `google:${item.id}`, googleId: String(item.id), source: 'google', readOnly: false,
      etag: String(item.etag || ''), recurringEventId: String(item.recurringEventId || ''),
      title: String(item.summary || '(Sem título)'), startDate, endDate, formEndDate, allDay, startTime, endTime,
      location: String(item.location || ''), description: String(item.description || ''),
      category: 'Google', color: '#4285f4'
    };
  }
  function matchesEvent(event, query) {
    const q = String(query || '').trim().toLocaleLowerCase('pt-BR');
    return !q || [event.title, event.location, event.description, event.category, event.source === 'google' ? 'Google Agenda' : ''].join(' ').toLocaleLowerCase('pt-BR').includes(q);
  }
  function createReader(options = {}) {
    const fetchImpl = options.fetchImpl || ((...args) => fetch(...args));
    const timeZone = options.timeZone || DEFAULT_TIME_ZONE;
    let token = null, expiresAt = 0, events = [], rangeKey = '', error = '', loading = false, requestId = 0, sessionId = 0, expired = false;
    const controllers = new Set();
    const EXPIRED_MESSAGE = 'A autorização expirou. Conecte novamente para continuar lendo.';
    function invalidateSession(message = '', wasExpired = false) {
      ++sessionId;
      ++requestId;
      controllers.forEach(controller => controller.abort());
      controllers.clear();
      token = null;
      expiresAt = 0;
      events = [];
      rangeKey = '';
      error = message;
      loading = false;
      expired = wasExpired;
    }
    function isAuthorized() {
      if (token && Date.now() >= expiresAt - 30000) invalidateSession(EXPIRED_MESSAGE, true);
      return !!token && Date.now() < expiresAt - 30000;
    }
    async function load(range, force = false) {
      if (!isAuthorized()) {
        const e = new Error(error || EXPIRED_MESSAGE);
        error = e.message;
        throw e;
      }
      const key = `${range.start}/${range.end}`;
      if (!force && key === rangeKey) return events.slice();
      controllers.forEach(controller => controller.abort());
      controllers.clear();
      const thisRequest = ++requestId;
      const thisSession = sessionId;
      const sessionToken = token;
      if (key !== rangeKey) events = [];
      rangeKey = key;
      loading = true;
      error = '';
      try {
        const all = [];
        const assertCurrent = () => {
          if (thisRequest !== requestId || token !== sessionToken) {
            const stale = new Error('A leitura do Google Agenda foi interrompida.');
            stale.name = 'AbortError';
            throw stale;
          }
        };
        let pageToken = '';
        do {
          // Do not start another page with a token from a disconnected session.
          assertCurrent();
          const params = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', timeMin: localMidnightIso(range.start, timeZone), timeMax: localMidnightIso(range.end, timeZone) });
          if (pageToken) params.set('pageToken', pageToken);
          const controller = new AbortController();
          controllers.add(controller);
          let response;
          try {
            response = await fetchImpl(`${API_ROOT}/calendars/primary/events?${params.toString()}`, {
              method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: controller.signal
            });
          } finally { controllers.delete(controller); }
          const body = await response.json().catch(() => ({}));
          // json() can remain pending after disconnect; discard its result before
          // inspecting pagination or issuing another request.
          assertCurrent();
          if (!response.ok) {
            const err = new Error(body && body.error && body.error.message || `Google Agenda respondeu ${response.status}.`);
            err.status = response.status;
            throw err;
          }
          if (Array.isArray(body.items)) all.push(...body.items);
          pageToken = body.nextPageToken || '';
        } while (pageToken);
        const normalized = all.map(item => toEvent(item, timeZone)).filter(Boolean);
        if (thisRequest === requestId) { events = normalized; error = ''; }
        return normalized.slice();
      } catch (e) {
        if (e && e.status === 401 && thisSession === sessionId && token === sessionToken) {
          invalidateSession(e.message || EXPIRED_MESSAGE, true);
        } else if (thisRequest === requestId) error = e && e.message || 'Não foi possível ler o Google Agenda.';
        throw e;
      } finally {
        if (thisRequest === requestId) loading = false;
      }
    }
    return {
      connect(accessToken, expiresInSeconds = 3500) {
        if (!accessToken) throw new Error('O Google não retornou um token de acesso.');
        ++sessionId;
        ++requestId;
        controllers.forEach(controller => controller.abort()); controllers.clear();
        token = String(accessToken);
        expiresAt = Date.now() + Math.max(0, Number(expiresInSeconds) || 3500) * 1000;
        expired = false;
        loading = false;
        rangeKey = '';
        events = [];
        error = '';
      },
      load,
      disconnect(onRevoke) {
        const previousToken = token;
        invalidateSession();
        expired = false;
        if (previousToken && typeof onRevoke === 'function') { try { onRevoke(previousToken); } catch (e) {} }
      },
      get events() { isAuthorized(); return events.slice(); },
      get connected() { isAuthorized(); return !!token || expired; },
      get expired() { isAuthorized(); return expired; },
      get authorized() { return isAuthorized(); },
      get loading() { isAuthorized(); return loading; },
      get error() { isAuthorized(); return error; },
      get rangeKey() { isAuthorized(); return rangeKey; },
      scope: READONLY_SCOPE
    };
  }
  return { API_ROOT, READONLY_SCOPE, DEFAULT_TIME_ZONE, visibleRange, localMidnightIso, toEvent, matchesEvent, createReader };
});

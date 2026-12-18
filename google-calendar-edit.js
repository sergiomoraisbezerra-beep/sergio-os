/* Narrow Google Calendar event editor. The app supplies an explicitly granted, in-memory token. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SergioGoogleCalendarEdit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const API_ROOT = 'https://www.googleapis.com/calendar/v3';
  const WRITE_SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned';
  const DEFAULT_TIME_ZONE = 'America/Araguaina';

  function plusDays(iso, days) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d + days));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const [y, m, d] = value.split('-').map(Number), date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }
  function zoneParts(date, timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(date);
    const get = type => Number(parts.find(part => part.type === type).value);
    return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
  }
  function localWallToIso(date, time, timeZone = DEFAULT_TIME_ZONE) {
    if (!validDate(date) || !/^\d{2}:\d{2}$/.test(String(time || ''))) throw new Error('Data ou horário inválido.');
    const [year, month, day] = date.split('-').map(Number), [hour, minute] = time.split(':').map(Number);
    if (hour > 23 || minute > 59) throw new Error('Horário inválido.');
    const target = Date.UTC(year, month - 1, day, hour, minute);
    const offsetAt = instant => {
      const p = zoneParts(new Date(instant), timeZone);
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
    };
    let instant = target - offsetAt(target);
    instant = target - offsetAt(instant); // resolve offset transitions without assuming the device zone
    const p = zoneParts(new Date(instant), timeZone);
    if (p.year !== year || p.month !== month || p.day !== day || p.hour !== hour || p.minute !== minute) {
      throw new Error('Esse horário não existe neste fuso por causa da mudança de horário local.');
    }
    return new Date(instant).toISOString();
  }
  function buildPatch(fields, timeZone = DEFAULT_TIME_ZONE) {
    const title = String(fields.title || '').trim();
    const startDate = String(fields.startDate || ''), endDate = String(fields.endDate || '');
    if (!title || title.length > 120 || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      throw new Error('Confira o título e as datas do evento.');
    }
    const patch = {
      summary: title,
      location: String(fields.location || '').trim(),
      description: String(fields.description || '').trim()
    };
    if (fields.allDay) {
      patch.start = { date: startDate };
      patch.end = { date: plusDays(endDate, 1) }; // Google uses an exclusive all-day end.
      return patch;
    }
    const startTime = String(fields.startTime || ''), endTime = String(fields.endTime || '');
    const start = localWallToIso(startDate, startTime, timeZone);
    const end = localWallToIso(endDate, endTime, timeZone);
    if (Date.parse(end) <= Date.parse(start)) throw new Error('O fim do evento precisa ser depois do início.');
    patch.start = { dateTime: start, timeZone };
    patch.end = { dateTime: end, timeZone };
    return patch;
  }
  async function responseBody(response) { return response.json().catch(() => ({})); }
  async function checkedFetch(fetchImpl, url, init) {
    const response = await fetchImpl(url, init);
    const body = response.status === 204 ? {} : await responseBody(response);
    if (!response.ok) {
      const error = new Error(body && body.error && body.error.message || `Google Agenda respondeu ${response.status}.`);
      error.status = response.status;
      if (response.status === 412) error.code = 'EDIT_CONFLICT';
      if (response.status === 401) error.code = 'AUTH_EXPIRED';
      if (response.status === 403) error.code = 'NO_WRITE_PERMISSION';
      throw error;
    }
    return body;
  }
  function createEditor(options = {}) {
    const fetchImpl = options.fetchImpl || ((...args) => fetch(...args));
    const getToken = options.getToken;
    const timeZone = options.timeZone || DEFAULT_TIME_ZONE;
    async function updateOccurrence(event, fields) {
      if (!event || event.source !== 'google' || !event.googleId || !event.etag) {
        throw new Error('Este evento não tem uma versão Google válida para editar. Atualize a agenda e tente novamente.');
      }
      if (typeof getToken !== 'function') throw new Error('A autorização de edição do Google não está configurada.');
      const token = await getToken();
      if (!token) throw new Error('O Google não concedeu autorização de edição.');
      const path = `/calendars/primary/events/${encodeURIComponent(event.googleId)}`;
      const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
      const latest = await checkedFetch(fetchImpl, `${API_ROOT}${path}`, { method: 'GET', headers });
      if (!latest || !latest.etag || latest.etag !== event.etag) {
        const conflict = new Error('Este evento mudou no Google desde que você o abriu. Atualize a agenda, confira os dados e reaplique sua edição.');
        conflict.status = 412;
        conflict.code = 'EDIT_CONFLICT';
        throw conflict;
      }
      if (latest.status === 'cancelled') throw new Error('Este evento foi cancelado no Google e não pode mais ser editado.');
      if (Array.isArray(latest.recurrence) && latest.recurrence.length && !latest.recurringEventId) {
        throw new Error('Este é o evento principal de uma série. Por segurança, a série não será alterada; abra uma ocorrência individual.');
      }
      if (String(latest.recurringEventId || '') !== String(event.recurringEventId || '')) {
        const conflict = new Error('A ocorrência recorrente mudou desde que foi aberta. Atualize a agenda antes de editar.');
        conflict.status = 412;
        conflict.code = 'EDIT_CONFLICT';
        throw conflict;
      }
      const body = buildPatch(fields, timeZone);
      // PATCH leaves guests, reminders, recurrence, conferencing, visibility and every other
      // Google-only property untouched. If-Match closes the GET/PATCH race (412 => no save).
      return checkedFetch(fetchImpl, `${API_ROOT}${path}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json', 'If-Match': event.etag },
        body: JSON.stringify(body)
      });
    }
    return { updateOccurrence, timeZone, scope: WRITE_SCOPE };
  }
  return { API_ROOT, WRITE_SCOPE, DEFAULT_TIME_ZONE, plusDays, validDate, localWallToIso, buildPatch, createEditor };
});

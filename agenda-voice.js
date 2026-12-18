/* Deterministic pt-BR parser and validation for the local voice agenda flow. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SergioAgendaVoice = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const MONTHS = {
    janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
    julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12
  };
  const WEEKDAYS = { domingo: 0, 'segunda-feira': 1, segunda: 1, 'terca-feira': 2, terca: 2, 'quarta-feira': 3, quarta: 3, 'quinta-feira': 4, quinta: 4, 'sexta-feira': 5, sexta: 5, 'sabado': 6, 'domingo': 0 };
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const pad = n => String(n).padStart(2, '0');

  function todayISO(now = new Date(), timeZone) {
    const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
    if (timeZone) options.timeZone = timeZone;
    const p = new Intl.DateTimeFormat('en-CA', options).formatToParts(now);
    const v = Object.fromEntries(p.map(x => [x.type, x.value]));
    return `${v.year}-${v.month}-${v.day}`;
  }
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const [y, m, d] = value.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d));
    return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
  }
  function validTime(value) {
    if (!/^\d{2}:\d{2}$/.test(String(value || ''))) return false;
    const [h, m] = value.split(':').map(Number);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59;
  }
  function addDaysISO(iso, days) {
    const [y, m, d] = iso.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d + days));
    return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
  }
  function dateToken(token, today) {
    const s = normalize(token).replace(/\s+/g, ' ').trim();
    if (/^hoje$/.test(s)) return today;
    if (/^amanha$/.test(s)) return addDaysISO(today, 1);
    if (/^(depois de amanha|depois amanha)$/.test(s)) return addDaysISO(today, 2);
    const weekdays = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length);
    const wd = weekdays.find(name => new RegExp(`^(?:proxima?\\s+)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`).test(s));
    if (wd) {
      const [y, m, d] = today.split('-').map(Number), current = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      let delta = (WEEKDAYS[wd] - current + 7) % 7;
      if (/^proxima? /.test(s) && delta === 0) delta = 7;
      return addDaysISO(today, delta);
    }
    let m = s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/);
    if (m) {
      const year = Number(m[3] || today.slice(0, 4)), iso = `${year}-${pad(m[2])}-${pad(m[1])}`;
      if (!validDate(iso)) return { error: 'A data indicada não existe. Confira o dia, mês e ano.' };
      if (!m[3] && iso < today) return { error: 'Essa data já passou neste ano. Informe também o ano, por favor.' };
      return iso;
    }
    m = s.match(/^(?:dia\s+)?(\d{1,2})\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?$/);
    if (m && MONTHS[m[2]]) {
      const year = Number(m[3] || today.slice(0, 4)), iso = `${year}-${pad(MONTHS[m[2]])}-${pad(m[1])}`;
      if (!validDate(iso)) return { error: 'A data indicada não existe. Confira o dia, mês e ano.' };
      if (!m[3] && iso < today) return { error: 'Essa data já passou neste ano. Informe também o ano, por favor.' };
      return iso;
    }
    return null;
  }
  function parseDateMentions(text, today) {
    const patterns = [
      /(?<![A-Za-z0-9À-ÖØ-öø-ÿ])(?:depois\s+de\s+amanh[ãa]|depois\s+amanh[ãa]|amanh[ãa]|hoje)(?![A-Za-z0-9À-ÖØ-öø-ÿ])/giu,
      /(?<![A-Za-z0-9À-ÖØ-öø-ÿ])(?:pr[oó]xima?\s+)?(?:segunda(?:-feira)?|ter[cç]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[aá]bado|domingo)(?![A-Za-z0-9À-ÖØ-öø-ÿ])/giu,
      /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{4})?\b/gu,
      /\b(?:dia\s+)?\d{1,2}\s+de\s+(?:janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+\d{4})?\b/giu
    ];
    const found = [];
    for (const re of patterns) for (const match of text.matchAll(re)) {
      const value = dateToken(match[0], today);
      if (value && !found.some(x => x.start === match.index)) found.push({ raw: match[0], start: match.index, end: match.index + match[0].length, value });
    }
    return found.sort((a, b) => a.start - b.start);
  }
  function parseTimeMentions(text) {
    const re = /\b(?:[01]?\d|2[0-3])(?:\s*:\s*[0-5]\d|\s*h\s*[0-5]?\d?|\s+horas?)?\b/giu;
    const found = [];
    const add = (match, index) => {
      const raw = match.toLowerCase().replace(/\s/g, '').replace(/horas?$/, '').replace('h', ':');
      const parts = raw.split(':');
      const value = `${pad(parts[0])}:${pad(parts[1] || '00')}`;
      if (!found.some(x => x.start === index)) found.push({ raw: match, start: index, end: index + match.length, value });
    };
    for (const match of text.matchAll(re)) {
      if (/[h:]|horas?/i.test(match[0])) add(match[0], match.index);
    }
    // Bare hour numbers are unambiguous when joined as a spoken time range: “14 às 15”.
    const range = /\b((?:[01]?\d|2[0-3]))\s*(?:às|as|a|até|ate)\s*((?:[01]?\d|2[0-3]))\b/giu;
    for (const match of text.matchAll(range)) {
      const firstIndex = match.index, secondIndex = match.index + match[0].lastIndexOf(match[2]);
      add(match[1], firstIndex);
      add(match[2], secondIndex);
    }
    return found.sort((a, b) => a.start - b.start);
  }
  function extractTitle(text, dates, times) {
    let title = String(text || '');
    [...dates, ...times].sort((a, b) => b.start - a.start).forEach(x => { title = title.slice(0, x.start) + ' ' + title.slice(x.end); });
    // Only discard command/filler words at the beginning; preserve the user's title verbatim.
    title = title
      .replace(/(^|\s)(?:às|as|das|até|ate|entre)(?=\s|$)/giu, '$1')
      .replace(/^\s*(?:crie|criar|marque|marcar|agende|agendar|adicione|adicionar|coloque|colocar|registre|registrar)\b\s*/iu, '')
      .replace(/^\s*(?:(?:um|uma|o|a|meu|minha)\s+)?(?:compromisso|evento)\b\s*/iu, '')
      .replace(/^\s*(?:um|uma|o|a)\s+/iu, '')
      .replace(/^[,:;.!?]+|[,:;.!?]+$/g, '').replace(/\s+/g, ' ').trim();
    return title;
  }
  function validateFields(input) {
    const f = {
      title: String(input && input.title || '').trim(),
      startDate: String(input && input.startDate || ''), endDate: String(input && input.endDate || ''),
      allDay: !!(input && input.allDay), startTime: String(input && input.startTime || ''), endTime: String(input && input.endTime || ''),
      location: String(input && input.location || '').trim(), description: String(input && input.description || '').trim(),
      category: String(input && input.category || 'Pessoal')
    };
    const missing = [];
    if (!f.title) missing.push({ field: 'title', question: 'Qual é o título do compromisso?' });
    if (f.title.length > 120) return { ok: false, fields: f, error: 'O título pode ter no máximo 120 caracteres.' };
    if (!validDate(f.startDate)) missing.push({ field: 'startDate', question: 'Em que data será?' });
    if (!validDate(f.endDate)) missing.push({ field: 'endDate', question: 'Em que data termina?' });
    if (validDate(f.startDate) && validDate(f.endDate) && f.endDate < f.startDate) return { ok: false, fields: f, error: 'A data final não pode ser anterior à inicial.' };
    if (!f.allDay) {
      if (!validTime(f.startTime)) missing.push({ field: 'startTime', question: 'A que horas começa?' });
      if (!validTime(f.endTime)) missing.push({ field: 'endTime', question: 'A que horas termina?' });
      if (validDate(f.startDate) && f.startDate === f.endDate && validTime(f.startTime) && validTime(f.endTime) && f.endTime <= f.startTime) return { ok: false, fields: f, error: 'O horário final deve ser posterior ao inicial. Se atravessa a meia-noite, informe outra data final.' };
    }
    return { ok: missing.length === 0, fields: f, missing };
  }
  function parse(text, now = new Date()) {
    const raw = String(text || '').trim(), today = todayISO(now), normalized = normalize(raw);
    const dates = parseDateMentions(raw, today), times = parseTimeMentions(raw).filter(t => !dates.some(d => t.start < d.end && t.end > d.start));
    const dateError = dates.find(x => x.value && typeof x.value === 'object');
    if (dateError) return { fields: { title: extractTitle(raw, dates, times), startDate: '', endDate: '', allDay: false, startTime: '', endTime: '', location: '', description: '', category: 'Pessoal' }, error: dateError.value.error, missing: [] };
    if (dates.length > 1) return { fields: { title: extractTitle(raw, dates, times), startDate: dates[0].value, endDate: dates[1].value, allDay: false, startTime: times[0]?.value || '', endTime: times[1]?.value || '', location: '', description: '', category: 'Pessoal' }, error: 'Encontrei mais de uma data. Para esta versão, informe uma única data; posso pedir a data final separadamente depois.', missing: [] };
    const date = dates[0] && typeof dates[0].value === 'string' ? dates[0].value : '';
    const allDay = /\b(?:dia\s+todo|dia\s+inteiro|o\s+dia\s+todo)\b/.test(normalized);
    const fields = {
      title: extractTitle(raw, dates, times), startDate: date, endDate: date,
      allDay, startTime: allDay ? '' : (times[0]?.value || ''), endTime: allDay ? '' : (times[1]?.value || ''),
      location: '', description: '', category: 'Pessoal'
    };
    const checked = validateFields(fields);
    return { ...checked, fields, raw };
  }
  return { TIME_ZONE, todayISO, validDate, validTime, parse, validateFields };
});

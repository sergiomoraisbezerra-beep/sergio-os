/* Sergio OS · assistente de voz flutuante (estilo Siri)
   Ouve uma frase, entende o pedido (compromisso, demanda, gasto, perguntas do dia, abrir abas),
   responde curto em voz e mostra um cartão pequeno para confirmar. Nada é salvo sem confirmação.
   Voz: escolhe a melhor voz feminina pt-BR disponível (neural no Edge; Luciana no iPhone). */
(function () {
  'use strict';
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const $id = id => document.getElementById(id);
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const brlV = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const st = { open: false, rec: null, listening: false, pending: null, after: null, speaking: false };

  /* ---------- voz ---------- */
  let voice = null;
  function chooseVoice() {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    const pt = vs.filter(v => /^pt[-_]BR/i.test(v.lang));
    const rank = v => {
      const n = v.name;
      if (/Francisca.*Natural|Thalita.*Natural/i.test(n)) return 100; // neurais do Edge
      if (/Natural/i.test(n) && !/Antonio|Donato|Fabio|Humberto|Julio|Nicolau|Valerio/i.test(n)) return 90;
      if (/Luciana/i.test(n)) return 80; // iPhone / Mac
      if (/Google portugu/i.test(n)) return 70; // Chrome
      if (/Francisca|Maria/i.test(n)) return 60;
      if (/Felipe|Daniel|Antonio|Ricardo/i.test(n)) return 10;
      return 30;
    };
    voice = pt.sort((a, b) => rank(b) - rank(a))[0] || null;
  }
  if (window.speechSynthesis) { chooseVoice(); speechSynthesis.addEventListener('voiceschanged', chooseVoice); }
  function speak(text, after) {
    say(text);
    if (!window.speechSynthesis) { if (after) setTimeout(after, 300); return; }
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'pt-BR'; if (voice) u.voice = voice;
      u.rate = voice && /Natural/i.test(voice.name) ? 1.08 : 1.12; u.pitch = 1.04;
      let done = false; const fin = () => { if (done) return; done = true; st.speaking = false; setOrb(''); if (after && st.open) after(); };
      u.onend = fin; u.onerror = fin; st.speaking = true; setOrb('speaking');
      speechSynthesis.speak(u);
      setTimeout(fin, Math.min(12000, 1200 + text.length * 70));
    } catch (e) { if (after) after(); }
  }
  function unlockAudio() { // iPhone só libera a fala dentro de um toque
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}
  }

  /* ---------- tela ---------- */
  function ensureUI() {
    if ($id('sv-ov')) return;
    const css = document.createElement('style');
    css.textContent = `
#sv-ov{position:fixed;inset:0;z-index:90;pointer-events:none;opacity:0;transition:opacity .25s}
#sv-ov.on{opacity:1;pointer-events:auto}
#sv-ov .sv-dim{position:absolute;inset:0;background:rgba(0,0,0,.28)}
#sv-ov .sv-glow{position:absolute;inset:0;border-radius:inherit;pointer-events:none;padding:5px;
  background:conic-gradient(from var(--sv-a,0deg),#ff6ad5,#ffb86b,#5ef3c7,#6aa8ff,#b18cff,#ff6ad5);
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;
  filter:blur(6px) saturate(1.2);opacity:.95;animation:sv-spin 3.2s linear infinite}
#sv-ov.listening .sv-glow{animation-duration:1.6s;padding:7px}
#sv-ov.speaking .sv-glow{animation-duration:2.2s;filter:blur(9px) saturate(1.4)}
@property --sv-a{syntax:'<angle>';inherits:false;initial-value:0deg}
@keyframes sv-spin{to{--sv-a:360deg}}
#sv-ov .sv-box{position:absolute;left:50%;bottom:calc(max(14px,env(safe-area-inset-bottom)) + 18px);transform:translateX(-50%) translateY(16px);
  width:min(420px,calc(100vw - 28px));border-radius:26px;padding:16px 16px 14px;background:color-mix(in srgb,var(--solid,#1c1c1e) 82%,transparent);
  -webkit-backdrop-filter:blur(24px) saturate(160%);backdrop-filter:blur(24px) saturate(160%);box-shadow:0 18px 50px rgba(0,0,0,.35),inset 0 0 0 1px rgba(255,255,255,.08);
  transition:transform .3s cubic-bezier(.2,.9,.3,1.2);color:var(--label,#fff)}
#sv-ov.on .sv-box{transform:translateX(-50%) translateY(0)}
.sv-top{display:flex;align-items:center;gap:12px}
.sv-orb{flex:none;width:38px;height:38px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0 6%,#b18cff 30%,#6aa8ff 60%,#ff6ad5 100%);box-shadow:0 0 18px #8d8dff88;animation:sv-breathe 2.4s ease-in-out infinite}
#sv-ov.listening .sv-orb{animation-duration:.9s}
#sv-ov.speaking .sv-orb{animation-duration:.6s}
@keyframes sv-breathe{50%{transform:scale(1.12);filter:hue-rotate(40deg)}}
.sv-said{flex:1;font-size:15px;line-height:1.35;color:var(--label2,#aaa);min-height:20px}
.sv-x{flex:none;align-self:flex-start;width:28px;height:28px;margin:-4px -6px 0 0;border-radius:50%;border:0;background:transparent;color:var(--label2,#999);display:grid;place-items:center;cursor:pointer;opacity:.75;transition:opacity .15s,background .15s}
.sv-x:hover,.sv-x:focus-visible{opacity:1;background:rgba(127,127,127,.14)}
.sv-send{flex:none;width:38px;height:38px;border-radius:50%;border:0;background:var(--accent,#8d8dff);color:#fff;font-size:16px;cursor:pointer}
html.sv-open #voice-fab{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
.sv-reply{margin:12px 2px 0;font-size:18px;line-height:1.35;font-weight:600;letter-spacing:-.01em}
.sv-card{margin-top:12px;border-radius:18px;padding:12px 14px;background:rgba(127,127,127,.14)}
.sv-card .k{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--label2,#aaa)}
.sv-card .t{font-size:16px;font-weight:650;margin-top:2px}
.sv-card .s{font-size:14px;color:var(--label2,#aaa);margin-top:2px}
.sv-edit{display:grid;gap:8px;margin-top:10px}
.sv-edit input,.sv-edit select{width:100%;box-sizing:border-box;border:0;border-radius:12px;padding:10px 12px;font:inherit;font-size:15px;background:rgba(127,127,127,.18);color:inherit}
.sv-edit .row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sv-btns{display:flex;gap:8px;margin-top:12px}
.sv-btns button{flex:1;text-align:center;border:0;border-radius:14px;padding:11px;font:inherit;font-weight:650;cursor:pointer;background:rgba(127,127,127,.2);color:inherit}
.sv-btns .ok{background:var(--accent,#8d8dff);color:#fff}
.sv-hint{margin-top:10px;font-size:13px;color:var(--label2,#aaa)}
.sv-type{display:flex;gap:8px;margin-top:10px}.sv-type input{flex:1;border:0;border-radius:14px;padding:10px 12px;font:inherit;background:rgba(127,127,127,.18);color:inherit}
@media(prefers-reduced-motion:reduce){#sv-ov .sv-glow,.sv-orb{animation:none}}`;
    document.head.appendChild(css);
    const ov = document.createElement('div'); ov.id = 'sv-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Assistente');
    ov.innerHTML = `<div class="sv-dim" data-sv="close"></div><div class="sv-glow"></div>
      <div class="sv-box"><div class="sv-top"><div class="sv-orb" data-sv="mic" role="button" aria-label="Falar de novo"></div><div class="sv-said" id="sv-said"></div><button type="button" class="sv-x" data-sv="close" aria-label="Fechar"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg></button></div>
      <div class="sv-reply" id="sv-reply"></div><div id="sv-extra"></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', onClick);
    ov.addEventListener('submit', e => { e.preventDefault(); const i = e.target.querySelector('input'); if (i && i.value.trim()) handle(i.value.trim()); });
  }
  const setOrb = m => { const ov = $id('sv-ov'); if (!ov) return; ov.classList.toggle('listening', m === 'listening'); ov.classList.toggle('speaking', m === 'speaking'); };
  const said = t => { const e = $id('sv-said'); if (e) e.textContent = t; };
  const say = t => { const e = $id('sv-reply'); if (e) e.textContent = t; };
  const extra = h => { const e = $id('sv-extra'); if (e) e.innerHTML = h; };
  const esc2 = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const typeBox = () => `<form class="sv-type"><input type="text" placeholder="Ou escreva aqui" aria-label="Escrever pedido"><button type="submit" class="sv-send" aria-label="Enviar">↑</button></form>`;

  function open() {
    ensureUI(); if (IOS) unlockAudio(); clearTimeout(st.tClose);
    st.open = true; st.pending = null;
    $id('sv-ov').classList.add('on'); document.documentElement.classList.add('sv-open');
    said(''); extra(''); say(pick(['Pode falar.', 'Tô ouvindo.', 'Oi! O que você precisa?']));
    if (IOS) setTimeout(listen, 250); else listen();
  }
  function close() {
    st.open = false; stopListen(); try { speechSynthesis.cancel(); } catch (e) {}
    const ov = $id('sv-ov'); if (ov) ov.classList.remove('on', 'listening', 'speaking'); document.documentElement.classList.remove('sv-open');
  }

  /* ---------- ouvir ---------- */
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function cantHear(msg) {
    stopListen(); setOrb('');
    say(msg || 'Não consegui ouvir por aqui. Escreva abaixo' + (IOS ? ' ou toque no microfone do teclado para ditar.' : '.'));
    extra(typeBox()); setTimeout(() => { const i = document.querySelector('#sv-ov .sv-type input'); if (i && !IOS) i.focus(); }, 50);
  }
  function listen(retry) {
    if (!Rec) return cantHear('Este navegador não ouve voz. Escreva abaixo' + (IOS ? ' ou use o microfone do teclado.' : ' (no PC, use o Chrome ou o Edge).'));
    stopListen();
    const r = new Rec(); r.lang = 'pt-BR'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    let latest = '', done = false, heard = false, started = false;
    r.onstart = () => { started = true; };
    const finish = () => { if (done) return; done = true; clearTimeout(st.tSil); clearTimeout(st.tMax); try { r.stop(); } catch (e) {} st.listening = false; setOrb(''); if (latest.trim() && st.open) handle(latest.trim()); };
    r.onaudiostart = () => { heard = true; };
    r.onresult = e => {
      let txt = ''; for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript;
      latest = txt; said(txt);
      clearTimeout(st.tSil); st.tSil = setTimeout(finish, 1300); // 1,3 s de silêncio já vale como fim da frase
      if (e.results[e.results.length - 1].isFinal) finish();
    };
    r.onerror = e => {
      if (done) return; done = true; clearTimeout(st.tSil); clearTimeout(st.tMax); st.listening = false;
      const m = { 'not-allowed': 'Preciso da permissão do microfone.', 'service-not-allowed': 'O navegador bloqueou o reconhecimento de voz.', 'no-speech': 'Não ouvi nada.', 'network': 'Sem conexão com o serviço de voz.', 'audio-capture': 'Não achei o microfone.' }[e.error];
      if (e.error === 'aborted') { setOrb(''); return; }
      cantHear((m ? m + ' ' : '') + 'Toque na bolinha para tentar de novo ou escreva abaixo.');
    };
    r.onend = () => {
      if (done) return;
      if (latest.trim()) return finish();
      done = true; clearTimeout(st.tSil); clearTimeout(st.tMax); st.listening = false; setOrb('');
      if (!started && !retry && st.open) return setTimeout(() => listen(true), 350); // alguns Chrome encerram a 1ª tentativa sem ouvir
      cantHear(started ? 'Não ouvi nada. Toque na bolinha para falar de novo ou escreva abaixo.' : 'O microfone não abriu neste navegador. Toque na bolinha para tentar de novo ou escreva abaixo.');
    };
    st.rec = r; st.listening = true; setOrb('listening'); said('');
    clearTimeout(st.tMax); st.tMax = setTimeout(() => { if (done) return; if (latest.trim()) finish(); else { done = true; cantHear(heard ? 'Não entendi o áudio. Toque na bolinha para tentar de novo ou escreva abaixo.' : undefined); } }, 9000); // nunca fica girando para sempre
    try { r.start(); } catch (e) { done = true; cantHear(); }
  }
  function stopListen() { clearTimeout(st.tSil); clearTimeout(st.tMax); try { st.rec && st.rec.abort(); } catch (e) {} st.rec = null; st.listening = false; }

  /* ---------- entender ---------- */
  const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cem: 100 };
  function money(t) {
    const m = t.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:reais|real|conto|pila|r\$)?/i);
    if (m) return Number(m[1].replace(/\.(?=\d{3})/g, '').replace(',', '.'));
    const w = norm(t).match(/\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta|quarenta|cinquenta|cem)\s+(reais|real|conto)/);
    return w ? NUM[w[1]] : NaN;
  }
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  function parseExpense(raw, income) {
    const v = money(raw); if (!(v > 0)) return null;
    let d = raw.replace(/(?:r\$\s*)?\d[\d.,]*\s*(?:reais|real|conto|pila)?/i, ' ')
      .replace(/^\s*(?:eu\s+)?(?:gastei|paguei|comprei|torrei|recebi|ganhei|caiu|entrou|lanca(?:r)?|lança(?:r)?|um gasto de|gasto de|uma entrada de|entrada de)\b/i, ' ')
      .replace(/\b(?:de|com|no|na|em|pro|pra|para o|para a|do|da)\b\s*/i, ' ').replace(/\s+/g, ' ').trim();
    d = cap(d.replace(/^(?:de|com|no|na|em|pro|pra)\s+/i, '')) || (income ? 'Entrada' : 'Gasto');
    let cat = 'Outros';
    try { cat = income ? 'Pix recebido' : (typeof bankCat === 'function' ? bankCat({ desc: d }) : guessCat(d)); } catch (e) {}
    const cats = (S.finance.categories || []).map(c => c.name); if (!cats.includes(cat)) cat = income ? (cats.find(c => /renda|recebido/i.test(c)) || cats[0]) : (cats.includes('Outros') ? 'Outros' : cats[0]);
    return { kind: 'tx', type: income ? 'income' : 'expense', amount: Math.round(v * 100) / 100, desc: d, category: cat, dateISO: todayISO() };
  }
  function parseWork(raw) {
    let t = raw.replace(/^\s*(?:adiciona(?:r)?|cria(?:r)?|coloca(?:r)?|anota(?:r)?|nova|uma)?\s*(?:uma\s+)?(?:demanda|tarefa)(?:\s+(?:de|no|do)\s+trabalho)?\s*(?:de|para|pra|:)?\s*/i, '');
    const p = window.SergioAgendaVoice ? window.SergioAgendaVoice.parse(t) : null;
    const date = p && p.fields && p.fields.startDate ? p.fields.startDate : todayISO();
    const title = cap((p && p.fields && p.fields.title) || t).replace(/\s+(?:no|do)\s+trabalho$/i, '').trim();
    return title ? { kind: 'work', title, date } : null;
  }
  function parseEvent(raw) {
    const t = raw.replace(/^\s*(?:marca(?:r)?|agenda(?:r)?|coloca(?:r)?(?:\s+na\s+agenda)?|cria(?:r)?)\s+(?:um\s+|uma\s+)?(?:compromisso\s+(?:de\s+)?)?/i, '');
    const p = window.SergioAgendaVoice ? window.SergioAgendaVoice.parse(t) : null; if (!p) return null;
    const f = { ...p.fields }; f.title = cap(f.title || 'Compromisso');
    if (!f.startDate) f.startDate = f.endDate = todayISO();
    if (!f.allDay && f.startTime && !f.endTime) { const [h, m] = f.startTime.split(':').map(Number); f.endTime = `${String(Math.min(23, h + 1)).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
    if (/trabalho|reuniao|oficio|regulatori|polo/i.test(norm(raw))) f.category = 'Trabalho';
    return { kind: 'event', ...f };
  }
  function whenText(f) {
    const dl = typeof dayLabel === 'function' ? dayLabel(f.startDate || f.date || '') : (f.startDate || '');
    if (f.kind === 'event') return f.allDay ? `${dl}, o dia todo` : f.startTime ? `${dl}, ${f.startTime.replace(':00', 'h').replace(':', 'h')}${f.endTime ? ' às ' + f.endTime.replace(':00', 'h').replace(':', 'h') : ''}` : dl;
    return dl;
  }

  /* ---------- perguntas ---------- */
  function answerDay(raw) {
    const n = norm(raw), date = /amanha/.test(n) ? addDaysISO(1) : todayISO(), lab = date === todayISO() ? 'hoje' : 'amanhã';
    const ev = (typeof agendaEventsFor === 'function' ? agendaEventsFor(date) : []).sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    const wk = (S.workTasks || []).filter(w => !w.done && w.date === date);
    const late = date === todayISO() ? (S.workTasks || []).filter(w => !w.done && w.date && w.date < date).length : 0;
    if (!ev.length && !wk.length) return `Nada marcado para ${lab}.${late ? ` Mas tem ${late} ${late === 1 ? 'demanda atrasada' : 'demandas atrasadas'}.` : ''}`;
    const parts = [];
    if (ev.length) parts.push(ev.slice(0, 4).map(e => `${e.title}${e.allDay || !e.startTime ? '' : ' às ' + e.startTime.replace(':00', 'h').replace(':', 'h')}`).join(', '));
    if (wk.length) parts.push(`${wk.length} ${wk.length === 1 ? 'demanda' : 'demandas'} do trabalho`);
    return `Para ${lab}: ${parts.join('; e ')}.${late ? ` E ${late} ${late === 1 ? 'atrasada' : 'atrasadas'}.` : ''}`;
  }
  function answerMoney(raw) {
    const n = norm(raw);
    if (/gastei|gasto/.test(n)) {
      const mon = todayISO().slice(0, 7), day = /hoje/.test(n);
      const out = (S.transactions || []).filter(t => t.type === 'expense' && !/Transfer|Fatura/i.test(t.category) && (day ? t.dateISO === todayISO() : (t.dateISO || '').startsWith(mon))).reduce((a, t) => a + t.amount, 0);
      return `Você gastou ${brlV(out)} ${day ? 'hoje' : 'este mês'}.`;
    }
    const bal = typeof ledgerSummary === 'function' ? ledgerSummary(S).balance : 0;
    return `Seu caixa está em ${brlV(bal)}.`;
  }
  const TABMAP = [[/agenda|calendario/, 'agenda'], [/trabalho|demanda/, 'trabalho'], [/pessoal|financ|dinheiro|caixa/, 'pessoal'], [/estud|faculdade|concurso/, 'faculdade'], [/hoje|inicio/, 'hoje']];

  function handle(raw) {
    stopListen(); said(`“${raw}”`); extra('');
    const n = norm(raw);
    if (st.pending) {
      if (/^(sim|isso|pode|confirm|salva|ok|beleza|certo|manda|fechou)/.test(n)) return confirmPending();
      if (/^(nao|cancela|deixa|esquece|para)/.test(n)) { st.pending = null; return speak(pick(['Tudo bem, descartei.', 'Ok, não salvei nada.'])); }
      if (st.pending.kind === 'event' && !st.pending.startTime && !st.pending.allDay) {
        const p = window.SergioAgendaVoice.parse(raw).fields;
        if (/dia (todo|inteiro)/.test(n)) st.pending.allDay = true;
        else if (p.startTime) { st.pending.startTime = p.startTime; st.pending.endTime = p.endTime || ''; const e = parseEvent(`x ${raw}`); st.pending.endTime = st.pending.endTime || e.endTime; }
        return showPending();
      }
    }
    if (/^(fechar|sair|tchau|obrigad|valeu)/.test(n)) { speak(pick(['De nada!', 'Até mais!', 'Valeu!'])); clearTimeout(st.tClose); st.tClose = setTimeout(close, 1200); return; }
    if (/^(abre|abrir|vai para|ir para|mostra)/.test(n)) { const hit = TABMAP.find(([re]) => re.test(n)); if (hit && typeof go === 'function') { go(hit[1]); speak('Pronto.'); clearTimeout(st.tClose); st.tClose = setTimeout(close, 900); return; } }
    if (/(o que|oque|que) (eu )?(tenho|tem)|minha agenda|meu dia|compromissos de (hoje|amanha)/.test(n)) return speak(answerDay(raw), () => {});
    if (/(quanto|qual).*(caixa|saldo|dinheiro|gastei|gasto)/.test(n)) return speak(answerMoney(raw));
    if (/\b(gastei|paguei|comprei|torrei|gasto de|lanca(r)? (um )?gasto)\b/.test(n)) { const x = parseExpense(raw, false); if (x) return propose(x); }
    if (/\b(recebi|ganhei|caiu|entrou|entrada de)\b/.test(n) && !isNaN(money(raw))) { const x = parseExpense(raw, true); if (x) return propose(x); }
    if (/\b(demanda|tarefa)\b/.test(n)) { const x = parseWork(raw); if (x) return propose(x); }
    if (/\b(marca|marcar|agenda|agendar|compromisso|reuniao|consulta|lembrete)\b/.test(n)) { const x = parseEvent(raw); if (x) return propose(x); }
    speak(pick(['Não entendi bem. Você pode marcar um compromisso, criar uma demanda, lançar um gasto ou perguntar o que tem hoje.', 'Hum, não peguei. Tenta assim: “gastei 30 reais no Uber” ou “o que eu tenho hoje?”']));
    extra(typeBox());
  }

  /* ---------- confirmar ---------- */
  function propose(x) { st.pending = x; showPending(); }
  function showPending() {
    const x = st.pending; let k, title, sub, line;
    if (x.kind === 'tx') { k = x.type === 'income' ? 'Entrada' : 'Gasto'; title = `${x.desc} · ${brlV(x.amount)}`; sub = `${x.category} · hoje`; line = x.type === 'income' ? `Lanço uma entrada de ${brlV(x.amount)}, ${x.desc}. Confirma?` : `Lanço ${brlV(x.amount)} em ${x.desc}. Confirma?`; }
    else if (x.kind === 'work') { k = 'Demanda do trabalho'; title = x.title; sub = whenText(x); line = `Crio a demanda “${x.title}” para ${whenText(x).toLowerCase()}. Pode ser?`; }
    else {
      k = 'Compromisso'; title = x.title; sub = whenText(x);
      if (!x.allDay && !x.startTime) { extra(card(k, title, sub, false)); return speak(`${x.title}, ${whenText(x).toLowerCase()}. Que horas? Ou diga “dia todo”.`, listen); }
      line = `${x.title}, ${whenText(x).toLowerCase()}. Confirmo?`;
    }
    extra(card(k, title, sub, true));
    speak(line, listen);
  }
  function card(k, title, sub, canSave) {
    return `<div class="sv-card"><div class="k">${esc2(k)}</div><div class="t">${esc2(title)}</div><div class="s">${esc2(sub)}</div><div id="sv-editbox"></div></div>
      <div class="sv-btns"><button type="button" data-sv="edit">Editar</button>${canSave ? '<button type="button" class="ok" data-sv="ok">Confirmar</button>' : ''}</div>
      <div class="sv-hint">${canSave ? 'Ou diga “sim” ou “cancela”.' : 'Diga o horário ou “dia todo”.'}</div>`;
  }
  function editForm() {
    const x = st.pending, box = $id('sv-editbox'); if (!x || !box) return;
    stopListen(); try { speechSynthesis.cancel(); } catch (e) {}
    if (x.kind === 'tx') {
      const cats = (S.finance.categories || []).map(c => `<option${c.name === x.category ? ' selected' : ''}>${esc2(c.name)}</option>`).join('');
      box.innerHTML = `<div class="sv-edit"><input name="desc" value="${esc2(x.desc)}" aria-label="Descrição"><div class="row2"><input name="amount" type="number" step="0.01" inputmode="decimal" value="${x.amount}" aria-label="Valor"><select name="category" aria-label="Categoria">${cats}</select></div></div>`;
    } else if (x.kind === 'work') {
      box.innerHTML = `<div class="sv-edit"><input name="title" value="${esc2(x.title)}" aria-label="Demanda"><input name="date" type="date" value="${x.date}" aria-label="Data"></div>`;
    } else {
      box.innerHTML = `<div class="sv-edit"><input name="title" value="${esc2(x.title)}" aria-label="Título"><input name="startDate" type="date" value="${x.startDate}" aria-label="Data"><div class="row2"><input name="startTime" type="time" value="${x.startTime || ''}" aria-label="Início"><input name="endTime" type="time" value="${x.endTime || ''}" aria-label="Fim"></div></div>`;
    }
    const ok = document.querySelector('#sv-ov [data-sv=ok]'); if (!ok) document.querySelector('#sv-ov .sv-btns').insertAdjacentHTML('beforeend', '<button type="button" class="ok" data-sv="ok">Confirmar</button>');
    const h = document.querySelector('#sv-ov .sv-hint'); if (h) h.textContent = 'Ajuste e toque em Confirmar.';
    say('Pode ajustar.');
  }
  function readEdit() {
    const box = $id('sv-editbox'), x = st.pending; if (!box || !box.querySelector('input')) return;
    box.querySelectorAll('input,select').forEach(i => { const v = i.value; if (i.name === 'amount') x.amount = Number(v) || x.amount; else if (i.name === 'date') x.date = v; else if (i.name === 'startDate') { x.startDate = x.endDate = v; } else x[i.name] = v; });
    if (x.kind === 'event' && x.startTime) x.allDay = false;
  }
  function confirmPending() {
    readEdit(); const x = st.pending; if (!x) return;
    try {
      if (x.kind === 'tx') {
        S.transactions.unshift({ id: uid(), desc: x.desc, amount: x.amount, type: x.type, category: x.category, account: 'checking', dateISO: x.dateISO, date: shortDate(x.dateISO), paid: true, recurring: false, via: 'voz' });
        save(); render(); speak(pick([`Lançado: ${brlV(x.amount)}.`, 'Feito, já está nas Finanças.', 'Pronto, lancei.']));
      } else if (x.kind === 'work') {
        S.workTasks.push({ id: uid(), text: x.title, priority: 'media', date: x.date || '', time: '', done: false, gcalSynced: true });
        save(); render(); speak(pick(['Demanda criada.', 'Pronto, tá no Trabalho.', 'Anotado.']));
      } else {
        if (!x.allDay && (!x.startTime || !x.endTime)) { x.allDay = !x.startTime; }
        S.agendaEvents.push({ id: `ag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: x.title, startDate: x.startDate, endDate: x.endDate || x.startDate, allDay: !!x.allDay, startTime: x.allDay ? '' : x.startTime, endTime: x.allDay ? '' : x.endTime, location: x.location || '', description: '', category: AGENDA_CATEGORIES.includes(x.category) ? x.category : 'Pessoal', color: AGENDA_COLORS[0], updatedAt: typeof nowStamp === 'function' ? nowStamp() : Date.now() });
        save(); render(); speak(pick(['Marcado!', 'Pronto, tá na agenda.', 'Feito, compromisso salvo.']));
      }
      st.pending = null; extra(''); clearTimeout(st.tClose); st.tClose = setTimeout(() => { if (st.open && !st.speaking && !st.pending) close(); }, 2600);
    } catch (e) { speak('Não consegui salvar agora. Tenta de novo.'); }
  }

  function onClick(e) {
    const a = e.target.closest('[data-sv]'); if (!a) return;
    const k = a.dataset.sv;
    if (k === 'close') close();
    else if (k === 'mic') { if (IOS) unlockAudio(); say('Pode falar.'); extra(''); if (IOS) setTimeout(listen, 250); else listen(); }
    else if (k === 'ok') confirmPending();
    else if (k === 'edit') editForm();
  }

  /* o botão flutuante (#voice-fab) passa a abrir este assistente, em todas as telas */
  function wire() { if (typeof A !== 'undefined') { A.voiceAgenda = open; A.assistant = open; } }
  wire(); document.addEventListener('DOMContentLoaded', wire);
  window.SergioAssistente = { open, close, handle, _parseExpense: parseExpense, _parseWork: parseWork, _parseEvent: parseEvent };
})();

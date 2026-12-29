/* Emojis iguais em todo aparelho (Twemoji, licença CC-BY 4.0: https://github.com/jdecked/twemoji).
   Troca o emoji do sistema por uma imagem SVG do Twemoji. Sem internet para o CDN, fica o emoji do aparelho. */
(function () {
  const LIB = 'https://cdn.jsdelivr.net/npm/@twemoji/api@15.1.0/dist/twemoji.min.js';
  const BASE = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/';
  const SKIP = 'select,option,textarea,input,svg,[contenteditable="true"],.no-twemoji';
  const css = document.createElement('style');
  css.textContent = 'img.emoji{height:1em;width:1em;margin:0 .05em 0 .1em;vertical-align:-.12em;display:inline-block}';
  document.head.appendChild(css);
  let ready = false, queue = new Set(), t = null;
  const parse = el => {
    if (!ready || !el || el.nodeType !== 1 || (el.closest && el.closest(SKIP))) return;
    try {
      window.twemoji.parse(el, { base: BASE, folder: 'svg', ext: '.svg', className: 'emoji', attributes: () => ({ loading: 'lazy', draggable: 'false' }) });
      el.querySelectorAll && el.querySelectorAll('select img.emoji, option img.emoji').forEach(i => i.replaceWith(i.alt));
    } catch (e) {}
  };
  const flush = () => { t = null; const L = [...queue]; queue.clear(); L.forEach(n => { if (document.contains(n)) parse(n); }); };
  const mo = new MutationObserver(ms => {
    ms.forEach(m => {
      if (m.type === 'characterData') { const p = m.target.parentElement; if (p) queue.add(p); }
      m.addedNodes.forEach(n => { if (n.nodeType === 1) queue.add(n); else if (n.nodeType === 3 && n.parentElement) queue.add(n.parentElement); });
    });
    if (queue.size && !t) t = setTimeout(flush, 30);
  });
  const s = document.createElement('script');
  s.src = LIB; s.async = true; s.crossOrigin = 'anonymous';
  s.onload = () => { ready = !!window.twemoji; if (!ready) return; parse(document.body); mo.observe(document.body, { childList: true, subtree: true, characterData: true }); };
  document.head.appendChild(s);
})();

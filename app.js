(() => {
  'use strict';
  const source = document.querySelector('#site-data');
  if (!source) return;
  const cfg = JSON.parse(source.textContent);
  const address = typeof cfg.endereco === 'string' ? cfg.endereco : [
    cfg.endereco.logradouro, cfg.endereco.numero, cfg.endereco.bairro,
    cfg.endereco.cidade + ' - ' + cfg.endereco.uf, 'CEP ' + cfg.endereco.cep
  ].join(', ');
  const all = selector => document.querySelectorAll(selector);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  function now() {
    const p = Object.fromEntries(formatter.formatToParts(new Date()).map(x => [x.type, x.value]));
    return { date: [p.year, p.month, p.day].join('-'), time: p.hour + ':' + p.minute };
  }
  const mins = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const week = cfg.horarios || [];
  const weekday = date => new Date(date + 'T12:00:00Z').getUTCDay();
  function ranges(day) {
    return (week[day] || []).map(([from, to]) => {
      const a = mins(from), b = mins(to);
      return [a, b <= a ? b + 1440 : b];
    });
  }
  function isOpen(day, t) {
    return ranges(day).some(([a,b]) => a <= t && t < b)
      || ranges((day + 6) % 7).some(([,b]) => t + 1440 < b);
  }
  function status(day, t) {
    if (isOpen(day, t)) return 'Aberto agora';
    if (!Array.isArray(week[(day + 6) % 7])) return '';
    for (let offset = 0; offset <= 7; offset++) {
      const index = (day + offset) % 7;
      if (!Array.isArray(week[index])) return '';
      const next = week[index].map(x => x[0]).sort().find(x => offset || mins(x) > t);
      if (next) {
        const days = ['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
        const prefix = offset > 1 ? ' ' + days[index] : offset ? ' amanhã' : '';
        return 'Abre' + prefix + ' às ' + next;
      }
    }
    return 'Fechado agora';
  }
  const form = document.querySelector('form[data-reserva]');
  function update() {
    const n = now(), day = weekday(n.date);
    const periods = week[day];
    const today = Array.isArray(periods) ? (periods.map(x => x.join(' às ')).join(' · ') || 'Fechado') : '';
    const label = status(day, mins(n.time));
    for (const [selector, value] of [['[data-status]', label], ['[data-hoje]', today]]) {
      all(selector).forEach(el => { el.textContent = value; el.hidden = !value; });
    }
    if (form) form.elements.data.min = n.date;
  }
  update();
  if (week.some(Boolean) || form) setInterval(update, 30000);

  if (form) {
    const phone = String(cfg.whatsapp || '').replace(/\D/g,'');
    const enabled = [true,'SIM'].includes(cfg.aceitaReservas) && /^\d{8,15}$/.test(phone);
    if (!enabled) form.hidden = true;
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!enabled) return;
      const values = Object.fromEntries(new FormData(form));
      const n = now(), day = weekday(values.data);
      let problem = '';
      if (!values.nome?.trim()) problem = 'Informe seu nome.';
      else if (values.data < n.date || (values.data === n.date && values.horario <= n.time))
        problem = 'Escolha uma data e um horário futuros.';
      else if (!isOpen(day, mins(values.horario))) problem = 'Escolha um horário dentro do funcionamento da casa.';
      else if (!Number.isSafeInteger(Number(values.pessoas)) || Number(values.pessoas) < 1)
        problem = 'Informe o número de pessoas.';
      const error = form.querySelector('[data-erro]');
      if (error) error.textContent = problem;
      if (problem) { if (!error) alert(problem); return; }
      const date = values.data.split('-').reverse().join('/');
      const note = values.observacao?.trim();
      const message = 'Olá! Gostaria de reservar uma mesa no ' + cfg.nome + '. Nome: ' + values.nome.trim()
        + '. Data: ' + date + '. Horário: ' + values.horario + '. Pessoas: ' + values.pessoas
        + '.' + (note ? ' Observação: ' + note + '.' : '');
      track('envio_reserva'); track('clique_whatsapp');
      location.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
    });
  }
  all('[data-copiar]').forEach(button => button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address);
      button.textContent = 'Endereço copiado';
    } catch { prompt('Copie o endereço', address); }
  }));
  all('[data-mapa]').forEach(button => button.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.title = 'Localização do Bistrô Cabus em Candeias';
    frame.src = 'https://maps.google.com/maps?q=' + encodeURIComponent(address) + '&output=embed';
    frame.style.cssText = 'width:100%;height:320px;border:0;display:block';
    button.after(frame); button.hidden = true;
  }));
  const ga = /^G-[A-Z0-9]+$/.test(cfg.ga4 || '');
  const meta = /^\d+$/.test(cfg.metaPixel || '');
  let authorized = false;
  const key = 'cabus-medicao-' + (cfg.ga4 || '') + '-' + (cfg.metaPixel || '');
  function script(url) {
    const el = document.createElement('script'); el.async = true; el.src = url; document.head.append(el);
  }
  function activate() {
    if (authorized) return;
    authorized = true;
    if (ga) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date()); window.gtag('config', cfg.ga4);
      script('https://www.googletagmanager.com/gtag/js?id=' + cfg.ga4);
    }
    if (meta) {
      const fb = window.fbq = function () {
        if (fb.callMethod) fb.callMethod.apply(fb, arguments); else fb.queue.push(arguments);
      };
      fb.queue = []; fb.loaded = true; fb.version = '2.0'; fb.push = fb; window._fbq = fb;
      fb('init', String(cfg.metaPixel)); fb('track', 'PageView');
      script('https://connect.facebook.net/en_US/fbevents.js');
    }
  }
  function track(name) {
    if (!authorized) return;
    if (ga) window.gtag('event', name);
    if (meta) window.fbq('trackCustom', name);
  }
  document.addEventListener('click', e => {
    const target = e.target.closest('[data-evento]');
    if (target) track(target.dataset.evento);
  });
  if (!ga && !meta) return;
  const banner = document.createElement('section');
  banner.className = 'cookie-consent';
  banner.setAttribute('aria-label','Preferências de cookies');
  banner.innerHTML = '<p>Com sua permissão, usamos cookies de medição para entender as visitas e os cliques no site.</p><button type="button" value="sim">Aceitar</button> <button type="button" value="nao">Recusar</button>';
  const footer = document.querySelector('footer') || document.body;
  footer.before(banner);
  const preferences = document.createElement('button');
  preferences.type = 'button'; preferences.textContent = 'Preferências de cookies'; footer.append(preferences);
  preferences.onclick = () => { banner.hidden = false; banner.querySelector('button').focus(); };
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  if (saved === 'sim') activate();
  banner.hidden = ['sim','nao'].includes(saved);
  banner.addEventListener('click', e => {
    const choice = e.target.value;
    if (!['sim','nao'].includes(choice)) return;
    try { localStorage.setItem(key, choice); } catch {}
    banner.hidden = true;
    if (choice === 'sim') activate();
    else if (authorized) { authorized = false; location.reload(); }
    preferences.focus();
  });
})();

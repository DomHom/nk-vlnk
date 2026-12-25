/* Портал ВЛНК — каркас інтерфейсу: маршрути, форми, вхід, головна, меню, налаштування */
'use strict';

const ROUTES = {};
const FORMS = {};
const ACTS = {};
const ONCHANGE = {};
const UI = { draft: {}, limit: 40, dirty: false };
let HEAD = { title: APP_NAME, back: '' };
let curRoute = '';
let installPrompt = null;

// ───────── маршрутизація ─────────
function route() {
  const raw = location.hash.replace(/^#\/?/, '') || 'home';
  const parts = raw.split('/').map(decodeURIComponent);
  return { name: parts[0], args: parts.slice(1), raw };
}
function go(h) {
  const nm = String(h).replace(/^#\/?/, '').split('/')[0];
  if (DLG_ROUTES.includes(nm) && curRoute && ME) { openDlg('route', h); return; }
  closeDlg(); if (location.hash === h) render(); else location.hash = h;
}
const NAV_GROUP = {
  home: 'home', tasks: 'tasks', taskform: 'tasks', tobj: 'tasks', brigades: 'tasks',
  reports: 'reports', reportform: 'reports', report: 'reports',
  mon: 'mon', news: 'home'
};

// ───────── вкладки розділів: кілька маршрутів показано як один екран з вкладками ─────────
const HUBS = {
  proto: () => [['#/protocols', 'Протоколи'], ['#/protomon', 'Моніторинг по обʼєктах']],
  plan: () => [['#/plan', 'Календар'], ['#/yearplan', 'План року'], ['#/brigades', 'Склад бригад']],
  people: () => [['#/staff', 'Працівники'], ['#/visitors', 'Відповідальні замовника', isLead()], ['#/certs', 'Сертифікати'], ['#/vac', 'Відпустки'], ['#/tabel', isLead() ? 'Табель' : 'Мій табель'], ['#/ppe', 'ЗІЗ'], ['#/idk', 'ІДК'], ['#/fired', 'Звільнені', isLead()], ['#/hiddenstaff', 'Приховані', isLead()]],
  ohs: () => [['#/brief', 'Інструктажі'], ['#/acq', 'Ознайомлення'], ['#/docs', 'Інструкції'], ['#/nd', 'НД'], ['#/ackmatrix', 'Журнал ознайомлення']],
  equip: () => [['#/equip', 'Прилади'], ['#/kit', 'Комплектація авто'], ['#/kitnorm', 'Норми комплектації', isLead()]],
  tech: () => [['#/cars', 'Автомобілі та генератори'], ['#/stock', 'Склад матеріалів'], ['#/fuel', 'Паливо'], ['#/norms', 'Норми матеріалів']],
  settings: () => [['#/settings', 'Загальні'], ['#/access', 'Доступ', isLead()], ['#/archive', 'Архів протоколів', isLead()], ['#/cf', 'Cloudflare', isLead() && isCf() && !(typeof isGs === 'function' && isGs())], ['#/templates', 'Шаблони документів', isLead() && isCf()], ['#/mailcfg', 'Пошта (листи з порталу)', isLead() && isCf()], ['#/oldimport', 'Імпорт зі старого порталу', isLead() && typeof isGs === 'function' && isGs()], ['#/migrate', 'Перенесення в НК ВЛНК', isLead() && isCf() && !(typeof isGs === 'function' && isGs())], ['#/msexport', 'Перенесення на Microsoft 365', isLead() && isCf()], ['#/m365', 'Microsoft 365', (isLead() || isM365()) && !isCf()]]
};
/** Назва розділу в заголовку екрана (для розділів, зібраних з кількох колишніх екранів). */
const HUB_TITLE = { people: 'Люди', ohs: 'Охорона праці й документи', equip: 'Обладнання', tech: 'Техніка й матеріали', plan: 'Планування' };
const HUB_OF = { protocols: 'proto', protomon: 'proto', plan: 'plan', yearplan: 'plan', brigades: 'plan',
  staff: 'people', visitors: 'people', hiddenstaff: 'people', fired: 'people', certs: 'people', vac: 'people', tabel: 'people', ppe: 'people', idk: 'people',
  brief: 'ohs', acq: 'ohs', docs: 'ohs', nd: 'ohs', ackmatrix: 'ohs',
  equip: 'equip', kit: 'equip', kitnorm: 'equip', cars: 'tech', fuel: 'tech', norms: 'tech',
  settings: 'settings', notifs: 'settings', access: 'settings', m365: 'settings', msexport: 'settings', templates: 'settings', mailcfg: 'settings' };
function hubFor(r) {
  const k = HUB_OF[r.name];
  if (!k || (r.name === 'protocols' && r.args[0]) || isVisitor() && k !== 'proto' && k !== 'settings') return null;
  const items = HUBS[k]().filter(i => i[2] !== false);
  if (items.length < 2) return null;
  const cur = r.name === 'notifs' ? '#/settings' : '#/' + r.name;
  return { k, items, cur, title: HUB_TITLE[k] };
}
function subTabs(hub) {
  return `<nav class="subtabs" aria-label="Вкладки розділу">${hub.items.map(([h, t]) => `<a href="${h}"${h === hub.cur ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
}

// ───────── діалоги: невеликі форми і сповіщення відкриваються поверх екрана ─────────
const DLG_ROUTES = ['eqdocmail', 'calibmail', 'resend', 'invite',
  // фаза 3: форми створення й редагування — вікном поверх екрана
  'taskform', 'objform', 'personform', 'certform', 'vacform', 'briefform', 'acqform', 'docform', 'equipform', 'moveform',
  'fireform', 'carform', 'genform', 'normform', 'ppeissue', 'ppeedit', 'ppenorm', 'ppeitem', 'idkform', 'kitmap', 'tabcell', 'carto', 'carnote', 'ypobj'];
const DLG = { el: null, kind: '', hash: '' };
function closeDlg() {
  if (!DLG.el) return;
  DLG.el.remove(); DLG.el = null; DLG.kind = ''; DLG.hash = ''; UI.dirty = false;
}
function paintDlg() {
  if (!DLG.el) return;
  let title = 'Сповіщення', body;
  if (DLG.kind === 'bell') body = bellBody();
  else {
    const parts = DLG.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const save = HEAD;
    try { body = ROUTES[parts[0]](...parts.slice(1)); } catch (e) { console.error(e); body = `<p class="bad">Помилка відображення: ${esc(e.message)}</p>`; }
    title = HEAD.title; HEAD = save;
  }
  DLG.el.querySelector('.dlg-t').textContent = title;
  DLG.el.querySelector('.dlg-b').innerHTML = body;
}
function openDlg(kind, hash) {
  closeDlg();
  const w = document.createElement('div');
  w.className = 'modal dlg';
  w.innerHTML = `<div class="modal-box dlg-box" role="dialog" aria-modal="true"><div class="dlg-h"><b class="dlg-t"></b><button type="button" class="btn icon" data-act="dlgclose" aria-label="Закрити">✕</button></div><div class="dlg-b"></div></div>`;
  w.addEventListener('click', e => { if (e.target === w) closeDlg(); });
  document.body.appendChild(w);
  Object.assign(DLG, { el: w, kind, hash });
  paintDlg();
  const f = w.querySelector('input:not([type=hidden]),select,textarea,button'); if (f) f.focus();
}
/** Після дії у формі: закрити діалог або повернутися на попередній екран, якщо форму відкрито як сторінку. */
function dlgDone() { if (DLG.el) { closeDlg(); render(); } else history.back(); }
ACTS.dlgclose = () => closeDlg();
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#/"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  // кнопка з дією всередині посилання (напр. «Табеля для замовника» в картці завдання) — виконується дія, а не перехід за посиланням
  const act = e.target.closest('[data-act]');
  if (act && a.contains(act) && act !== a) return;
  const name = a.getAttribute('href').slice(2).split('/')[0];
  if (!DLG_ROUTES.includes(name)) return;
  e.preventDefault(); e.stopPropagation();
  openDlg('route', a.getAttribute('href'));
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && DLG.el) closeDlg(); });

function render() {
  if (!ME) return;
  // звільнений працівник, у якого ще відкрита сесія, виходить із порталу
  if (MODE === 'live' && ME.personId && ME.role !== 'керівник' && isFired(get('Персонал', ME.personId)) && !UI.firedOut) {
    UI.firedOut = true;
    (async () => { await IDB.clear('rows'); await IDB.clear('outbox'); await IDB.clear('meta'); LS.set('token', null); LS.set('user', null); LS.set('mode', null); toast('Ваш доступ до порталу закрито (звільнення). Зверніться до керівника лабораторії.'); setTimeout(() => { location.hash = ''; location.reload(); }, 4000); })();
    return;
  }
  const r = route();
  const fn = ROUTES[r.name] || ROUTES.home;
  const changed = r.raw !== curRoute;
  if (changed) { UI.limit = 40; UI.dirty = false; closeDlg(); }
  if (changed && curRoute) UI.prevRoute = '#/' + curRoute.replace(/^#?\/?/, '');
  curRoute = r.raw;
  HEAD = { title: APP_NAME, back: '' };
  let html;
  try { html = fn(...r.args); } catch (e) { console.error(e); html = `<div class="card"><p class="bad">Помилка відображення: ${esc(e.message)}</p></div>`; }
  const hub = ROUTES[r.name] ? hubFor(r) : null;
  document.body.classList.toggle('widepage', ['yearplan', 'tabel'].includes(r.name)); // широкі таблиці на компʼютері
  if (hub) {
    html = subTabs(hub) + html;
    if (hub.title) HEAD.title = hub.title;
    // між вкладками одного розділу «назад» веде не на сусідню вкладку, а туди, звідки відкрито розділ
    if (hub.items.some(i => i[0] === HEAD.back)) HEAD.back = '#/menu';
  }
  const y = window.scrollY;
  const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.set
    ? { k: document.activeElement.dataset.set, pos: document.activeElement.selectionStart } : null;
  $('#main').innerHTML = html;
  $('#title').textContent = HEAD.title;
  updateChip();
  updateBell();
  const rf = $('form[data-form=report]'); if (rf && typeof updateGenPreview === 'function') updateGenPreview(rf);
  if (typeof loadEqPhotos === 'function') loadEqPhotos();
  if (typeof loadRepPhotos === 'function') loadRepPhotos();
  const back = $('#back');
  back.hidden = !HEAD.back;
  back.onclick = () => go(HEAD.back);
  const g = NAV_GROUP[r.name] || 'menu';
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.g === g));
  window.scrollTo(0, changed ? 0 : y);
  if (DLG.el) paintDlg();
  { const st = $('.subtabs'), on = st && st.querySelector('.on'); if (on) st.scrollLeft = on.offsetLeft - st.offsetLeft - (st.clientWidth - on.offsetWidth) / 2; }
  if (changed && r.name === 'notifs') { const ns = $('#notifset'); if (ns) ns.scrollIntoView(); }
  if (focus) {
    const el = $(`[data-set="${focus.k}"]`);
    if (el) { el.focus(); try { el.setSelectionRange(focus.pos, focus.pos); } catch (e) { /* не текст */ } }
  }
}

/** Оновити екран після зміни даних, не збиваючи введення у форму. */
function onData(force) {
  updateChip();
  if (!ME || !$('#app') || $('#app').hidden) return;
  if (UI.dirty) return; // не перебиваємо введення у форму
  render();
}

function page(title, body, back) { HEAD = { title, back: back || '' }; return body; }
function notFound() { return page('Не знайдено', '<div class="card"><p>Запис не знайдено або видалено.</p></div>', '#/home'); }
function denied() { return page('Немає доступу', '<div class="card"><p>Недостатньо прав для цього розділу.</p></div>', '#/home'); }

// ───────── елементи інтерфейсу ─────────
function card(title, body, extra = '') {
  return `<section class="card">${title ? `<div class="card-h"><h2>${title}</h2>${extra}</div>` : ''}${body}</section>`;
}
function empty(t) { return `<p class="empty">${t}</p>`; }
function badge(t, cls = '') { return `<span class="badge ${cls}">${t}</span>`; }
function kv(rows) {
  return `<dl class="kv">${rows.filter(r => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}
function fab(href, label = '+') { return `<a class="fab" href="${href}" aria-label="Додати">${label}</a>`; }
function more(total) { return total > UI.limit ? `<button class="btn ghost wide" data-act="more">Показати ще (${total - UI.limit})</button>` : ''; }
function seg(key, opts, value) {
  return `<div class="seg">${opts.map(([v, t]) => `<button type="button" class="${String(v) === String(value) ? 'on' : ''}" data-act="set" data-k="${key}" data-v="${esc(v)}">${t}</button>`).join('')}</div>`;
}
function monthNav(key, m) {
  return `<div class="monthnav"><button class="btn icon" data-act="mnav" data-k="${key}" data-d="-1" aria-label="Попередній">‹</button>
    <b>${monthName(m)}</b><button class="btn icon" data-act="mnav" data-k="${key}" data-d="1" aria-label="Наступний">›</button></div>`;
}
function bar(p) { p = Math.max(0, Math.min(100, p || 0)); return `<div class="bar"><i style="width:${p}%"></i></div>`; }
function kpis(list) { return `<div class="kpis">${list.map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('')}</div>`; }
function table(head, rows, cls = '') {
  return `<div class="tw"><table class="${cls}"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ───────── поля форм ─────────
function opt(options, value) {
  return options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
}
function fInp(label, name, value, o = {}) {
  return `<label class="f ${o.cls || ''}"><span>${label}${o.req ? ' *' : ''}</span><input name="${name}" type="${o.type || 'text'}" value="${esc(value ?? '')}" ${o.req ? 'required' : ''} ${o.step ? `step="${o.step}"` : ''} ${o.min !== undefined ? `min="${o.min}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.re ? 'data-re' : ''} ${o.mode ? `inputmode="${o.mode}"` : ''} ${o.list ? `list="${o.list}"` : ''} ${o.ro ? 'readonly' : ''} autocomplete="off">${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
}
function fNum(label, name, value, o = {}) { return fInp(label, name, value, { type: 'number', step: 'any', min: 0, mode: 'decimal', ...o }); }
function fSel(label, name, options, value, o = {}) {
  return `<label class="f ${o.cls || ''}"><span>${label}${o.req ? ' *' : ''}</span><select name="${name}" ${o.req ? 'required' : ''} ${o.re ? 'data-re' : ''}>${o.none !== undefined ? `<option value="">${esc(o.none)}</option>` : ''}${opt(options, value)}</select>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
}
function fArea(label, name, value, o = {}) {
  return `<label class="f ${o.cls || ''}"><span>${label}</span><textarea name="${name}" rows="${o.rows || 3}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${esc(value ?? '')}</textarea></label>`;
}
function fChk(label, name, checked, o = {}) {
  return `<label class="chk ${o.cls || ''}"><input type="checkbox" name="${name}" ${truthy(checked) ? 'checked' : ''} ${o.re ? 'data-re' : ''}><span>${label}</span></label>`;
}
function fMulti(label, name, options, values, o = {}) {
  const vs = arr(values).map(String);
  return `<fieldset class="f"><legend>${label}</legend><div class="chips">${options.map(x => { const [v, t, cls] = Array.isArray(x) ? x : [x, x]; return `<label class="chip${cls ? ' ' + cls : ''}"${cls === 'busy' ? ' title="Уже розподілений до іншої бригади"' : ''}><input type="checkbox" name="${name}[]" value="${esc(v)}" ${vs.includes(String(v)) ? 'checked' : ''} ${o.re ? 'data-re' : ''}><span>${esc(t)}</span></label>`; }).join('')}</div></fieldset>`;
}
function form(name, id, body, o = {}) {
  return `<form class="form" data-form="${name}" data-id="${esc(id || '')}" novalidate>${body}
    <div class="form-actions">${o.del ? `<button type="button" class="btn danger" data-act="del" data-t="${o.del.t}" data-id="${esc(o.del.id)}" data-back="${o.del.back}">Видалити</button>` : ''}
    ${o.extra || ''}<button type="submit" class="btn primary">${o.submit || 'Зберегти'}</button></div></form>`;
}
function formData(f) {
  const d = {};
  for (const el of f.elements) {
    if (!el.name) continue;
    if (el.name.endsWith('[]')) { const k = el.name.slice(0, -2); d[k] = d[k] || []; if (el.checked) d[k].push(el.value); }
    else if (el.type === 'checkbox') d[el.name] = el.checked;
    else d[el.name] = el.value.trim();
  }
  return d;
}
function need(d, keys) {
  const miss = keys.filter(([k]) => d[k] === '' || d[k] === undefined || (Array.isArray(d[k]) && !d[k].length));
  if (miss.length) { toast('Заповніть: ' + miss.map(m => m[1]).join(', ')); return false; }
  return true;
}
const staffOpts = () => staff().map(p => [p.id, p.pib]);
const objOpts = () => objectsSorted().map(o => [o.id, o.short || o.name]);
const carOpts = () => all('Авто').map(c => [c.id, c.name + (c.plate ? ' · ' + c.plate : '')]);

// ───────── діалог підтвердження (замість системного confirm) ─────────
function ask(text, ok = 'Так', cancel = 'Скасувати') {
  return new Promise(res => {
    const w = document.createElement('div');
    w.className = 'modal';
    w.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"><p class="pre">${esc(text)}</p><div class="row gap"><button class="btn ghost" data-r="0">${esc(cancel)}</button><button class="btn primary" data-r="1">${esc(ok)}</button></div></div>`;
    const done = v => { w.remove(); res(v); };
    w.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); else if (e.target === w) done(false); });
    document.body.appendChild(w);
    w.querySelector('[data-r="1"]').focus();
  });
}

// ───────── повідомлення ─────────
let toastT;
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3800);
}
function savedMsg(what) {
  const off = MODE === 'live' && !navigator.onLine;
  toast(what + (off ? ' на телефоні — надішлеться, коли зʼявиться інтернет' : ''));
}
function updateChip() {
  const c = $('#chip'); if (!c) return;
  let t, cls;
  if (MODE === 'demo') { t = 'Демо'; cls = 'demo'; }
  else if (DB.syncing) { t = 'Синхронізація…'; cls = 'busy'; }
  else if (!navigator.onLine) { const q = DB.pending + DB.upTasks.size + DB.mailQ.size; t = 'Офлайн' + (q ? ' · ' + q : ''); cls = 'off'; }
  else if (DB.error) { t = 'Помилка'; cls = 'err'; }
  else if (DB.pending || DB.upTasks.size || DB.mailQ.size) { t = 'Черга ' + (DB.pending + DB.upTasks.size + DB.mailQ.size); cls = 'busy'; }
  else { t = DB.lastSync ? '✓ ' + new Date(DB.lastSync).toTimeString().slice(0, 5) : 'Онлайн'; cls = 'ok'; }
  c.textContent = t; c.className = 'chip-s ' + cls;
}

// ───────── обробники подій ─────────
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTS[el.dataset.act];
  if (fn) { e.preventDefault(); await fn(el.dataset, el, e); }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = FORMS[f.dataset.form];
  if (!fn) return;
  const btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
  try { await fn(formData(f), f.dataset.id, f); }
  catch (err) { console.error(err); toast('Помилка: ' + err.message); }
  finally { if (btn) btn.disabled = false; }
});
document.addEventListener('input', e => {
  if (e.target.closest('form[data-form]')) UI.dirty = true;
  const rf = e.target.closest('form[data-form=report]'); if (rf && /^v_\d+_/.test(e.target.name || '')) updateMatPreview(rf);
  if (rf && /^gen(Hours|Refuel|Fuel)$/.test(e.target.name || '')) updateGenPreview(rf);
  if (e.target.dataset.set && e.target.type === 'search') setLive(e.target.dataset.set, e.target.value);
});
const setLive = debounce((k, v) => { UI[k] = v; UI.limit = 40; render(); }, 250);
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.upload && el.files && el.files[0]) {
    const f = el.files[0]; el.value = '';
    queueOrder(el.dataset.upload, f).then(r => {
      toast(r === 'saved' ? 'Наказ збережено (демо)' : navigator.onLine ? 'Наказ відправляється…' : 'Наказ збережено на телефоні — відправиться, коли зʼявиться інтернет');
      render();
    }).catch(err => toast('Помилка: ' + err.message));
    return;
  }
  if (el.dataset.protoupd && el.files && el.files[0]) {
    const f = el.files[0]; el.value = '';
    const p = get('Протоколи', el.dataset.protoupd); if (!p) return;
    ask(`Завантажити оновлену версію протоколу${p.number ? ' № ' + p.number : ''} (${p.method || 'НК'})?\n\nФайл: ${f.name}\nПопередня версія залишиться в папці обʼєкта, нова буде підписана «оновлена версія … від ${uaDate(today())} (${meShort() || 'автор'})».`, 'Завантажити').then(ok => {
      if (!ok) return;
      return queueRowFile('Протоколи', p.id, f, { by: meShort() }).then(r => {
        toast(r === 'saved' ? 'Оновлену версію збережено (демо)' : navigator.onLine ? 'Оновлена версія відправляється…' : 'Оновлену версію збережено на телефоні — відправиться, коли зʼявиться інтернет');
        render();
      });
    }).catch(err => toast('Помилка: ' + err.message));
    return;
  }
  if (el.dataset.passup && el.files && el.files[0]) {
    const f = el.files[0]; el.value = '';
    queueRowFile('Обладнання', el.dataset.passup, f, { slot: 'pass' }).then(r => {
      toast(r === 'saved' ? 'Паспорт збережено (демо)' : navigator.onLine ? 'Паспорт відправляється…' : 'Паспорт збережено на телефоні — відправиться, коли зʼявиться інтернет');
      render();
    }).catch(err => toast('Помилка: ' + err.message));
    return;
  }
  if (el.dataset.eqphoto && el.files && el.files.length && !el.closest('form[data-form]')) {
    const files = [...el.files]; el.value = '';
    addEqPhotos(files, { equipId: el.dataset.eqphoto, moveId: el.dataset.move || '', stage: el.dataset.stage || 'огляд' }).then(n => { toast(`Додано фото: ${n}`); render(); }).catch(err => toast('Помилка: ' + err.message));
    return;
  }
  if (el.dataset.calibup && el.files && el.files[0]) {
    const f = el.files[0]; el.value = '';
    queueRowFile('Обладнання', el.dataset.calibup, f).then(r => {
      toast(r === 'saved' ? 'Свідоцтво збережено (демо)' : navigator.onLine ? 'Свідоцтво відправляється…' : 'Свідоцтво збережено на телефоні — відправиться, коли зʼявиться інтернет');
      render();
    }).catch(err => toast('Помилка: ' + err.message));
    return;
  }
  if (el.dataset.certup && el.files && el.files[0]) {
    const f = el.files[0]; el.value = '';
    queueRowFile('Сертифікати', el.dataset.certup, f).then(r => {
      toast(r === 'saved' ? 'Сертифікат збережено (демо)' : navigator.onLine ? 'Сертифікат відправляється…' : 'Сертифікат збережено на телефоні — відправиться, коли зʼявиться інтернет');
      render();
    }).catch(err => toast('Помилка: ' + err.message));
    return;
  }
  if (el.id === 'doctxtfile' && el.files && el.files[0]) {
    const fr = new FileReader(); fr.onload = () => { const ta = $('textarea[name=text]'); if (ta) { ta.value = String(fr.result || ''); UI.dirty = true; toast('Текст вставлено — перевірте та збережіть'); } }; fr.readAsText(el.files[0], 'utf-8'); el.value = '';
    return;
  }
  if (el.dataset.set && el.type !== 'search') { UI[el.dataset.set] = el.value; UI.limit = 40; render(); return; }
  if (el.hasAttribute('data-re')) {
    const f = el.closest('form[data-form]');
    const key = f.dataset.form + ':' + (f.dataset.id || 'new');
    const d = { ...(UI.draft[key] || {}), ...formData(f) };
    const field = el.name.replace(/\[\]$/, '');
    if (ONCHANGE[f.dataset.form]) ONCHANGE[f.dataset.form](d, field);
    UI.draft[key] = d;
    UI.dirty = false; render(); UI.dirty = true;
  }
});

ACTS.set = d => { UI[d.k] = d.v; UI.limit = 40; render(); };
ACTS.more = () => { UI.limit += 60; UI.dirty = false; render(); };
ACTS.mnav = d => { UI[d.k] = addMonths(UI[d.k] || ym(today()), Number(d.d)); render(); };
ACTS.del = async d => {
  if (!await ask('Видалити запис? Дію не можна скасувати.')) return;
  await remove(d.t, d.id);
  UI.dirty = false; toast('Видалено'); go(d.back || '#/home');
};
ACTS.sync = () => sync(true);
ACTS.wnclose = () => { UI.whatsNew = null; LS.set('seenVer', VER); render(); };

// ───────── оновлення застосунку: повідомлення «Доступна нова версія» ─────────
const UPD = { worker: null, asked: false, hidden: false };
function initUpdates(reg) {
  if (!reg) return;
  const offer = w => { if (w && navigator.serviceWorker.controller) { UPD.worker = w; UPD.hidden = false; showUpdateBar(); } };
  if (reg.waiting) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing; if (!w) return;
    w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (UPD.asked) location.reload(); });
  // перевірка оновлень: при поверненні в застосунок і кожні 30 хв
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {}); if (UPD.worker && document.visibilityState === 'visible') { UPD.hidden = false; showUpdateBar(); } });
  setInterval(() => { if (navigator.onLine) reg.update().catch(() => {}); }, 30 * 60 * 1000);
  setTimeout(() => checkStale(reg), 20000);
}
/** Якщо на сайті новіша версія, а оновлення не встановилось (мережа блокує частину файлів) — запропонувати примусове оновлення. */
async function checkStale(reg) {
  if (!navigator.onLine || UPD.worker || (reg && (reg.installing || reg.waiting))) return;
  try {
    const t = await (await fetch('sw.js?t=' + Date.now(), { cache: 'no-store' })).text();
    const m = t.match(/nk-vlnk-v([\d.]+)/); const live = m && m[1];
    if (!live || verCmp(live, VER) <= 0) return;
    UPD.stale = live; UPD.hidden = false; showUpdateBar();
  } catch (e) { /* немає звʼязку */ }
}
const verCmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
/** Примусове оновлення: прибрати офлайн-копію застосунку (дані й вхід лишаються) і завантажити портал заново. */
ACTS.hardupd = async () => {
  if (UI.dirty && !await ask('Є незбережена форма — після оновлення введене зникне. Оновити зараз?', 'Оновити')) return;
  toast('Оновлюю портал…');
  try { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r => r.unregister())); } catch (e) { /* */ }
  try { const ks = await caches.keys(); await Promise.all(ks.filter(k => k !== 'vlnk-push').map(k => caches.delete(k))); } catch (e) { /* */ }
  LS.set('seenVer', LS.get('seenVer') || VER);
  location.replace(location.pathname + '?u=' + Date.now() + location.hash);
};
function showUpdateBar() {
  let bar = $('#updbar');
  if (!UPD.hidden && !UPD.worker && UPD.stale) {
    if (!bar) { bar = document.createElement('div'); bar.id = 'updbar'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
    bar.innerHTML = `<span>🔄 На сайті версія ${esc(UPD.stale)}, у вас ${esc(VER)}</span><button class="btn small primary" data-act="hardupd">Оновити</button>`;
    return;
  }
  if (UPD.hidden || !UPD.worker) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'updbar'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
  bar.innerHTML = `<span>🔄 Доступна нова версія порталу</span><button class="btn small primary" data-act="updnow">Оновити</button><button class="btn small ghost" data-act="updlater">Пізніше</button>`;
}
ACTS.updnow = async () => {
  if (!UPD.worker) return;
  if (UI.dirty && !await ask('Є незбережена форма — після оновлення введене зникне. Оновити зараз?', 'Оновити')) return;
  UPD.asked = true;
  LS.set('seenVer', LS.get('seenVer') || VER);
  UPD.worker.postMessage({ type: 'SKIP_WAITING' });
  setTimeout(() => location.reload(), 3000); // запасний варіант, якщо подія controllerchange не прийде
};
ACTS.updlater = () => { UPD.hidden = true; showUpdateBar(); toast('Оновлення встановиться при наступному відкритті порталу'); };
ACTS.fullsync = async () => { await IDB.putMany('meta', [['since', 0]]); sync(true); };

window.addEventListener('hashchange', () => { UI.dirty = false; render(); });
window.addEventListener('online', () => { updateChip(); sync(); });
window.addEventListener('offline', updateChip);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
ACTS.install = async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); };

// ───────── вхід ─────────
function showLogin(reauth) {
  $('#app').hidden = true;
  const L = $('#login'); L.hidden = false;
  if (typeof isCf === 'function' && isCf()) return cfShowLogin(reauth);
  if (isM365()) {
    L.innerHTML = `<div class="login">
      <img class="login-logo" src="icons/logo.png" alt="НК ВЛНК">
      <h1>${esc(APP_NAME)}</h1>
      <p class="mute">Контроль завдань лабораторії неруйнівного контролю</p>
      ${reauth ? '<p class="warn">Сесія завершилась. Увійдіть знову — незбережені дані залишаться в черзі.</p>' : ''}
      <button class="btn primary wide" id="mslogin">Увійти через Microsoft 365</button>
      <p class="small mute">Корпоративний обліковий запис @tsoua.com — той самий, що для Outlook і Teams.</p>
      ${reauth ? '' : '<button class="btn ghost wide" id="demo">Переглянути демо без підключення</button>'}
      <button class="btn ghost wide" id="togas">Вхід за кодом на пошту (Google-портал)</button>
      <p class="mute small">Версія ${VER} · працює без інтернету після першого входу</p>
    </div>`;
    $('#mslogin').onclick = () => { if (!navigator.onLine) return toast('Для входу потрібен інтернет'); msLogin({ hint: (ME && ME.email) || LS.get('email') || '' }).catch(e => toast(e.message)); };
    $('#togas').onclick = () => { LS.set('backend', 'gas'); showLogin(reauth); };
    const dm = $('#demo'); if (dm) dm.onclick = startDemo;
    return;
  }
  const apiUrl = LS.get('api') || CFG.api || '';
  const st = LOGIN_ST;
  L.innerHTML = `<div class="login">
    <img class="login-logo" src="icons/logo.png" alt="НК ВЛНК">
    <h1>${esc(APP_NAME)}</h1>
    <p class="mute">Контроль завдань лабораторії неруйнівного контролю</p>
    ${reauth ? '<p class="warn">Сесія завершилась. Увійдіть знову — незбережені дані залишаться в черзі.</p>' : ''}
    <form id="lf" class="form" novalidate>
      ${CFG.api ? '' : fInp('Адреса API (вебзастосунок Apps Script)', 'api', apiUrl, { ph: 'https://script.google.com/macros/s/…/exec' })}
      ${fInp('Email', 'email', st.email || LS.get('email') || '', { type: 'email', mode: 'email', ph: 'name@tsoua.com' })}
      ${st.sent ? `<p class="small ok">${esc(st.msg || 'Код надіслано на пошту.')}</p>
        <label class="f"><span>Код з листа</span><input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}" placeholder="6 цифр" autofocus></label>
        <button class="btn primary wide" type="submit">Увійти</button>
        <button class="btn ghost wide" type="button" id="resend">Надіслати код ще раз</button>`
      : `<button class="btn primary wide" type="submit">Отримати код на пошту</button>`}
      <p class="small mute">Вхід — за одноразовим кодом, який приходить на вашу пошту. Код нікому не повідомляйте.</p>
    </form>
    ${reauth ? '' : '<button class="btn ghost wide" id="demo">Переглянути демо без підключення</button>'}
    <p class="mute small">Версія ${VER} · працює без інтернету після першого входу</p>
  </div>`;
  const ask4code = async email => {
    if (!navigator.onLine) return toast('Для входу потрібен інтернет');
    toast('Надсилаю код…');
    try {
      const r = await api({ action: 'requestcode', email });
      if (!r.ok) return toast(r.error === 'Невідома дія' ? 'Серверна частина порталу ще не оновлена — зверніться до керівника' : (r.error || 'Помилка'));
      Object.assign(LOGIN_ST, { email, sent: true, msg: r.msg }); showLogin(reauth);
    } catch (e) { toast('Не вдалося зʼєднатися з сервером: ' + e.message); }
  };
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const d = formData(e.target);
    if (d.api !== undefined) LS.set('api', d.api);
    CFG.api = LS.get('api') || CFG.api;
    if (!CFG.api) return toast('Вкажіть адресу API');
    const email = String(d.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Вкажіть коректний email');
    LS.set('email', email);
    if (!LOGIN_ST.sent || LOGIN_ST.email !== email) return ask4code(email);
    const code = String(d.code || '').replace(/\D/g, '');
    if (code.length !== 6) return toast('Введіть 6-значний код з листа');
    await doLogin({ email, code });
  };
  const rs = $('#resend'); if (rs) rs.onclick = () => ask4code(LOGIN_ST.email);
  const dm = $('#demo'); if (dm) dm.onclick = startDemo;
}
const LOGIN_ST = { email: '', sent: false, msg: '' };
async function doLogin(body) {
  if (!navigator.onLine) return toast('Для першого входу потрібен інтернет');
  toast('Вхід…');
  try {
    const res = await api({ action: 'login', ...body });
    if (!res.ok) return toast(res.error || 'Помилка входу');
    Object.assign(LOGIN_ST, { sent: false, msg: '' });
    const prev = LS.json('user');
    if (prev && prev.email !== res.user.email && MODE === 'live') { await IDB.clear('rows'); await IDB.putMany('meta', [['since', 0]]); }
    MODE = 'live'; ME = res.user;
    LS.set('token', res.token); LS.set('user', JSON.stringify(res.user)); LS.set('mode', 'live'); if (pushOn()) pushCfgToSW();
    await start();
  } catch (e) { toast('Не вдалося зʼєднатися з сервером: ' + e.message); }
}
async function startDemo() {
  MODE = 'demo'; ME = { ...DEMO_USER };
  LS.set('mode', 'demo');
  LS.set('user', JSON.stringify(DEMO_USER));
  await start();
}
async function logout() {
  if (DB.pending && !await ask(`У черзі ${DB.pending} неперевантажених змін. Вони будуть втрачені. Вийти?`)) return;
  if (MODE === 'live' && pushOn()) await pushUnsubscribe(true);
  if (MODE === 'live' && navigator.onLine) { try { await api({ action: 'logout' }, 8000); } catch (e) { /* неважливо */ } }
  if (MODE === 'live') { await IDB.clear('rows'); await IDB.clear('outbox'); await IDB.clear('meta'); }
  LS.set('token', null); LS.set('user', null); LS.set('mode', null); LS.set('notifs', null);
  location.hash = ''; location.reload();
}
ACTS.logout = logout;

// ───────── запуск ─────────
async function start() {
  MODE = LS.get('mode') || MODE; ME = LS.json('user') || ME;
  CFG = { ...(window.VLNK_CONFIG || {}) };
  CFG.api = LS.get('api') || CFG.api || '';
  if (isCf()) {
    // повернення зі сторінки входу Google / Microsoft
    let r = null;
    try { r = await cfHandleRedirect(); } catch (e) { toast('Вхід: ' + e.message); }
    if (r) { await IDB.open('vlnk'); return doLogin(r); }
  }
  if (isM365()) {
    // повернення зі сторінки входу Microsoft
    try {
      const u = await msHandleRedirect();
      if (u) {
        const prev = LS.json('user');
        if (prev && prev.email !== u.email) { await IDB.open('vlnk'); await IDB.clear('rows'); await IDB.clear('outbox'); await IDB.putMany('meta', [['since', 0]]); await spReset(); }
        MODE = 'live'; ME = { email: u.email, name: u.name || u.email, personId: '', role: (prev && prev.email === u.email && prev.role) || 'відвідувач' };
        LS.set('mode', 'live'); LS.set('user', JSON.stringify(ME));
      }
    } catch (e) { toast('Вхід Microsoft: ' + e.message); }
    if (MODE === 'live' && !LS.json('msTok')) { showLogin(); return; }
  }
  if ((!MODE || !ME) && window.VLNK_AUTODEMO) return startDemo();
  if (!MODE || !ME) { showLogin(); return; }
  await IDB.open(MODE === 'demo' ? 'vlnk-demo' : 'vlnk');
  DB.data = {}; DB.cache = {};
  await loadLocal();
  if (MODE === 'demo' && (!all('Персонал').length || (await IDB.get('meta', 'demoVer')) !== DEMO_VER)) {
    // нова версія демо — перезаписати демо-дані, щоб зʼявились нові можливості (накази, діаметри тощо)
    await IDB.clear('rows'); DB.data = {}; DB.cache = {};
    ME = { ...DEMO_USER }; LS.set('user', JSON.stringify(ME));
    await seedDemo(); await IDB.putMany('meta', [['demoVer', DEMO_VER]]);
  }
  if (MODE === 'demo' && LS.get('notifs') === null) notifDemo();
  $('#login').hidden = true; $('#app').hidden = false;
  const seen = LS.get('seenVer');
  if (seen && cmpVer(seen, VER) < 0) UI.whatsNew = Object.keys(CHANGES).filter(v => cmpVer(v, seen) > 0 && cmpVer(v, VER) <= 0).sort((a, b) => cmpVer(b, a));
  if (!seen || UI.whatsNew && !UI.whatsNew.length) LS.set('seenVer', VER);
  if (await autoStartTasks()) toast('Заплановані завдання нового місяця переведено в роботу');
  render();
  if (MODE === 'live') {
    sync();
    // перевірка змін: кожні 2 хв, коли портал відкритий, і кожні 3 хв, коли згорнутий (поки браузер його не призупинив)
    let lastBg = 0;
    setInterval(() => { if (!navigator.onLine) return; if (document.visibilityState === 'visible') sync(); else if (Date.now() - lastBg > 170000) { lastBg = Date.now(); sync(); } }, 2 * 60 * 1000);
    window.addEventListener('focus', () => { if (Date.now() - DB.lastSync > 60000) sync(); });
    window.addEventListener('pageshow', () => { if (Date.now() - DB.lastSync > 60000) sync(); });
  }
}

// ═════════ ГОЛОВНА ═════════
ROUTES.home = () => {
  const d = today();
  const mb = myBrigade(d);
  const tk = tasksOn(d);
  const reps = all('Звіти').filter(r => r.date === d);
  let h = `<div class="hello"><div><b>${esc(ME.name)}</b><div class="mute">${esc(roleName(ME.role))} · ${uaDate(d)}</div></div>${mb ? badge(brName(mb.num), 'pri') : ''}</div>`;
  if (UI.whatsNew && UI.whatsNew.length) h += `<div class="note whatsnew"><div class="row between"><b>🎉 Портал оновлено до версії ${VER}</b><button class="btn small ghost" data-act="wnclose" aria-label="Закрити">✕</button></div>
    <ul>${UI.whatsNew.flatMap(v => CHANGES[v]).slice(0, 8).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
  // нові новини — як повідомлення про оновлення, з фіксацією ознайомлення
  h += typeof bdayHome === 'function' ? bdayHome() : '';
  if (typeof bdaySplash === 'function') setTimeout(bdaySplash, 400);
  h += eqToConfirm().map(eqMoveBanner).join('');
  const nt = newsTodo();
  h += nt.slice(0, 3).map(newsBanner).join('') + (nt.length > 3 ? `<p class="small mute">І ще непрочитаних новин: ${nt.length - 3} — <a href="#/news">усі новини ›</a></p>` : '');
  if (MODE === 'demo') h += `<div class="note demo-note"><b>Демо-режим</b> · дані вигадані. Зараз ви: <b>${esc(roleName(ME.role))}</b>.<br>Подивитися портал очима іншої ролі:
    <div class="row gap">${ROLES.filter(r => r !== ME.role).map(r => `<button class="btn small primary" data-act="demorole" data-v="${r}">Увійти як ${roleName(r)}</button>`).join('')}</div>
    ${ME.role === 'працівник' ? '<p class="small">Наказ до завдання — у блоці «Моє завдання на сьогодні» нижче: кнопки «⬇ Завантажити» і «✉ На пошту».</p>' : ME.role === 'керівник' ? '<p class="small">Завантажити наказ: Ще → Обʼєкти → обʼєкт → блок «Завдання» → «⬆ Завантажити наказ».</p>' : ''}</div>`;

  // Моє завдання на сьогодні (для тих, хто подає звіти); працівнику бригади — першим, над «Сьогодні»
  let myCard = '';
  if (canReport()) {
    const mine = mb ? tk.filter(t => String(t.brigade) === String(mb.num)) : [];
    myCard = card('Моє завдання на сьогодні',
      (mine.length ? mine.map(taskLine).join('') : empty(mb ? 'На сьогодні завдань для вашої бригади немає' : 'Вас не включено до бригади цього місяця')) +
      (() => { const ex = mb ? brigDayReports(d, mb.num) : []; const r0 = ex[ex.length - 1];
        return `<div class="row gap">${r0 ? badge('✓ Звіт за сьогодні вже надіслано', 'ok') + ` <span class="small mute">${esc(repAuthor(r0))}, ${esc(fmtDT(repWhen(r0)).slice(11))}</span>` : (mine.length ? badge('Звіт ще не подано', 'warn') : '')}
       ${r0 ? (canEditReport(r0) ? `<a class="btn ghost" href="#/reportform/${esc(r0.id)}">✏️ Редагувати існуючий звіт</a>` : `<a class="btn ghost" href="#/report/${esc(r0.id)}">Переглянути звіт</a>`) : '<a class="btn primary" href="#/reportform/new">+ Новий звіт</a>'}</div>`; })());
  }

  if (mb) h += myCard;

  // 1. Сьогодні — коротко по кожній бригаді: обʼєкт і чи є звіт
  const brRows = BRIGADES.map(n => {
    const t = tk.filter(x => +x.brigade === n);
    const rp = reps.filter(x => +x.brigade === n);
    const travel = rp.length && rp.every(r => truthy(r.travel));
    const st = rp.length ? (travel ? badge('переїзд', 'pri') : badge('звіт є', 'ok')) + (rp.some(r => r.problems) ? ' ' + badge('⚠ проблеми', 'warn') : '')
      : t.length ? badge('немає звіту', 'bad') : '';
    if (!t.length && !rp.length) return '';
    const b = brigadeOf(ym(d), n) || {}, mem = brigadeMembers(b);
    const crew = mem.length ? mem.map(id => esc(shortName((get('Персонал', id) || {}).pib || '—'))).join(', ') : '';
    const obj = t.map(x => esc(objShort(x.objectId))).join(', ') || rp.map(r => esc(objShort(r.objectId))).join(', ');
    const href = t.length ? '#/tobj/' + esc(t[0].id) : '#/report/' + esc(rp[0].id);
    return `<a class="item today-row" href="${href}"><div class="row between"><span class="row gap">${badge('Б' + n, 'pri')}<b>${obj}</b></span><span>${st}</span></div>${crew ? `<span class="small mute">${crew}</span>` : ''}</a>`;
  }).filter(Boolean);
  const idle = BRIGADES.length - brRows.length;
  h += card('Сьогодні, ' + uaDate(d), (brRows.join('') || empty('Сьогодні завдань у бригад немає')) + (idle && brRows.length ? `<p class="small mute">Без завдання: ${idle} ${idle === 1 ? 'бригада' : 'бригади'}</p>` : ''),
    `<a class="small" href="#/mon">Моніторинг ›</a>`);
  if (!mb) h += myCard;

  // 3. Потребує уваги — разом із проблемними питаннями зі звітів за 7 днів
  const prob = all('Звіти').filter(r => String(r.problems || '').trim() && r.date >= addDays(d, -6) && r.date <= d)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || num(b.updatedAt) - num(a.updatedAt));
  const al = prob.slice(0, 5).map(r => ({ cls: 'warn', href: '#/report/' + esc(r.id), text: `<b>⚠ ${esc(objShort(r.objectId))}</b> · Б${esc(r.brigade)}, ${uaDate(r.date)}: ${esc(String(r.problems).slice(0, 140))}${String(r.problems).length > 140 ? '…' : ''}` }))
    .concat(alerts());
  const RANK = { bad: 0, warn: 1 }; al.sort((x, y) => (RANK[x.cls] ?? 2) - (RANK[y.cls] ?? 2)); // спершу прострочене й термінове
  h += card('Потребує уваги', al.length ? `<ul class="alerts">${al.slice(0, 12).map(a => `<li class="${a.cls}"><a href="${a.href}">${a.text}</a></li>`).join('')}</ul>` + (al.length > 12 ? `<p class="small mute">і ще ${al.length - 12}…</p>` : '') : empty('Усе гаразд — нічого термінового'));

  // 4. Новини — коротко, дві останні
  const news = all('Новини').slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 2);
  if (!isVisitor()) h += card('Новини', news.length ? news.map(n => `<a class="item" href="#/news"><div class="row between"><b>${esc(n.title)}</b>${newsAck(n.id) ? badge('✓', 'ok') : ''}</div><span class="mute small">${uaDate(n.date)}</span></a>`).join('') : empty('Новин немає'), `<a class="small" href="#/news">Усі новини ›</a>`);

  return page(APP_NAME, h);
};

function taskLine(t) {
  const o = get('Обʼєкти', t.objectId);
  return `<div class="item"><a class="item-link" href="#/tobj/${esc(t.id)}"><b>${esc(o ? o.short : '—')}</b>
    <span class="mute small">${uaDate(t.dateFrom)} – ${uaDate(t.dateTo)} · ${esc(t.workType || '')}</span>
    <span class="small">${methodsOf(t.methods).map(m => badge(esc(m))).join(' ')} ${t.diameters ? 'Ø ' + esc(arr(t.diameters).join(', ')) : ''} ${t.requestNo ? '· заявка № ' + esc(t.requestNo) : ''}${t.orderNo ? ' · наказ № ' + esc(t.orderNo) : ''}</span></a>${orderBlock(t, true) || '<span class="small mute">наказ ще не завантажено</span>'}</div>`;
}

function alerts() {
  const out = [];
  const lead = isLead();
  const people = lead ? staff() : staff().filter(p => p.id === ME.personId);
  for (const c of all('Сертифікати')) {
    if (!people.some(p => p.id === c.personId)) continue;
    const v = validity(c.validTo);
    if (v.cls === 'bad' || v.cls === 'warn') out.push({ cls: v.cls, href: '#/person/' + c.personId, text: `Сертифікат ${esc(c.method)} — ${esc(shortName(personName(c.personId)))}: ${v.text}` });
  }
  for (const p of people) {
    if (truthy(p.isDriver) && p.licenseTo) { const v = validity(p.licenseTo); if (v.cls !== 'ok') out.push({ cls: v.cls, href: '#/person/' + p.id, text: `Посвідчення водія — ${esc(shortName(p.pib))}: ${v.text}` }); }
  }
  // обладнання, передане мені, — підтвердити отримання
  // передане мені обладнання показується на головній окремим повідомленням (eqMoveBanner), тут не дублюється
  if (false) for (const m of all('Переміщення')) if (m.status === 'очікує' && m.receiverId && m.receiverId === ME.personId) { const e = get('Обладнання', m.equipId) || {}; out.push({ cls: 'warn', href: '#/eqact/' + m.id, text: `Підтвердіть отримання обладнання: ${esc(e.name || '')}${e.invNo ? ' інв. ' + esc(e.invNo) : ''} (від ${esc(shortName(personName(m.authorId)))}, ${uaDate(m.date)})` }); }
  if (lead && MODE === 'live' && DB.apiVer && cmpVer(DB.apiVer, NEED_API) < 0) out.push({ cls: 'bad', href: '#/settings', text: `Серверний код (Code.gs) застарів: версія ${esc(DB.apiVer === '0' ? 'невідома' : DB.apiVer)}, потрібна ${NEED_API}. Вставте новий Code.gs і зробіть «Нова версія» розгортання.` });
  if (lead) {
    const bo = briefs().filter(b => briefOverdue(b) && briefStat(b).left);
    const bw = briefs().reduce((s, b) => s + briefStat(b).wait, 0);
    if (bw) out.push({ cls: 'warn', href: '#/brief', text: `Інструктажі: чекають вашого підтвердження проведення — ${bw}` });
    { const ppl = staff().filter(x => x.role !== 'відвідувач' && idkNeeded(x.id)); const soon = [], miss = [], over = [];
      ppl.forEach(x => { idkDue(x.id).forEach(z => (z.cls === 'bad' ? miss : soon).push([x, z])); if (idkYearSum(x.id, +today().slice(0, 4)) > idkLimit()) over.push(x); });
      if (soon.length) out.push({ cls: 'warn', href: '#/person/' + soon[0][0].id, text: `ІДК за ${QN[soon[0][1].q - 1]} кв.: провести до ${uaDate(soon[0][1].end)} — ${soon.map(s => esc(shortName(s[0].pib))).join(', ')}` });
      if (miss.length) out.push({ cls: 'bad', href: '#/person/' + miss[0][0].id, text: `Не внесено результати ІДК за ${QN[miss[0][1].q - 1]} кв. ${miss[0][1].y}: ${miss.map(s => esc(shortName(s[0].pib))).join(', ')}` });
      if (over.length) out.push({ cls: 'bad', href: '#/person/' + over[0].id, text: `Перевищено контрольний рівень дози (${idkLimit()} мЗв/рік): ${over.map(x => esc(shortName(x.pib))).join(', ')}` }); }
    const kn = kitNeeds();
    if (kn.length) { const byP = {}; kn.forEach(x => (byP[x.p[1]] = (byP[x.p[1]] || 0) + x.n)); out.push({ cls: 'warn', href: '#/kit', text: `Потреба в обладнанні для комплектації авто (на складі немає): ${Object.entries(byP).map(([t, n]) => esc(t) + ' — ' + fmtN(n)).join('; ')}` }); }
    const ao = acqs().filter(b => briefOverdue(b) && acqStat(b).left);
    if (ao.length) out.push({ cls: 'bad', href: '#/acq', text: `Не ознайомились у строк: ${ao.map(b => esc(b.title) + ' (' + acqStat(b).left + ')').join('; ')}` });
    if (bo.length) out.push({ cls: 'bad', href: '#/brief', text: `Інструктажі не пройдені в строк: ${bo.map(b => esc(b.title) + ' (' + briefStat(b).left + ')').join('; ')}` });
    if (typeof carAlerts === 'function') carAlerts().forEach(x => out.push(x));
    if (typeof stockAlerts === 'function') stockAlerts().forEach(x => out.push(x));
    for (const e of all('Обладнання')) { if (!e.calibTo) continue; const v = validity(e.calibTo); if (v.cls !== 'ok') out.push({ cls: v.cls, href: '#/equip', text: `Повірка: ${esc(e.name)} ${esc(e.invNo || '')} — ${v.text}` }); }
    const req = all('Документи').filter(needAck);
    let miss = 0; staff().filter(p => p.role !== 'відвідувач').forEach(p => req.forEach(d => { if (!ackOf(d.id, p.id)) miss++; }));
    if (miss) out.push({ cls: 'warn', href: '#/ackmatrix', text: `Не підтверджено ознайомлень: ${miss}` });
    const t = today(), Y = t.slice(0, 4);
    const ppl = staff().filter(p => p.role !== 'відвідувач');
    const off = ppl.filter(p => onVacation(p.id, t));
    if (off.length) out.push({ cls: 'info', href: '#/vac', text: `У відпустці: ${off.map(p => esc(shortName(p.pib)) + ' (до ' + uaDate(vacRange(onVacation(p.id, t))[1]) + ')').join(', ')}` });
    const soon = ppl.filter(p => !onVacation(p.id, t) && all('Відпустки').some(v => v.personId === p.id && vacRange(v)[0] > t && vacRange(v)[0] <= addDays(t, 14)));
    if (soon.length) out.push({ cls: 'info', href: '#/vac', text: `Відпустка протягом 14 днів: ${soon.map(p => esc(shortName(p.pib))).join(', ')}` });
    const noAck = ppl.filter(p => vacsOf(p.id, Y).length && !vacAck(p.id, Y)).length;
    if (noAck) out.push({ cls: 'warn', href: '#/vac', text: `Не ознайомлені з графіком відпусток ${Y}: ${noAck}` });
    let pBad = 0, pWarn = 0; ppl.forEach(p => ppeOf(p.id).forEach(x => { if (x.st.cls === 'bad') pBad++; if (x.st.cls === 'warn') pWarn++; }));
    if (pBad) out.push({ cls: 'bad', href: '#/ppe', text: `ЗІЗ: потрібно видати ${pBad} поз. (не видано або сплив строк)` });
    if (pWarn) out.push({ cls: 'warn', href: '#/ppe', text: `ЗІЗ: строк носіння спливає протягом 30 днів — ${pWarn} поз.` });
  } else if (ME.personId) {
    const bt = briefTodo(ME.personId);
    if (bt.length) out.push({ cls: bt.some(briefOverdue) ? 'bad' : 'warn', href: bt.length === 1 ? '#/briefing/' + bt[0].id : '#/brief', text: `Потрібно пройти інструктаж: ${bt.map(b => esc(b.title)).join('; ')}` });
    if (idkNeeded(ME.personId)) idkDue(ME.personId).filter(z => z.cls === 'warn').forEach(z => out.push({ cls: 'warn', href: '#/person/' + ME.personId, text: `ІДК за ${QN[z.q - 1]} кв.: здайте дозиметр / пройдіть контроль до ${uaDate(z.end)}` }));
    const at = acqTodo(ME.personId);
    if (at.length) out.push({ cls: at.some(briefOverdue) ? 'bad' : 'warn', href: at.length === 1 ? '#/acqitem/' + at[0].id : '#/acq', text: `Потрібно ознайомитися з документами: ${at.map(b => esc(b.title)).join('; ')}` });
    const missD = all('Документи').filter(d => needAck(d) && !ackOf(d.id, ME.personId));
    const mi = missD.filter(d => !isND(d)).length, mn = missD.filter(isND).length;
    if (mi && !at.length) out.push({ cls: 'warn', href: '#/docs', text: `Потрібно ознайомитися з документами (робочі, посадові, положення, ДІВ): ${mi}` });
    if (mn) out.push({ cls: 'warn', href: '#/nd', text: `Потрібно ознайомитися з НД: ${mn}` });
    const t = today(), Y = t.slice(0, 4);
    const myPpe = ppeOf(ME.personId).filter(x => x.st.cls !== 'ok');
    if (myPpe.length) out.push({ cls: 'warn', href: '#/ppe', text: `ЗІЗ до заміни або отримання: ${myPpe.map(x => esc(x.item.name)).join(', ')}` });
    const un = ppeIssues(ME.personId).filter(i => !ppeAck(i.id)).length;
    if (un) out.push({ cls: 'warn', href: '#/ppe', text: `Підтвердіть отримання ЗІЗ: ${un} поз.` });
    if (vacsOf(ME.personId, Y).length && !vacAck(ME.personId, Y)) out.push({ cls: 'warn', href: '#/vac', text: `Ознайомтеся з графіком відпусток на ${Y} рік` });
    const next = all('Відпустки').filter(v => v.personId === ME.personId).map(vacRange).filter(([, b]) => b && b >= t).sort()[0];
    if (next && next[0] <= addDays(t, 45)) out.push({ cls: 'info', href: '#/vac', text: next[0] <= t ? `Ви у відпустці до ${uaDate(next[1])}` : `Ваша відпустка: ${uaDate(next[0])}–${uaDate(next[1])} (${vacLen(next[0], next[1])} дн.)` });
  }
  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.cls] - rank[b.cls]);
}

// ═════════ МЕНЮ ═════════
ROUTES.menu = () => {
  const lead = isLead(), vis = isVisitor();
  const tiles = [
    ['#/objects', '🏗️', 'Обʼєкти', true],
    ['#/plan', '🗓️', 'Планування', !vis],
    ['#/protocols', '🧾', 'Протоколи НК', true],
    ['#/staff', '👥', 'Люди', !vis],
    ['#/brief', '🎓', 'Охорона праці й документи', !vis],
    ['#/equip', '🧰', 'Обладнання', !vis],
    ['#/cars', '🚗', 'Техніка й матеріали', !vis],
    ['#/gen', '📄', 'Формування документів', !vis],
    ['#/settings', '⚙️', 'Налаштування', true]
  ];
  return page('Меню', `<div class="tiles">${tiles.filter(t => t[3]).map(t => `<a href="${t[0]}"><span>${t[1]}</span>${t[2]}</a>`).join('')}</div>`);
};

// ═════════ СПОВІЩЕННЯ ═════════
function updateBell() {
  const b = $('#bell'); if (!b) return;
  const n = notifUnread();
  b.hidden = !ME;
  b.querySelector('.bdg').textContent = n ? (n > 99 ? '99+' : String(n)) : '';
  b.classList.toggle('has', !!n);
  b.title = n ? 'Сповіщення: нових ' + n : 'Сповіщення';
}
ACTS.notifs = () => { if (DLG.el && DLG.kind === 'bell') closeDlg(); else openDlg('bell'); };
/** Вміст панелі сповіщень (відкривається дзвіночком угорі). */
function bellBody() {
  const list = notifList();
  const unread = list.filter(x => !x.read).length;
  const top = list.length ? `<div class="row between bell-top"><span class="small ${unread ? '' : 'mute'}">${unread ? 'Непрочитаних: <b>' + unread + '</b>' : 'Усі сповіщення прочитано'}</span>${unread ? '<button type="button" class="btn small primary" data-act="notifread">✓ Позначити всі прочитаними</button>' : ''}</div>` : '';
  return top + (list.length ? list.slice(0, 40).map(x => {
    const k = NOTIF_KIND[x.kind] || ['', ''];
    return `<a class="item notif${x.read ? '' : ' unread'}" href="${esc(x.href || '#/home')}" data-act="notifopen" data-id="${esc(x.id)}">
      <div class="row between"><b>${esc(x.title)}</b>${badge(k[0], k[1])}</div>
      ${x.body ? `<p class="small nbody">${esc(x.body)}</p>` : ''}
      <span class="small mute">${new Date(x.at).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${x.by ? ' · ' + esc(x.by) : ''}</span></a>`;
  }).join('') + (list.length > 40 ? `<p class="small mute">і ще ${list.length - 40}…</p>` : '') : empty('Сповіщень немає')) +
    `<div class="row gap wrap dlg-foot">${list.length ? '<button type="button" class="btn small ghost" data-act="notifclear">Очистити список</button>' : ''}<a class="btn small ghost" href="#/notifs">⚙️ Налаштування сповіщень</a></div>`;
}
const NOTIF_KIND = { task: ['Завдання', 'pri'], news: ['Новина', 'ok'], mat: ['Матеріали', 'warn'] };
// Налаштування сповіщень — блок на вкладці «Загальні» Налаштувань; старе посилання #/notifs відкриває Налаштування на цьому блоці
ROUTES.notifs = () => ROUTES.settings();
function notifSettingsHtml() { return '<div id="notifset"></div>' + pushCard(); }
ACTS.notifopen = d => { notifSave(notifList().map(x => x.id === d.id ? { ...x, read: true } : x)); const x = notifList().find(y => y.id === d.id); go(x && x.href || '#/home'); };
ACTS.notifread = () => { notifSave(notifList().map(x => ({ ...x, read: true }))); render(); };
ACTS.notifclear = async () => { if (!await ask('Видалити всі сповіщення з цього пристрою?', 'Очистити')) return; notifSave([]); render(); };
ACTS.notifpref = d => {
  const k = d.k.replace('np_', '');
  setNotifPrefs({ [k]: k === 'tasks' ? d.v : d.v === '1' });
  pushRefresh(true);
  render();
};
/** Картка «Сповіщення на телефон, коли портал закрито» (Web Push) + налаштування сервера для керівника. */
function pushCard() {
  const url = pushApi(), on = pushOn(), sup = pushSupported();
  const ios = /iPhone|iPad/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let st, btns = '';
  if (MODE !== 'live') { st = '<span class="mute">демо-режим — на робочому порталі тут буде кнопка «Увімкнути»</span>'; }
  else if (!url) { st = '<span class="mute">ще не налаштовано керівником</span>'; }
  else if (!sup) { st = '<span class="bad">' + (ios && !standalone ? 'на iPhone спершу встановіть портал на головний екран: Safari → «Поділитися» → «На початковий екран», і відкрийте портал з іконки' : 'цей браузер не підтримує сповіщення — відкрийте портал у Chrome або встановіть на головний екран') + '</span>'; }
  else if (Notification.permission === 'denied') { st = '<span class="bad">сповіщення заборонено в налаштуваннях телефону/браузера для сайту порталу — дозвольте їх і натисніть «Увімкнути»</span>'; btns = '<button type="button" class="btn small primary" data-act="pushon">📲 Увімкнути</button>'; }
  else if (on) { st = '<span class="ok">увімкнено на цьому пристрої</span>'; btns = '<button type="button" class="btn small ghost" data-act="pushtest">Надіслати тест</button><button type="button" class="btn small ghost" data-act="pushoff">Вимкнути</button>'; }
  else { st = '<span class="mute">вимкнено на цьому пристрої</span>'; btns = '<button type="button" class="btn small primary" data-act="pushon">📲 Увімкнути</button>'; }
  let h = `<div class="f"><span>Стан</span><div class="small">${st}</div><div class="row gap wrap">${btns}</div></div>
    <p class="small mute">Як у месенджерах: телефон покаже сповіщення про нові й змінені завдання, новини та PDF-матеріали, навіть коли портал закрито. Увімкніть на кожному телефоні окремо.</p>`;
  if (isLead() && MODE === 'live' && pushIsCf()) h += `<p class="small mute">Сервер сповіщень — вбудований у портал${(typeof isGs === 'function' && isGs()) ? '' : ' (Cloudflare)'}, налаштовувати нічого не потрібно. Кожен працівник вмикає сповіщення на своєму телефоні кнопкою «Увімкнути».</p>`;
  if (isLead() && MODE === 'live' && !pushIsCf()) {
    h += `<details class="pushadm"${url ? '' : ' open'}><summary class="small"><b>⚙️ Сервер сповіщень (керівник)</b> — ${url ? '<span class="ok">підключено</span>' : '<span class="warn">не підключено</span>'}</summary>
      <ol class="small">
        <li>Відкрийте <b>script.google.com</b> → «Новий проєкт», вставте вміст файлу <b>Push.gs</b> (замість усього тексту) і збережіть.</li>
        <li>«Розгорнути» → «Нове розгортання» → тип «Вебзастосунок»; «Виконувати від імені» — <b>Я</b>; «Хто має доступ» — <b>Усі</b> → «Розгорнути», надайте дозволи.</li>
        <li>Скопіюйте адресу вебзастосунку (закінчується на <b>/exec</b>), вставте нижче й натисніть «Зберегти», потім — «Створити ключі».</li>
      </ol>
      <div class="f"><span>Адреса сервера сповіщень (…/exec)</span><input id="pushurl" type="url" inputmode="url" autocomplete="off" value="${esc(url)}" placeholder="https://script.google.com/macros/s/…/exec"></div>
      <div class="row gap wrap"><button type="button" class="btn small primary" data-act="pushurl">Зберегти</button>${url ? '<button type="button" class="btn small ghost" data-act="pushkeys">🔑 Створити ключі</button><button type="button" class="btn small ghost" data-act="pushinfo">Перевірити сервер</button>' : ''}</div>
    </details>`;
  }
  return card('📲 Сповіщення на телефон, коли портал закрито', h);
}
ACTS.pushon = async () => {
  try { toast('Підключення…'); await pushSubscribe(); toast('Сповіщення на телефон увімкнено'); } catch (e) { toast(String(e.message || e)); }
  render();
};
ACTS.pushoff = async () => { await pushUnsubscribe(); toast('Сповіщення на цьому пристрої вимкнено'); render(); };
ACTS.pushtest = async () => {
  try { const r = await pushCall({ action: 'test' }); toast(r.ok ? 'Тест надіслано — сповіщення має зʼявитися за кілька секунд' : r.error || 'Помилка'); } catch (e) { toast('Сервер сповіщень недоступний: ' + e.message); }
};
ACTS.pushurl = async () => {
  const v = String(($('#pushurl') || {}).value || '').trim();
  if (v && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) return toast('Адреса має бути виду https://script.google.com/macros/s/…/exec');
  if (v && v === String(CFG.api || '').trim()) return toast('Це адреса основного API порталу — потрібна адреса окремого сервера сповіщень (Push.gs)');
  const cur = all('Налаштування').find(x => x.key === 'pushApi');
  await save('Налаштування', cur ? { ...cur, value: v } : { key: 'pushApi', value: v });
  LS.set('pushApi', v || null);
  toast(v ? 'Збережено. Тепер натисніть «Створити ключі»' : 'Сервер сповіщень відключено'); render();
};
ACTS.pushinfo = async () => {
  try { const r = await pushCall({ action: 'info' }); toast(r.ok ? 'Сервер працює (версія ' + r.version + ')' + (r.key ? ', ключі створено' : ' — ключі ще не створено') : r.error || 'Помилка'); } catch (e) { toast('Сервер недоступний: ' + e.message); }
};
ACTS.pushkeys = async () => {
  try {
    const info = await pushCall({ action: 'info' });
    if (!info.ok) return toast(info.error || 'Сервер недоступний');
    let replace = false;
    if (info.key) { if (!await ask('Ключі вже створено. Створити нові? Усім працівникам доведеться заново натиснути «Увімкнути» на своїх телефонах.', 'Створити нові')) return; replace = true; }
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const r = await pushCall({ action: 'setvapid', jwk: { kty: jwk.kty, crv: jwk.crv, d: jwk.d, x: jwk.x, y: jwk.y }, replace });
    toast(r.ok ? 'Ключі створено. Тепер натисніть «📲 Увімкнути»' : r.error || 'Помилка');
    if (r.ok && replace) LS.set('pushOn', null);
  } catch (e) { toast('Не вдалося: ' + e.message); }
  render();
};
ACTS.notifsys = async d => {
  if (d.v === '0') { setNotifPrefs({ sys: false }); toast('Сповіщення на телефоні вимкнено'); return render(); }
  if (!('Notification' in window)) return toast('Браузер не підтримує сповіщення');
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Дозвіл на сповіщення не надано'); return render(); }
  setNotifPrefs({ sys: true }); toast('Сповіщення увімкнено'); render();
};
ACTS.notiftest = async () => {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const o = { body: 'Так виглядатимуть сповіщення про зміни завдань і новини.', icon: 'icons/icon-192.png', badge: 'icons/maskable-192.png', tag: 'vlnk-test', data: { href: '#/notifs' } };
    reg ? await reg.showNotification('🔔 ' + APP_NAME, o) : new Notification('🔔 ' + APP_NAME, o);
  } catch (e) { toast('Не вдалося показати сповіщення: ' + e.message); }
};
/** Приклади для демо-режиму, щоб було видно, як виглядає стрічка. */
function notifDemo() {
  const t = all('Завдання').find(x => x.status === 'в роботі') || all('Завдання')[0];
  const o = t ? get('Обʼєкти', t.objectId) || {} : {};
  const n = all('Новини').slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  const now = Date.now(), L = [];
  if (t) L.push({ id: uid(), kind: 'task', at: now - 20 * 60e3, read: false, by: 'Гончаренко О.В.', title: '✏️ Зміни в завданні: ' + (o.short || '') + ' · ' + brName(t.brigade), body: 'кінець: ' + uaDate(t.dateTo) + ' → ' + uaDate(addDays(t.dateTo || today(), 3)) + '\nплановий обсяг: RT 20 → RT 24', href: '#/object/' + t.objectId });
  if (n) L.push({ id: uid(), kind: 'news', at: now - 3 * 3600e3, read: false, by: n.author || '', title: '📰 ' + n.title, body: String(n.text || '').slice(0, 220), href: '#/news' });
  const t2 = all('Завдання').find(x => x.status === 'заплановано');
  if (t2) { const o2 = get('Обʼєкти', t2.objectId) || {}; L.push({ id: uid(), kind: 'task', at: now - 26 * 3600e3, read: true, by: 'Гончаренко О.В.', title: '🆕 Нове завдання: ' + (o2.short || '') + ' · ' + brName(t2.brigade), body: uaDate(t2.dateFrom) + ' – ' + uaDate(t2.dateTo) + (t2.workType ? ' · ' + t2.workType : ''), href: '#/object/' + t2.objectId }); }
  notifSave(L);
}
// натискання на системне сповіщення — відкрити потрібну сторінку
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data && e.data.type === 'NAV' && e.data.href) { location.hash = e.data.href.replace(/^.*#/, '#'); }
  if (e.data && e.data.type === 'SYNC' && typeof sync === 'function') sync(); // прийшло push-сповіщення — підтягнути зміни
});

// ═════════ НАЛАШТУВАННЯ ═════════
ROUTES.settings = () => {
  let h = card('Профіль', kv([['Імʼя', esc(ME.name)], ['Email', esc(ME.email)], ['Роль', esc(roleName(ME.role))]]) +
    (MODE === 'demo' ? `<div class="f"><span>Роль у демо</span>${seg('demoRole', ROLE_OPTS, ME.role).replace(/data-act="set"/g, 'data-act="demorole"')}</div>` : ''));
  h += card('Синхронізація', kv([
    ['Режим', MODE === 'demo' ? 'демо (без сервера)' : 'робочий'],
    ['Мережа', navigator.onLine ? 'онлайн' : 'офлайн'],
    ['Остання синхронізація', DB.lastSync ? new Date(DB.lastSync).toLocaleString('uk-UA') : '—'],
    ['У черзі на відправку', String(DB.pending) + (DB.upTasks.size ? ' + файлів: ' + DB.upTasks.size : '')],
    ['Помилка', DB.error ? `<span class="bad">${esc(DB.error)}</span>` : '']
  ]) + (MODE === 'live' ? `<div class="row gap"><button class="btn primary" data-act="sync">Синхронізувати зараз</button>${isLead() ? '<button class="btn ghost" data-act="fullsync">Повне оновлення</button>' : ''}</div>` : ''));
  h += notifSettingsHtml();
  if (installPrompt) h += card('Застосунок', `<p>Встановіть портал на телефон — він відкриватиметься як звичайний застосунок і працюватиме без інтернету.</p><button class="btn primary" data-act="install">Встановити на телефон</button>`);
  else h += card('Встановлення на телефон', `<p class="small">Android (Chrome): меню ⋮ → «Додати на головний екран».<br>iPhone (Safari): «Поділитися» → «На екран Додому».</p>`);
  if (isLead()) {
    const keys = [['labName', 'Назва підрозділу'], ['orgName', 'Назва підприємства'], ['headPosition', 'Посада керівника'], ['headName', 'ПІБ керівника (для підписів)'], ['rtNormHours', 'Запасна норма люд-год RT на 1 стик (якщо для діаметра немає норми)'], ['vacDaysDefault', 'Норма щорічної відпустки, календ. днів'], ['baseName', 'Населений пункт бази (для СЗ, напр. «с. Юрівка»)'], ['docsEmail', 'Email для СЗ і відомостей на вахту'], ['lodgingPrice', 'Вартість проживання за замовчуванням, грн/добу']];
    h += card('Параметри лабораторії', form('settings', '', keys.map(([k, l]) => fInp(l, k, setting(k), ['rtNormHours', 'vacDaysDefault', 'lodgingPrice'].includes(k) ? { type: 'number', step: 'any', mode: 'decimal' } : {})).join('')));
  }
  h += card('', `<button class="btn danger wide" data-act="logout">${MODE === 'demo' ? 'Вийти з демо' : 'Вийти'}</button><p class="mute small center">${esc(APP_NAME)} · версія ${VER}</p>${MODE === 'live' ? '<p class="center"><button type="button" class="btn ghost small" data-act="hardupd">⟳ Примусово оновити портал</button></p><p class="mute small center">якщо портал не оновлюється до нової версії; дані й вхід зберігаються</p>' : ''}`);
  return page('Налаштування', h, '#/menu');
};
FORMS.settings = async d => {
  for (const [k, v] of Object.entries(d)) {
    const cur = all('Налаштування').find(x => x.key === k);
    if (cur && String(cur.value) === v) continue;
    await save('Налаштування', cur ? { ...cur, value: v } : { key: k, value: v });
  }
  UI.dirty = false; savedMsg('Параметри збережено'); render();
};
ACTS.demorole = d => {
  // у демо роль «працівник» — Мельник С.І. з бригади 1 (є завдання з наказом), «відвідувач» — без картки
  const as = { 'керівник': ['p1', DEMO_USER.name], 'працівник': ['p3', 'Мельник С.І. (демо)'], 'відвідувач': ['', 'Відповідальний від замовника (демо)'] }[d.v];
  ME.role = d.v; ME.personId = as[0]; ME.name = as[1];
  LS.set('user', JSON.stringify(ME)); UI.draft = {}; go('#/home'); toast('Роль: ' + d.v);
};

/* Портал ВЛНК — завдання, склад бригад, щоденні звіти, моніторинг */
'use strict';

// ═════════ ЗАВДАННЯ НА МІСЯЦЬ ═════════
ROUTES.tasks = () => {
  const m = UI.tmonth || (UI.tmonth = ym(today()));
  const fb = UI.tbrig || 'all';
  const list = all('Завдання').filter(t => t.month === m || ym(t.dateFrom) === m || ym(t.dateTo) === m);
  const view = UI.tview || 'month';
  const inB = t => fb === 'all' || String(t.brigade) === String(fb);
  const nWork = all('Завдання').filter(t => isTaskInWork(t) && inB(t)).length, nPlan = all('Завдання').filter(t => isTaskPlanned(t) && inB(t)).length;
  let h = seg('tview', [['month', 'Завдання на місяць'], ['work', `В роботі · ${nWork}`], ['plan', `Плануються · ${nPlan}`]], view).replace('class="seg"', 'class="seg wrap"');
  h += seg('tbrig', [['all', 'Усі'], ...BRIGADES.map(n => [n, n === 5 ? '5 рез.' : 'Б' + n])], fb);
  if (view !== 'month') return page('Завдання', h + tasksByStatus(view, inB));
  h += monthNav('tmonth', m);
  // завдання, заплановані наперед (створені в попередньому місяці), — окремо, доки не настане їхній місяць
  const ahead = all('Завдання').filter(t => isPendingAhead(t) && (fb === 'all' || String(t.brigade) === String(fb)))
    .sort((a, c) => String(a.month).localeCompare(String(c.month)) || num(a.brigade) - num(c.brigade) || String(a.dateFrom).localeCompare(String(c.dateFrom)));
  if (ahead.length) {
    const byM = {}; ahead.forEach(t => (byM[t.month] = byM[t.month] || []).push(t));
    h += card('Заплановано наперед · ' + ahead.length, `<p class="small mute">Створені в попередньому місяці. З 1-го числа свого місяця автоматично переходять у статус «в роботі» і зʼявляються в картках бригад.</p>` +
      Object.entries(byM).map(([mm, ts]) => `<p class="small"><b>${esc(monthName(mm))}</b></p>` +
        ts.map(t => `<div class="small mute">${brName(t.brigade)}</div>` + taskItem(t)).join('')).join(''));
  }
  for (const n of BRIGADES) {
    if (fb !== 'all' && String(fb) !== String(n)) continue;
    const b = brigadeOf(m, n);
    const mem = brigadeMembers(b);
    const tasks = list.filter(t => String(t.brigade) === String(n) && !isPendingAhead(t)).sort((a, c) => String(a.dateFrom).localeCompare(String(c.dateFrom)));
    // склад бригади — в одному рядку з назвою «Бригада N»; під ним — авто
    const title = brigTitle(n, m);
    const info = b && b.carId ? `<p class="small">${carLink(b.carId, '🚐 ' + esc(carName(b.carId)))}</p>` : '';
    // накази на відрядження — одразу під назвою бригади, перед складом
    // один наказ на всі виїзди бригади за місяць — одразу після напису «Бригада N»
    const ord = tasks.length ? hdrOrder(tasks) : '';
    h += card(title, info + (tasks.length ? tasks.map(taskItem).join('') : empty('Завдань немає')),
      ord + (isLead() ? `<a class="small addlink" href="#/taskform/new/${n}">+ додати</a>` : ''));
  }
  return page('Завдання', h);
};

/** «Бригада N · склад» — склад бригади на місяць одним рядком з назвою. */
function brigTitle(n, m) {
  const mem = brigadeMembers(brigadeOf(m, n));
  return `<b>${brName(n)}</b> <span class="brmem">${mem.length ? '· ' + mem.map(id => esc(shortName(personName(id)))).join(', ') : '· склад не призначено'}</span>`;
}
/** Обʼєкти по бригадах за станом: «в роботі» — виконуються зараз, «плануються» — будуть виконуватись. */
function tasksByStatus(view, inB) {
  const d = today();
  const pick = view === 'work' ? isTaskInWork : isTaskPlanned;
  const tasks = all('Завдання').filter(t => pick(t) && inB(t)).sort((a, c) => String(a.dateFrom).localeCompare(String(c.dateFrom)));
  const hint = view === 'work'
    ? `<p class="small mute">Обʼєкти, на яких бригади працюють зараз (статус «в роботі» або період завдання включає ${uaDate(d)}).</p>`
    : `<p class="small mute">Обʼєкти, роботи на яких заплановані: статус «заплановано», початок пізніше ${uaDate(d)}.</p>`;
  let h = hint;
  let any = false;
  for (const n of BRIGADES) {
    const ts = tasks.filter(t => String(t.brigade) === String(n)); if (!ts.length) continue; any = true;
    const mm = view === 'work' ? ym(d) : (ts[0].month || ym(ts[0].dateFrom));
    const so = splitOrder(tripOrderNo(ts[0]));
    h += card(brigTitle(n, mm) + ` <span class="small mute">(${ts.length})</span>`, ts.map(taskItem).join(''), `<span class="small">${so.no ? `📄 Наказ на вахту № <b>${esc(so.no)}</b>${so.date ? ' від ' + uaDate(so.date) : ''}` : '<span class="warn">наказ на вахту не вказано</span>'}</span>`);
  }
  return h + (any ? '' : empty(view === 'work' ? 'Зараз обʼєктів у роботі немає' : 'Запланованих обʼєктів немає'));
}

/** Наказ у заголовку картки бригади: № наказу + завантажити / на пошту (один на місяць). */
function hdrOrder(tasks) {
  const src = tasks.find(t => hasOrder(t) || DB.upTasks.has(t.id));
  const no = tripOrderNo(tasks[0]);
  let b = `<span class="small"><b>Наказ${no ? ' № ' + esc(no) : ''}</b></span>`;
  if (src && hasOrder(src) && !isVisitor()) {
    b += `<button type="button" class="btn small primary" data-act="orderdl" data-id="${esc(src.id)}">⬇ Завантажити</button>`;
    b += DB.mailQ.has(src.id) ? badge('✉ у черзі', 'warn') : `<button type="button" class="btn small ghost" data-act="ordermail" data-id="${esc(src.id)}">✉ На пошту</button>`;
  } else if (src && DB.upTasks.has(src.id)) b += badge('⏳ очікує відправки', 'warn');
  else if (isLead()) b += `<label class="btn small primary upl">⬆ Завантажити наказ<input type="file" accept="application/pdf,image/*,.doc,.docx" data-upload="${esc(tasks[0].id)}"></label>`;
  else b += '<span class="small mute">ще не завантажено</span>';
  b += attBtn(tasks[0]);
  return `<div class="hdrorder">${b}</div>`;
}

/** Виразні дати завдання: початок і кінець великим шрифтом, тривалість і стан (ще не почалось / триває / завершено). */
function taskDates(t) {
  const a = t.dateFrom || '', b = t.dateTo || t.dateFrom || '', d = today();
  if (!a) return '';
  const days = b ? daysBetween(a, b) + 1 : 1;
  const when = d < a ? `через ${daysBetween(d, a)} дн.` : d > b ? 'завершено' : `триває · ${daysBetween(d, b)} дн. до кінця`;
  const cls = d < a ? 'future' : d > b ? 'past' : 'now';
  return `<div class="tdates ${cls}"><span class="td-d"><small>початок</small><b>${uaDate(a)}</b></span><span class="td-arrow">→</span><span class="td-d"><small>кінець</small><b>${uaDate(b)}</b></span><span class="td-n">${days} дн. · ${when}</span></div>`;
}

function taskItem(t) {
  const o = taskObj(t);
  const status = taskStatus(t);
  const st = { 'заплановано': '', 'в роботі': 'pri', 'виконано': 'ok', 'перенесено': 'warn' }[status] || '';
  const fact = agg(all('Звіти').filter(r => r.taskId === t.id));
  const href = isLead() ? '#/taskform/' + t.id : '#/tobj/' + t.id;
  const plan = planOf(t);
  return `<div class="item"><a class="item-link" href="${href}">
    <div class="row between"><b${o && !isVisitor() && truthy(t.sapReq) ? ' class="sapname"' : ''}>${esc(o ? o.short : taskLabel(t))}</b>${o && !isVisitor() ? sapReqMark(t) : ''}${badge(esc(status), st)}</div>
    ${t.dateFrom ? `<div class="tdrow"><div class="tdmain">${taskDates(t)}${o ? repBtn(t) : ''}</div>${isLead() && o ? objDocsBtn(t) + pmmBtn(t) + matBtn(t) : ''}</div>` : taskDates(t)}
    ${!o && taskExtra(t).settlement ? `<span class="small">📍 ${esc(taskExtra(t).settlement)}</span>` : ''}
    ${objMeta(o)}
    <span class="small mute">${esc(t.workType || '')}${t.requestNo ? (t.workType ? ' · ' : '') + 'заявка № ' + esc(t.requestNo) : ''}${t.orderNo ? ' · наказ № ' + esc(t.orderNo) : ''}</span>
    <span class="small">${methodsOf(t.methods).map(x => badge(esc(x))).join(' ')} ${arr(t.diameters).length ? 'Ø ' + esc(arr(t.diameters).join(', ')) : ''}</span>
    <div class="tivol">${fact.n || Object.keys(plan).length ? `<span class="small mute">${diamPlanHtml(t, fact, plan)}Виконано/план${Object.keys(planByD(t)).length ? ' разом' : ''}: ${donePlanText(fact, plan, t.methods)}${fact.n ? ' · ' + fact.n + ' зв.' : ''}</span>` : '<span></span>'}${!isVisitor() && o ? matBtnHtml(t) : ''}</div>
    ${!o ? '' : (() => { const np = taskProtoCount(t); return np || String(t.dateFrom || '') > today() || t.status === 'перенесено' ? '' : `<div class="noproto">⚠ Немає протоколів за період ${uaDate(t.dateFrom)}${t.dateTo && t.dateTo !== t.dateFrom ? ' – ' + uaDate(t.dateTo) : ''}</div>`; })()}
    ${o ? `<div class="tiprot">${(n => n ? `<span role="button" tabindex="0" class="btn small ghost getproto" data-act="protopick" data-id="${esc(t.id)}" title="Вибрати й завантажити протокол НК по цьому обʼєкту">📥 Отримати<span class="hsm"> протокол</span> (${n})</span>` : '<span class="getproto"></span>')(objProtos(t.objectId).length)}${!isVisitor() ? `<span role="button" tabindex="0" class="btn small btn-pastel" data-act="protoreg" data-id="${esc(t.id)}">⬆ Завантажити протокол</span>` : ''}</div>` : ''}
  </a></div>`;
}

ACTS.protoreg = d => go('#/protocols/' + d.id);
/** Протоколи обʼєкта за період завдання (або привʼязані до завдання). */
const taskProtoCount = t => protoRows().filter(p => p.objectId === t.objectId && (p.taskId === t.id || (String(p.date) >= String(t.dateFrom) && String(p.date) <= String(t.dateTo || t.dateFrom)))).length;
/** Протоколи НК обʼєкта (без PDF-матеріалів і фото звітів), нові — вгорі. */
const objProtos = oid => protoRows().filter(p => p.objectId === oid).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.number).localeCompare(String(a.number), 'uk', { numeric: true }));
/** «📥 Отримати протокол»: вікно з переліком протоколів обʼєкта, фільтр за методом, завантаження / на пошту. */
/** Відмітка «заявку на шляхівку по обʼєкту створено в SAP»: ставить і знімає керівник, решта бачать стан. */
function sapReqMark(t) {
  const on = truthy(t.sapReq), lead = isLead();
  const tip = on ? 'Заявку на шляхівку створено в SAP' + (t.sapReqAt ? ' ' + uaDate(String(t.sapReqAt).slice(0, 10)) : '') + (t.sapReqBy ? ' · ' + t.sapReqBy : '') : 'Заявку на шляхівку в SAP ще не створено';
  return `<span class="sapreq${on ? ' on' : ''}${lead ? '' : ' ro'}"${lead ? ` role="checkbox" tabindex="0" aria-checked="${on}" data-act="sapreq" data-id="${esc(t.id)}"` : ''} title="${esc(tip)}">${on ? '☑' : '☐'} Шляхівка</span>`;
}
ACTS.sapreq = async d => {
  if (!isLead()) return;
  const t = get('Завдання', d.id); if (!t) return;
  const on = !truthy(t.sapReq);
  await save('Завдання', { ...t, sapReq: on, sapReqAt: on ? new Date().toISOString() : '', sapReqBy: on ? (ME.name || '') : '' });
  toast(on ? 'Відмічено: заявку на шляхівку створено в SAP' : 'Відмітку «Шляхівка» знято'); render();
};
ACTS.protopick = d => {
  const t = get('Завдання', d.id); if (!t) return;
  const o = taskObj(t) || {};
  const all0 = objProtos(t.objectId);
  const w = document.createElement('div'); w.className = 'modal';
  let meth = 'all', q = '';
  const methods = [...new Set(all0.map(p => p.method || 'НК'))];
  const draw = () => {
    const list = all0.filter(p => (meth === 'all' || (p.method || 'НК') === meth) && (!q || [p.number, p.method, p.note, uaDate(p.date)].join(' ').toLowerCase().includes(q)));
    w.innerHTML = `<div class="modal-box protopick" role="dialog" aria-modal="true" aria-label="Протоколи обʼєкта">
      <div class="pphead"><b>📥 Протоколи · ${esc(o.short || '')}</b><button type="button" class="btn icon ghost" data-close aria-label="Закрити">✕</button></div>
      ${methods.length > 1 ? `<div class="seg wrap ppseg">${[['all', 'Усі · ' + all0.length], ...methods.map(m => [m, m + ' · ' + all0.filter(p => (p.method || 'НК') === m).length])].map(([v, l]) => `<button type="button" data-m="${esc(v)}" class="${meth === v ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>` : ''}
      ${all0.length > 6 ? `<input type="search" class="ppq" placeholder="Пошук: № протоколу, дата…" value="${esc(q)}">` : ''}
      <div class="pplist">${list.length ? list.map(p => {
        const has = !!(p.file || p.fileId) || DB.upTasks.has(p.id);
        return `<div class="ppitem"><div><b>${esc(p.method || 'НК')}${p.number ? ' № ' + esc(p.number) : ''}</b> <span class="small mute">${uaDate(p.date)}${p.brigade ? ' · ' + esc(brName(p.brigade)) : ''}</span>${p.note ? `<div class="small mute">${esc(p.note)}</div>` : ''}</div>
          <div class="row gap">${has ? `<button type="button" class="btn small primary" data-act="protodl" data-id="${esc(p.id)}">⬇ Завантажити</button><button type="button" class="btn small ghost" data-act="protomail" data-id="${esc(p.id)}">✉</button>` : '<span class="small mute">файл не додано</span>'}</div></div>`;
      }).join('') : '<p class="small mute">Нічого не знайдено</p>'}</div>
      ${!isVisitor() ? `<p class="small"><a href="#/protocols/${esc(t.id)}" data-close>Реєстр протоколів обʼєкта ›</a></p>` : ''}</div>`;
    const inp = w.querySelector('.ppq'); if (inp) { inp.oninput = () => { q = inp.value.trim().toLowerCase(); const pos = inp.selectionStart; draw(); const i2 = w.querySelector('.ppq'); i2.focus(); i2.setSelectionRange(pos, pos); }; }
  };
  w.addEventListener('click', e => {
    if (e.target === w || e.target.closest('[data-close]')) { w.remove(); return; }
    const m = e.target.closest('[data-m]'); if (m) { meth = m.dataset.m; draw(); }
  });
  const esc0 = e => { if (e.key === 'Escape') { w.remove(); document.removeEventListener('keydown', esc0); } };
  document.addEventListener('keydown', esc0);
  draw(); document.body.appendChild(w);
};
/** Кнопка «📎 Матеріали» в картці обʼєкта: PDF-файли, що стосуються виконання робіт на обʼєкті. */
function matBtnHtml(t) {
  const n = objMats(t.objectId).length;
  return `<span role="button" tabindex="0" class="btn small ghost matbtn" data-act="objmat" data-id="${esc(t.id)}" title="PDF-матеріали до робіт на обʼєкті">📎 Матеріали${n ? ' · ' + n : ''}</span>`;
}
ACTS.objmat = d => { UI.matBack = location.hash && !location.hash.startsWith('#/objmat') ? location.hash : (UI.matBack || '#/tasks'); go('#/objmat/' + d.id); };
/** «Назад» з екранів завдання: на картку обʼєкта, якщо прийшли з неї, інакше — fallback. */
function objBack(t, fb) { const p = UI.prevRoute || ''; return t && (p.startsWith('#/object/' + t.objectId) || p.startsWith('#/tobj/' + t.id)) ? p : fb; }
ROUTES.objmat = tid => {
  if (isVisitor()) return denied();
  const t = get('Завдання', tid); if (!t) return notFound();
  const o = taskObj(t) || {};
  const list = objMats(t.objectId);
  const back = objBack(t, UI.matBack || '#/tasks');
  let h = `<div class="note">${esc(o.short || '')}${o.name ? ' · ' + esc(o.name) : ''}<br><span class="small">${brName(t.brigade)} · ${uaDate(t.dateFrom)} – ${uaDate(t.dateTo || t.dateFrom)}</span></div>`;
  h += card('Матеріали до робіт на обʼєкті' + (list.length ? ' · ' + list.length : ''), list.length ? list.map(matItem).join('') : empty('Матеріалів ще немає'));
  const dr = UI.draft['objmat:' + tid] || {};
  h += card('Завантажити PDF', `<form class="form" data-form="objmat" data-id="${esc(tid)}" novalidate>
    ${fInp('Назва документа', 'number', dr.number || '', { req: true, ph: 'напр. Технологічна карта, схема стиків, проєкт' })}
    <div class="grid2">${fInp('Дата', 'date', dr.date || today(), { type: 'date' })}${fInp('Примітка', 'note', dr.note || '', { ph: 'необовʼязково' })}</div>
    <label class="f"><span>Файл PDF *</span><input type="file" name="file" accept="application/pdf,.pdf"><small>До 15 МБ. Зберігається на Google Диску в папці «Протоколи НК / ${esc(o.short || 'обʼєкт')}» і доступний усім працівникам на сторінках «Завдання» і «Планування».</small></label>
    <div class="form-actions"><button type="submit" class="btn primary">⬆ Завантажити</button></div></form>`);
  return page('Матеріали · ' + (o.short || ''), h, back);
};
function matItem(p) {
  const pend = DB.upTasks.has(p.id);
  const canDel = isLead() || (p.authorId && p.authorId === ME.personId) || (p.recordedById && p.recordedById === ME.personId);
  const has = !!(p.file || p.fileId) || pend;
  return `<div class="item"><div class="row between"><b>📄 ${esc(p.number || 'Документ')}</b>${badge('PDF', 'pri')}</div>
    <span class="small mute">${uaDate(p.date)}${p.brigade ? ' · ' + brName(p.brigade) : ''}${p.enteredBy ? ' · завантажив: ' + esc(p.enteredBy) + (p.recordedBy ? ' (від його імені — ' + esc(p.recordedBy) + ')' : '') : ''}${p.note ? ' · ' + esc(p.note) : ''}</span>
    <div class="row gap order">${has ? `<button type="button" class="btn small primary" data-act="protodl" data-id="${esc(p.id)}">⬇ Відкрити / завантажити</button>${DB.mailQ.has(p.id) ? badge('✉ лист у черзі', 'warn') : `<button type="button" class="btn small ghost" data-act="protomail" data-id="${esc(p.id)}">✉ На пошту</button>`}${navigator.canShare ? `<button type="button" class="btn small ghost" data-act="protoshare" data-id="${esc(p.id)}">↗ Поділитися</button>` : ''}` : '<span class="small mute">файл не додано</span>'}
    ${pend ? badge('⏳ відправляється', 'warn') : ''}${canDel ? `<button type="button" class="btn small ghost" data-act="del" data-t="Протоколи" data-id="${esc(p.id)}" data-back="${esc(location.hash)}">Видалити</button>` : ''}</div></div>`;
}
ONCHANGE.objmat = (d, f) => { UI.draft['objmat:' + f.dataset.id] = d; };
FORMS.objmat = async (d, tid, f) => {
  const t = get('Завдання', tid); if (!t) return toast('Завдання не знайдено');
  const file = f.querySelector('input[name=file]').files[0];
  if (!String(d.number || '').trim()) return toast('Вкажіть назву документа');
  if (!file) return toast('Оберіть PDF-файл');
  if (!/pdf/i.test(file.type) && !/\.pdf$/i.test(file.name)) return toast('Потрібен файл PDF');
  delete d.file;
  const row = await save('Протоколи', { method: MAT_METHOD, number: String(d.number).trim(), date: d.date || today(), note: d.note || '', objectId: t.objectId, taskId: t.id, brigade: String(t.brigade || ''), enteredBy: meShort(), authorId: ME.personId || '' });
  try {
    const r = await queueProto(row.id, file);
    toast(r === 'saved' ? 'Файл збережено' : navigator.onLine ? 'Файл відправляється…' : 'Файл збережено на телефоні — відправиться, коли зʼявиться інтернет');
  } catch (e) { toast('Файл не додано: ' + e.message); }
  delete UI.draft['objmat:' + tid]; UI.dirty = false; render();
};
/** Обʼєкт завдання: повна назва, населений пункт, відповідальний від замовника з телефоном. */
function taskObjCard(oid, t) {
  const o = t && t.objectId === oid ? taskObj(t) : get('Обʼєкти', oid); if (!o) return '';
  const ph = respPhone(o);
  return `<div class="card objcard"><div class="row between"><b>${esc(o.short || '')}</b><a class="small" href="#/object/${esc(o.id)}">Картка обʼєкта ›</a></div>
    ${o.name ? `<p class="objfull">${esc(o.name)}</p>` : ''}
    ${kv([['Населений пункт', esc(o.settlement)], ['Відповідальний від замовника', esc(o.contact)], ['Посада', esc(o.contactPos || (objResp(o) || {}).posada || '')],
      ['Табельний № відповідального', esc(respTab(o)) || (o.contact ? '<span class="mute">—</span>' : '')],
      ['Телефон', ph ? `<a class="tel" href="tel:${esc(ph.replace(/[^\d+]/g, ''))}">📞 ${esc(ph)}</a>` : ''],
      ['ТОРО-замовлення', esc(o.soOrder)], ['ТОРО-підзамовлення', esc(o.soSubOrder)], ['№ ICP', esc(o.icp)]])}
    ${t ? `<div class="crew">${taskCrewHtml(t)}</div>${dayPlanTable(t, { compact: true })}` : ''}</div>`;
}
ROUTES.taskform = (id = 'new', brig, kind) => {
  if (!isLead()) return denied();
  const key = 'task:' + id;
  const src = id !== 'new' ? get('Завдання', id) : null;
  if (id !== 'new' && !src) return notFound();
  const m = UI.tmonth || ym(today());
  const d = UI.draft[key] || (src ? { ...src, objectId: src.objectId || NOOBJ } : { month: m, brigade: brig || '1', dateFrom: m + '-01', dateTo: monthEnd(m), status: 'заплановано', methods: kind === 'trip' ? [] : ['RT', 'VT-W'], objectId: kind === 'trip' ? NOOBJ : '' });
  const body =
    `<div class="grid2">${fInp('Місяць', 'month', d.month, { type: 'month', req: true })}
     ${fSel('Бригада', 'brigade', BRIGADES.map(n => [n, brName(n)]), d.brigade, { req: true })}</div>
     <div class="objsearch respwrap"><input type="search" data-objq autocomplete="off" placeholder="🔍 Пошук обʼєкта: назва, ЛВУМГ, населений пункт, ICP…"><div class="respdd objdd" hidden></div></div>
     ${fSel('Обʼєкт', 'objectId', [[NOOBJ, '✈ Відрядження без обʼєкта'], ...objOpts()], d.objectId, { req: true, none: '— оберіть обʼєкт —', re: true })}
     ${taskSiteFields(d)}
     <div class="grid2">${fInp('Початок', 'dateFrom', d.dateFrom, { type: 'date', req: true })}${fInp('Закінчення', 'dateTo', d.dateTo, { type: 'date', req: true })}</div>
     ${fSel('Вид робіт', 'workType', WORK_TYPES, d.workType, { none: '—' })}
     ${fMulti('Методи контролю', 'methods', METHODS, methodsOf(d.methods))}
     ${diamPicker(d)}
     ${planFields(d)}
     <div class="grid2">${fInp('№ заявки НК', 'requestNo', d.requestNo)}${fInp('№ наказу на вахту (відрядження)', 'orderNo', d.orderNo, { hint: 'один наказ на виїзд бригади за місяць; можна «№ від дд.мм.рррр»' })}</div>
     ${fSel('Статус', 'status', TASK_STATUS, d.status)}
     ${fArea('Примітка', 'note', d.note)}`;
  setTimeout(() => updPdTot($('form[data-form=task]')), 0);
  return page(id === 'new' ? 'Нове завдання' : 'Завдання', taskObjCard(d.objectId, src && src.objectId === d.objectId ? src : null) + (src ? card('Наказ на відрядження', orderBlock(src)) : '') + form('task', id, body, src ? { del: { t: 'Завдання', id, back: '#/tasks' } } : {}), '#/tasks');
};
/** «Виконано/план» по кожному діаметру (якщо план розписано по діаметрах). */
function diamPlanHtml(t) {
  const pb = planByD(t); const ds = Object.keys(pb); if (!ds.length) return '';
  const fb = factByD(t);
  return `<span class="dplan">${ds.sort((a, b) => num(b) - num(a)).map(dd => { const p = pb[dd], f = fb[dd] || {}; const ks = MKEYS.filter(k => p[k] || f[k]); return `<span class="dprow"><b>Ø${esc(dd)}:</b> ${ks.map(k => { const ok = p[k] && num(f[k]) >= p[k]; return `<span class="${ok ? 'ok' : ''}">${MSHORT[k]} ${fmtN(num(f[k]))}/${p[k] ? fmtN(p[k]) : '—'} ${MU(k)}</span>`; }).join(' · ')}</span>`; }).join('')}</span>`;
}
/** Плановий обсяг: якщо вибрано діаметри — окремо по кожному діаметру (разом рахується автоматично), інакше — загалом за методами. */
function planFields(d) {
  const ds = arr(d.diameters).map(dKey).filter(Boolean);
  const pb = planByD(d), tot = planOf(d);
  const ms = methodsOf(d.methods).map(m => MKEY[m]).filter(Boolean);
  const keys = MKEYS.filter(k => ms.includes(k) || Object.values(pb).some(x => x[k]) || (!ds.length && tot[k]));
  const show = keys.length ? keys : MKEYS;
  const hint = `<small class="mute">Стики — RT, VT-W, UT-W; дм² — VT-S, UT-S, PT; точки — UTT, HB. Працівник бачить «виконано/заплановано».</small>`;
  if (!ds.length) return `<fieldset class="f"><legend>Плановий обсяг за методами</legend><div class="grid4">${MKEYS.map(k => { const v = d['pl_' + k] !== undefined ? d['pl_' + k] : tot[k]; return fNum(`${MSHORT[k]} <small>${MU(k)}</small>`, 'pl_' + k, v); }).join('')}</div>
    <small class="mute">Виберіть діаметри вище, щоб розписати план по кожному діаметру окремо.</small> ${hint}</fieldset>`;
  // один діаметр і старий план без розбивки — підставити загальний план у цей діаметр
  const legacy = ds.length === 1 && !Object.keys(pb).length ? tot : null;
  const oldTot = !legacy && !Object.keys(pb).length && Object.keys(tot).length ? `<p class="small warn">Зараз план задано загалом: ${MKEYS.filter(k => tot[k]).map(k => MSHORT[k] + ' ' + fmtN(tot[k]) + ' ' + MU(k)).join(' · ')} — розпишіть його по діаметрах — або залиште поля порожніми, і загальний план збережеться.</p>` : '';
  return `<fieldset class="f planbyd"><legend>Плановий обсяг по діаметрах</legend>${oldTot}
    ${ds.map(dd => `<div class="pdrow"><b class="pdd">Ø ${esc(dd)}</b><div class="grid4">${show.map(k => { const f = 'pd_' + dd.replace('.', '_') + '_' + k; const v = d[f] !== undefined ? d[f] : (pb[dd] || legacy || {})[k]; return fNum(`${MSHORT[k]} <small>${MU(k)}</small>`, f, v); }).join('')}</div></div>`).join('')}
    <p class="small pdtot" data-pdtot></p>
    <small class="mute">Показано методи, вибрані в «Методи контролю» (після зміни методів збережіть і відкрийте завдання знову, щоб зʼявились нові поля). Разом за методами рахується автоматично.</small> ${hint}</fieldset>`;
}
function updPdTot(f) {
  const el = f && f.querySelector('[data-pdtot]'); if (!el) return;
  const t = {}; f.querySelectorAll('input[name^="pd_"]').forEach(i => { const k = i.name.split('_').pop(); if (num(i.value)) t[k] = (t[k] || 0) + num(i.value); });
  el.innerHTML = Object.keys(t).length ? '<b>Разом:</b> ' + MKEYS.filter(k => t[k]).map(k => MSHORT[k] + ' ' + fmtN(t[k]) + ' ' + MU(k)).join(' · ') : '';
}
document.addEventListener('input', e => { if (e.target.name && /^pd_/.test(e.target.name)) updPdTot(e.target.form); });
// ── пошук обʼєкта у формі завдання
function objSearch(q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const list = objectsSorted().map(o => ({ o, hay: [o.short, o.name, o.lvumg, o.settlement, o.site, o.icp, o.soOrder, o.soSubOrder, o.diameter, o.status].join(' ').toLowerCase() }));
  const hit = words.length ? list.filter(x => words.every(w => x.hay.includes(w))) : list.filter(x => /в роботі|заплановано/.test(x.o.status || ''));
  return hit.slice(0, 12).map(x => x.o);
}
function objDropdown(inp) {
  const dd = inp.parentElement.querySelector('.objdd'); if (!dd) return;
  const q = inp.value.trim(), res = objSearch(q);
  dd.innerHTML = (res.length ? res.map(o => `<button type="button" class="respopt objopt" data-oid="${esc(o.id)}"><b>${esc(o.short || o.name)}</b><span class="small mute">${esc([o.status, o.lvumg && o.lvumg + ' ЛВУМГ', o.settlement && '📍 ' + o.settlement, o.diameter && 'Ø' + o.diameter].filter(Boolean).join(' · '))}</span></button>`).join('') : '<div class="small mute respnone">Нічого не знайдено</div>') +
    (q ? '' : '<div class="small mute respnone">Показано обʼєкти «в роботі» і «заплановано» — почніть вводити для пошуку серед усіх</div>');
  dd.hidden = false;
}
document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('input[data-objq]')) objDropdown(e.target); });
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('input[data-objq]')) objDropdown(e.target); });
document.addEventListener('pointerdown', e => {
  const opt = e.target.closest && e.target.closest('.objdd .objopt');
  if (opt) {
    e.preventDefault();
    const f = opt.closest('form'), sel = f.querySelector('select[name=objectId]');
    sel.value = opt.dataset.oid; opt.closest('.objdd').hidden = true;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  if (!(e.target.closest && e.target.closest('.objsearch'))) document.querySelectorAll('.objdd').forEach(dd => (dd.hidden = true));
});
document.addEventListener('keydown', e => {
  if (e.target.matches && e.target.matches('input[data-objq]') && e.key === 'Enter') { e.preventDefault(); const first = e.target.parentElement.querySelector('.objdd .objopt'); if (first) first.dispatchEvent(new Event('pointerdown', { bubbles: true })); }
  if (e.target.matches && e.target.matches('input[data-objq]') && e.key === 'Escape') e.target.parentElement.querySelector('.objdd').hidden = true;
});
/** Діаметри обʼєкта: з картки обʼєкта і з попередніх завдань на ньому. */
function objDiams(oid) {
  const o = get('Обʼєкти', oid); if (!o) return [];
  const ds = [...arr(o.diameter), ...all('Завдання').filter(t => t.objectId === oid).flatMap(t => arr(t.diameters))].map(x => String(x).replace(/[^\d.]/g, '')).filter(x => num(x) > 0);
  return [...new Set(ds)].sort((a, b) => num(b) - num(a));
}
/** Вибір діаметрів завдання: діаметри обʼєкта (позначкою), «＋ інший діаметр». */
function diamPicker(d) {
  const sel = arr(d.diameters).map(x => String(x).trim()).filter(Boolean);
  const all0 = [...new Set([...objDiams(d.objectId), ...sel])].sort((a, b) => num(b) - num(a));
  const std = [...new Set(normsList().map(n => String(n.diameter)))];
  const known = new Set(objDiams(d.objectId));
  return `<fieldset class="f diamf"><legend>Діаметри труб, мм</legend>
    ${all0.length ? `<div class="chips">${all0.map(v => `<label class="chip${known.has(v) ? '' : ' newd'}"${known.has(v) ? '' : ' title="Новий діаметр для цього обʼєкта"'}><input type="checkbox" name="diameters[]" value="${esc(v)}"${sel.includes(v) ? ' checked' : ''}><span>Ø ${esc(v)}</span></label>`).join('')}</div>` : '<p class="small mute">Для обʼєкта ще немає діаметрів — додайте нижче.</p>'}
    <div class="row gap diamadd"><input type="number" inputmode="numeric" min="10" max="2000" placeholder="інший діаметр, напр. 159" list="diamstd" data-diamnew><button type="button" class="btn small ghost" data-act="adddiam">＋ Додати</button></div>
    <datalist id="diamstd">${std.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    ${d.objectId && d.objectId !== NOOBJ ? fChk('Зберегти нові діаметри в картці обʼєкта', 'diamToObj', d.diamToObj !== undefined ? d.diamToObj : true) : ''}
    <small class="mute">Позначте діаметри, на яких працюватиме бригада. Можна додати кілька: введіть діаметр і натисніть «＋ Додати» (або Enter).</small></fieldset>`;
}
ACTS.adddiam = (dd, el) => {
  const f = el.closest('form'); const inp = f.querySelector('[data-diamnew]');
  const v = String(inp.value || '').replace(/[^\d.]/g, '');
  if (!(num(v) >= 10 && num(v) <= 2000)) { toast('Вкажіть діаметр від 10 до 2000 мм'); inp.focus(); return; }
  const key = 'task:' + (f.dataset.id || 'new');
  const d = { ...(UI.draft[key] || {}), ...formData(f) };
  const cur = arr(d.diameters).map(String);
  if (!cur.includes(v)) cur.push(v);
  d.diameters = cur; UI.draft[key] = d; UI.dirty = false; render(); UI.dirty = true;
  setTimeout(() => { const i2 = $('form[data-form=task] [data-diamnew]'); if (i2) i2.focus(); }, 0);
};
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-diamnew]')) { e.preventDefault(); const b = e.target.closest('.diamadd').querySelector('[data-act="adddiam"]'); b && b.click(); } });
ONCHANGE.task = (d, field) => {
  const o = get('Обʼєкти', d.objectId);
  if (field === 'objectId') d.diameters = o ? objDiams(o.id).slice(0, 1) : [];
  if (field === 'objectId') { const ps = o ? prevSite(o.id, d.id) : {}; d.contact = ps.contact || ''; d.settlement = ps.settlement || ''; }
};
/** Відповідальний від замовника (пошук за списком) і населений пункт, найближчий до місця робіт (довільно) — зберігаються в картці обʼєкта. */
function taskSiteFields(d) {
  if (d.objectId === NOOBJ) {
    const x = taskExtra(d);
    const trip = d.trip !== undefined ? d.trip : x.trip || '';
    const settlement = d.settlement !== undefined ? d.settlement : x.settlement || '';
    return `<fieldset class="f sitefs"><legend>✈ Відрядження без обʼєкта</legend>
      ${fInp('Мета / місце відрядження', 'trip', trip, { ph: 'напр. навчання в УНТЦ, атестація, отримання обладнання, резерв', hint: 'показується замість назви обʼєкта' })}
      ${fInp('Населений пункт', 'settlement', settlement, { ph: 'напр. м. Київ' })}
      <small class="mute">Обʼєкт можна буде вказати пізніше — відкрийте завдання й оберіть його в полі «Обʼєкт».</small></fieldset>`;
  }
  const o = get('Обʼєкти', d.objectId);
  if (!o) return '';
  const def = taskSite(d) || prevSite(o.id, d.id);
  const contact = d.contact !== undefined ? d.contact : def.contact || '';
  const settlement = d.settlement !== undefined ? d.settlement : def.settlement || '';
  const rp = objResp({ contact });
  return `<fieldset class="f sitefs"><legend>На місці робіт</legend>
    <label class="f respf"><span>Відповідальний від замовника</span>
      <div class="respwrap"><input name="contact" value="${esc(contact)}" autocomplete="off" placeholder="🔍 Почніть вводити прізвище…" data-resp><div class="respdd" hidden></div></div>
      <small>${rp ? `✓ ${esc(rp.posada || 'відповідальний від замовника')}${rp.phone ? ' · 📞 ' + esc(rp.phone) : ''}` : contact ? '<span class="warn">немає у списку «Відповідальні від замовника» — буде збережено як текст</span>' : `оберіть зі списку (${visitors().length}) — <a href="#/personform/new/visitor">додати нового</a>`}</small></label>
    ${fInp('Населений пункт, найближчий до місця робіт', 'settlement', settlement, { ph: 'напр. с. Кривенькове, 3 км від КС', hint: 'у довільній формі' })}
    <small class="mute">Зберігається в цьому завданні; у наступному завданні на «${esc(o.short || '')}» підставиться автоматично.</small></fieldset>`;
}
const respMatches = q => { q = String(q || '').trim().toLowerCase(); const vs = visitors(); return (q ? vs.filter(p => [p.pib, p.posada, p.phone].join(' ').toLowerCase().includes(q)) : vs).sort((a, b) => String(a.pib).localeCompare(String(b.pib), 'uk')).slice(0, 8); };
function respDropdown(inp) {
  const dd = inp.parentElement.querySelector('.respdd'); if (!dd) return;
  const list = respMatches(inp.value);
  dd.innerHTML = list.length ? list.map(p => `<button type="button" class="respopt" data-pib="${esc(p.pib)}"><b>${esc(p.pib)}</b><span class="small mute">${esc([p.posada, p.phone].filter(Boolean).join(' · '))}</span></button>`).join('') : '<div class="small mute respnone">Не знайдено у списку — буде збережено як текст</div>';
  dd.hidden = false;
  const sm = inp.closest('.respf').querySelector('small'), rp = objResp({ contact: inp.value });
  if (sm) sm.innerHTML = rp ? `✓ ${esc(rp.posada || 'відповідальний від замовника')}${rp.phone ? ' · 📞 ' + esc(rp.phone) : ''}` : inp.value.trim() ? '<span class="warn">немає у списку «Відповідальні від замовника» — буде збережено як текст</span>' : `оберіть зі списку (${visitors().length})`;
}
document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('input[data-resp]')) respDropdown(e.target); });
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('input[data-resp]')) respDropdown(e.target); });
document.addEventListener('pointerdown', e => {
  const opt = e.target.closest && e.target.closest('.respopt:not(.objopt)');
  if (opt) { e.preventDefault(); const inp = opt.closest('.respf').querySelector('input[data-resp]'); inp.value = opt.dataset.pib; inp.closest('.respf').querySelector('.respdd').hidden = true; const f = inp.closest('form'); const key = 'task:' + (f.dataset.id || 'new'); UI.draft[key] = { ...(UI.draft[key] || {}), ...formData(f) }; UI.dirty = false; render(); UI.dirty = true; return; }
  if (!(e.target.closest && e.target.closest('.respf'))) document.querySelectorAll('.respdd:not(.objdd)').forEach(dd => (dd.hidden = true));
});
FORMS.task = async (d, id) => {
  if (!need(d, [['month', 'місяць'], ['brigade', 'бригада'], ['objectId', 'обʼєкт або «відрядження без обʼєкта»'], ['dateFrom', 'початок'], ['dateTo', 'закінчення']])) return;
  const tripOnly = d.objectId === NOOBJ;
  if (tripOnly) {
    d.objectId = '';
    const prevX = taskExtra(id !== 'new' ? get('Завдання', id) : null);
    const trip = String(d.trip !== undefined ? d.trip : prevX.trip || '').trim(), settlement = String(d.settlement !== undefined ? d.settlement : prevX.settlement || '').trim();
    d.volumePlan = JSON.stringify({ trip: trip || 'Відрядження', settlement });
    delete d.trip; delete d.settlement; delete d.contact;
  }
  delete d.trip;
  if (d.dateTo < d.dateFrom) return toast('Дата закінчення раніша за початок');
  d.diameters = arr(d.diameters).map(x => String(x).trim()).filter(Boolean).sort((a, b) => num(b) - num(a));
  const toObj = !!d.diamToObj; delete d.diamToObj;
  const ob0 = d.objectId && d.objectId !== NOOBJ ? get('Обʼєкти', d.objectId) : null;
  if (ob0 && toObj) {
    const have = arr(ob0.diameter).map(x => String(x).replace(/[^\d.]/g, '')).filter(Boolean);
    const add = d.diameters.filter(x => !have.includes(x));
    if (add.length) await save('Обʼєкти', { ...ob0, diameter: [...have, ...add].sort((a, b) => num(b) - num(a)).join(', ') });
  }
  const hadTot = MKEYS.some(k => d['pl_' + k] !== undefined);
  const pv = {}; MKEYS.forEach(k => { if (num(d['pl_' + k])) pv[k] = num(d['pl_' + k]); delete d['pl_' + k]; });
  // план по діаметрах (поля pd_<діаметр>_<метод>) → planVol.byD, загальний план = сума
  const byD = {};
  Object.keys(d).forEach(f => { const m = f.match(/^pd_(.+)_([a-z]+)$/); if (!m) return; const dd = m[1].replace('_', '.'); if (num(d[f]) && d.diameters.map(dKey).includes(dKey(dd))) (byD[dKey(dd)] = byD[dKey(dd)] || {})[m[2]] = num(d[f]); delete d[f]; });
  if (Object.keys(byD).length) { MKEYS.forEach(k => { delete pv[k]; const s2 = Object.values(byD).reduce((a, x) => a + num(x[k]), 0); if (s2) pv[k] = s2; }); pv.byD = byD; }
  else if (!hadTot && id !== 'new') Object.assign(pv, planOf(get('Завдання', id))); // план по діаметрах не заповнено — залишити попередній загальний план
  d.planVol = JSON.stringify(pv);
  // відповідальний від замовника і населений пункт — у завданні (поле volumePlan, JSON)
  if (!tripOnly && (d.contact !== undefined || d.settlement !== undefined)) {
    const contact = String(d.contact || '').trim(), settlement = String(d.settlement || '').trim();
    const rp = objResp({ contact });
    const prev = taskSite(id !== 'new' ? get('Завдання', id) : null) || {};
    const same = prev.contact && String(prev.contact).trim() === contact;
    d.volumePlan = contact || settlement ? JSON.stringify({ contact: rp ? rp.pib : contact, contactPos: rp ? rp.posada || '' : same ? prev.contactPos || '' : '', contactPhone: rp ? rp.phone || '' : same ? prev.contactPhone || '' : '', contactTabNo: rp ? rp.tabNo || '' : same ? prev.contactTabNo || '' : '', settlement }) : '';
  }
  delete d.contact; delete d.settlement;
  const src = id !== 'new' ? get('Завдання', id) : {};
  // місяць створення фіксується один раз — за ним визначається «заплановано наперед»
  const createdMonth = id !== 'new' ? taskCreatedYm(src) : ym(today());
  const row = await save('Завдання', { ...src, ...d, createdMonth, id: id !== 'new' ? id : undefined });
  // № наказу — один на всі завдання бригади за місяць
  const no = String(d.orderNo || '').trim();
  if (no) for (const x of tripTasks(row || { ...d })) if (x.id !== (row && row.id) && String(x.orderNo || '').trim() !== no) await save('Завдання', { ...x, orderNo: no });
  delete UI.draft['task:' + id]; UI.tmonth = d.month; UI.dirty = false;
  savedMsg('Завдання збережено'); go('#/tasks');
};

// ═════════ СКЛАД БРИГАД ═════════
ROUTES.brigades = () => {
  const m = UI.bmonth || (UI.bmonth = UI.tmonth || ym(today()));
  const lead = isLead();
  const used = {};
  BRIGADES.forEach(n => brigadeMembers(brigadeOf(m, n)).forEach(id => (used[id] = used[id] || []).push(n)));
  const dup = Object.entries(used).filter(([, v]) => v.length > 1);
  let h = monthNav('bmonth', m);
  if (dup.length) h += `<div class="note warn">Працівник у кількох бригадах: ${dup.map(([id, v]) => esc(shortName(personName(id))) + ' (' + v.join(', ') + ')').join('; ')}</div>`;
  const free = staff().filter(p => p.role !== 'відвідувач' && !used[p.id]);
  if (free.length) h += `<p class="small mute">Не розподілені: ${free.map(p => esc(shortName(p.pib))).join(', ')}</p>`;
  if (lead && Object.keys(used).length) h += `<p class="small"><span class="chiplegend busy">прізвище</span> — уже розподілений до іншої бригади цього місяця</p>`;
  const vac = staff().filter(p => p.role !== 'відвідувач').map(p => ({ p, n: vacDaysIn(p.id, m + '-01', monthEnd(m)).size })).filter(x => x.n);
  if (vac.length) h += `<div class="note">🌴 Відпустки в ${monthName(m)}: ${vac.map(x => { const r = all('Відпустки').filter(v => v.personId === x.p.id).map(v => [v, vacRange(v)]).filter(([, [a, b]]) => a && a <= monthEnd(m) && b >= m + '-01').map(([v, [a, b]]) => uaDate(a).slice(0, 5) + '–' + uaDate(b).slice(0, 5) + (lead ? ` <button type="button" class="btn small ghost" data-act="vacmoved" data-id="${esc(v.id)}" title="Відпустку не погоджено або перенесено — працівник працює">✖ перенесено, працює</button>` : '')).join(', '); return esc(shortName(x.p.pib)) + ' ' + r; }).join('; ')}</div>`;
  { const mv = all('Відпустки').filter(v => vacMoved(v) && !vacRange(v)[0] && v.planFrom && v.planFrom <= monthEnd(m) && (v.planTo || v.planFrom) >= m + '-01');
    if (mv.length) h += `<p class="small mute">Відпустку за графіком перенесено, працюють: ${mv.map(v => esc(shortName(personName(v.personId))) + ' (' + uaDate(v.planFrom).slice(0, 5) + '–' + uaDate(v.planTo || v.planFrom).slice(0, 5) + ')' + (lead ? ` <a href="#/vacform/${esc(v.id)}">✏️</a>` : '')).join(', ')}</p>`; }
  if (lead && !all('Бригади').some(b => b.month === m)) h += `<button class="btn ghost wide" data-act="copybrig">Скопіювати склад з ${monthName(addMonths(m, -1))}</button>`;
  for (const n of BRIGADES) {
    const b = brigadeOf(m, n) || {};
    const mem = brigadeMembers(b);
    if (!lead) {
      h += card(brName(n), mem.length ? `<ul class="plain">${mem.map(id => `<li>${esc(personName(id))}${id === b.leaderId ? ' ' + badge('старший') : ''}${truthy((get('Персонал', id) || {}).isDriver) ? ' 🚐' : ''}</li>`).join('')}</ul>${b.carId ? `<p>Авто: <b>${carLink(b.carId, esc(carName(b.carId)))}</b></p>` : ''}` : empty('Не призначено'));
      continue;
    }
    const key = 'brig:' + m + ':' + n;
    const d = UI.draft[key] || { ...b, members: mem };
    const drivers = arr(d.members).filter(id => { const p = get('Персонал', id); return p && truthy(p.isDriver) && (!d.carId || !arr(p.carAccess).length || arr(p.carAccess).includes(d.carId)); });
    const warn = d.carId && !drivers.length ? `<p class="small warn">У складі немає водія з допуском до цього авто</p>` : '';
    h += card(brName(n), `<form class="form" data-form="brig" data-id="${m}:${n}">
      ${fMulti('Склад', 'members', staff().filter(p => p.role !== 'відвідувач').map(p => [p.id, shortName(p.pib) + (truthy(p.isDriver) ? ' 🚐' : '') + (used[p.id] && used[p.id].some(x => String(x) !== String(n)) ? ' (Б' + used[p.id].filter(x => String(x) !== String(n)).join(',') + ')' : '') + (vacDaysIn(p.id, m + '-01', monthEnd(m)).size ? ' 🌴' + vacDaysIn(p.id, m + '-01', monthEnd(m)).size : ''), used[p.id] && used[p.id].some(x => String(x) !== String(n)) ? 'busy' : '']), d.members)}
      <div class="grid2">${fSel('Старший бригади', 'leaderId', arr(d.members).map(id => [id, shortName(personName(id))]), d.leaderId, { none: '—' })}
      ${fSel('Автомобіль', 'carId', carOpts(), d.carId, { none: 'без авто' })}</div>${warn}
      ${fInp('Примітка', 'note', d.note, { ph: n === 5 ? 'форс-мажор / резерв' : '' })}
      <div class="form-actions"><button class="btn primary" type="submit">Зберегти бригаду ${n}</button></div></form>`);
  }
  return page('Склад бригад', h, '#/plan');
};
FORMS.brig = async (d, id) => {
  const [m, n] = id.split(':');
  const cur = brigadeOf(m, n) || {};
  if (d.leaderId && !d.members.includes(d.leaderId)) d.leaderId = '';
  await save('Бригади', { ...cur, month: m, num: n, members: d.members, leaderId: d.leaderId, carId: d.carId, note: d.note });
  delete UI.draft['brig:' + id]; UI.dirty = false; savedMsg('Бригаду ' + n + ' збережено'); render();
};
ACTS.copybrig = async () => {
  const m = UI.bmonth || ym(today()), p = addMonths(m, -1);
  const src = all('Бригади').filter(b => b.month === p);
  if (!src.length) return toast('У попередньому місяці склад не задано');
  if (all('Бригади').some(b => b.month === m && brigadeMembers(b).length) && !await ask(`Склад бригад на ${monthName(m)} уже задано. Замінити його складом з ${monthName(p)}?`, 'Замінити')) return;
  for (const b of src) { const cur = brigadeOf(m, b.num) || {}; await save('Бригади', { ...cur, month: m, num: b.num, members: arr(b.members), leaderId: b.leaderId, carId: b.carId, note: b.note }); }
  savedMsg('Склад скопійовано'); render();
};

// ═════════ ПЛАНУВАННЯ ═════════
/** Зауваження до складу бригади на місяць: сертифікати (зокрема РБ), водій, авто, відпустки. */
function brigWarnings(m, n, b) {
  const mem = brigadeMembers(b), end = monthEnd(m), out = [];
  for (const id of mem) {
    const nm = shortName(personName(id));
    const cs = all('Сертифікати').filter(c => c.personId === id);
    if (!cs.some(c => (CERT_ALIAS[c.method] || c.method) === 'Радіаційна безпека')) out.push(['bad', `${nm}: немає посвідчення РБ`]);
    // за кожним методом — найсвіжіший сертифікат; попередити, якщо спливає до кінця місяця
    const byM = {};
    cs.forEach(c => { const k = CERT_ALIAS[c.method] || c.method; if (!byM[k] || String(c.validTo) > String(byM[k].validTo)) byM[k] = c; });
    Object.entries(byM).forEach(([k, c]) => {
      if (!c.validTo || c.validTo > end) return;
      const what = k === 'Радіаційна безпека' ? 'посвідчення РБ' : 'сертифікат ' + k;
      out.push([c.validTo < today() ? 'bad' : 'warn', `${nm}: ${what} ${c.validTo < today() ? 'прострочено ' : 'до '}${uaDate(c.validTo)}`]);
    });
    const vr = all('Відпустки').filter(v => v.personId === id).map(vacRange).filter(([a, z]) => a && a <= end && z >= m + '-01');
    if (vr.length) out.push(['info', `🌴 ${nm}: відпустка ${vr.map(([a, z]) => uaDate(a).slice(0, 5) + '–' + uaDate(z).slice(0, 5)).join(', ')}`]);
  }
  if (mem.length && !mem.some(id => truthy((get('Персонал', id) || {}).isDriver))) out.push(['warn', 'у складі немає водія']);
  if (mem.length && !(b && b.carId) && +n !== 5) out.push(['warn', 'не закріплено автомобіль']);
  return out;
}
ROUTES.plan = () => {
  const m = UI.bmonth || (UI.bmonth = ym(today()));
  const lead = isLead(), t = today();
  const nd = num(monthEnd(m).slice(8)), days = Array.from({ length: nd }, (_, i) => m + '-' + z2(i + 1));
  let h = `<p class="small mute">Склад бригад на місяць і розподіл бригад по обʼєктах на вахту з обсягами робіт.</p>` + monthNav('bmonth', m);
  const pb = UI.pbrig || 'all';
  const inP = n => pb === 'all' || String(pb) === String(n);
  h = seg('pbrig', [['all', 'Усі'], ...BRIGADES.map(n => [n, n === 5 ? '5 рез.' : 'Б' + n])], pb).replace('class="seg"', 'class="seg wrap"') + h;
  if (lead) h += `<div class="row gap">${`<button class="btn primary" data-act="newshift" data-n="">+ Нова вахта</button><button class="btn ghost" data-act="newshift" data-n="" data-kind="trip">✈ Відрядження без обʼєкта</button>`}${`<button class="btn ghost" data-act="copybrig">Як у попередньому місяці</button>`}</div>`;
  // ── бригади на місяць
  const used = {};
  BRIGADES.forEach(n => brigadeMembers(brigadeOf(m, n)).forEach(id => (used[id] = used[id] || []).push(n)));
  const dup = Object.entries(used).filter(([, v]) => v.length > 1);
  const free = staff().filter(p => !used[p.id]);
  let bh = dup.length ? `<div class="note warn">Працівник у кількох бригадах: ${dup.map(([id, v]) => esc(shortName(personName(id))) + ' (' + v.join(', ') + ')').join('; ')}</div>` : '';
  bh += '<div class="brgrid">' + BRIGADES.filter(inP).map(n => {
    const b = brigadeOf(m, n), mem = brigadeMembers(b);
    const ws = brigWarnings(m, n, b);
    return `<div class="brcol${+n === 5 ? ' res' : ''}"><div class="row between"><b>${brName(n)}</b>${+n === 5 ? badge('резерв', 'warn') : ''}</div>
      <p class="small mute">${b && b.carId ? carLink(b.carId, '🚐 ' + esc(carName(b.carId))) : '🚐 —'}${b && b.leaderId ? '<br>Старший: ' + esc(shortName(personName(b.leaderId))) : ''}</p>
      <div class="pchips">${mem.length ? mem.map(id => `<span class="pchip${id === (b || {}).leaderId ? ' lead' : ''}">${esc(shortName(personName(id)))}${truthy((get('Персонал', id) || {}).isDriver) ? ' 🚐' : ''}</span>`).join('') : '<span class="small mute">склад не призначено</span>'}</div>
      ${ws.length ? `<div class="brwarn">${ws.map(([c, x]) => `<div class="${c}">${esc(x)}</div>`).join('')}</div>` : ''}
      ${lead ? `<a class="small" href="#/brigades">Змінити склад ›</a>` : ''}</div>`;
  }).join('') + '</div>';
  if (free.length && pb === 'all') bh += `<p class="small mute">Не розподілені: ${free.map(p => esc(shortName(p.pib))).join(', ')}</p>`;
  h += card('Бригади на місяць', bh, '<span class="small mute">працівник — лише в одній бригаді; Бригада 5 — резерв</span>');
  // ── графік вахт
  const tasks = all('Завдання').filter(x => taskStatus(x) !== 'перенесено' && String(x.dateFrom) <= monthEnd(m) && String(x.dateTo || x.dateFrom) >= m + '-01');
  const col = d => num(d.slice(8)) + 1; // +1 — перша колонка з назвою бригади
  let g = `<div class="gantt" style="--nd:${nd}"><div class="gh"></div>` + days.map(d => { const wd = new Date(d + 'T12:00:00').getDay(); return `<div class="gh${wd === 0 || wd === 6 ? ' we' : ''}${d === t ? ' td' : ''}">${num(d.slice(8))}</div>`; }).join('');
  BRIGADES.filter(inP).forEach((n, ri) => {
    const b = brigadeOf(m, n), row = ri + 2;
    g += `<div class="gn" style="grid-row:${row}"><b>${n === 5 ? 'Бригада 5' : 'Бригада ' + n}</b>${b && b.carId ? `<small>${esc(carName(b.carId))}</small>` : ''}</div>`;
    g += `<div class="gbg" style="grid-row:${row};grid-column:2/span ${nd}"></div>`;
    if (t.slice(0, 7) === m) g += `<div class="gtoday" style="grid-row:${row};grid-column:${col(t)}"></div>`;
    // відпустки членів бригади — жовта смужка знизу
    const vd = new Set(); brigadeMembers(b).forEach(id => vacDaysIn(id, m + '-01', monthEnd(m)).forEach(x => vd.add(x)));
    [...vd].forEach(d => { g += `<div class="gvac" style="grid-row:${row};grid-column:${col(d)}" title="відпустка члена бригади"></div>`; });
    tasks.filter(x => String(x.brigade) === String(n)).forEach(x => {
      const a = x.dateFrom < m + '-01' ? m + '-01' : x.dateFrom, z = (x.dateTo || x.dateFrom) > monthEnd(m) ? monthEnd(m) : (x.dateTo || x.dateFrom);
      const done = (x.dateTo || x.dateFrom) < t || taskStatus(x) === 'виконано';
      g += `<a class="gbar${done ? ' done' : ''}" style="grid-row:${row};grid-column:${col(a)}/${col(z) + 1}" href="${lead ? '#/taskform/' : '#/tobj/'}${esc(x.id)}" title="${esc(taskLabel(x))}: ${uaDate(x.dateFrom)}–${uaDate(x.dateTo)}">${esc(taskLabel(x))}</a>`;
    });
  });
  g += '</div>';
  h += card('Графік вахт', `<div class="gwrap">${g}</div><p class="small mute"><span class="lg l1"></span> заплановано / в роботі <span class="lg l2"></span> завершено <span class="lg l3"></span> відпустка члена бригади · натисніть на смугу, щоб відкрити завдання</p>`);
  // ── вахти по бригадах з обсягами
  h += card('Вахти за ' + monthName(m), BRIGADES.filter(inP).map(n => {
    const shs = brigShifts(m, n);
    if (!shs.length && !lead) return '';
    return `<div class="row between brhead"><div>${brigTitle(n, m)}</div>${lead ? `<span class="row gap"><button class="btn small ghost" data-act="newshift" data-n="${n}">+ вахта</button><button class="btn small ghost" data-act="newshift" data-n="${n}" data-kind="trip" title="Відрядження без обʼєкта">✈ без обʼєкта</button></span>` : ''}</div>` +
      (shs.length ? shs.map(s => shiftHead(s, lead) + s.tasks.map(taskItem).join('')).join('') : '<p class="small mute">вахт немає</p>');
  }).join(''));
  return page('Планування', h, '#/menu');
};
/** № наказу на вахту (виїзд бригади): один на всі завдання бригади за місяць, зберігається в полі orderNo завдань. */
function shiftOrder(s) { return splitOrder(tripOrderNo(s.tasks[0])); }
function fmtOrder(no, date) { return String(no || '').trim() + (no && date ? ' від ' + uaDate(date) : ''); }
async function setTripOrder(t, no, date) {
  const v = fmtOrder(no, date); let n = 0;
  for (const x of tripTasks(t)) if (String(x.orderNo || '').trim() !== v) { await save('Завдання', { ...x, orderNo: v }); n++; }
  return n;
}
function shiftOrderLine(s, lead) {
  const key = s.brigade + '|' + s.tasks[0].id, so = shiftOrder(s);
  if (lead && UI.shOrdEdit === key) {
    const dr = UI.draft['shiftorder:' + key] || so;
    return `<form class="form shord" data-form="shiftorder" data-id="${esc(key)}" novalidate><div class="grid2">${fInp('№ наказу на вахту', 'no', dr.no || '', { ph: '7500РХ-26-____', req: true })}${fInp('Дата наказу', 'date', dr.date || '', { type: 'date' })}</div>
      <div class="row gap"><button type="submit" class="btn small primary">Зберегти</button><button type="button" class="btn small ghost" data-act="shordcancel">Скасувати</button></div></form>`;
  }
  const txt = so.no ? `📄 Наказ на вахту № <b>${esc(so.no)}</b>${so.date ? ' від <b>' + uaDate(so.date) + '</b>' : ''}` : '<span class="warn">⚠ № наказу на вахту не вказано</span>';
  return `<div class="small shordline"><span>${txt}</span>${lead ? ` <button type="button" class="btn small ghost" data-act="shordedit" data-id="${esc(key)}">${so.no ? '✏️ Змінити' : '✏️ Вказати наказ'}</button>` : ''}</div>`;
}
ACTS.shordedit = d => { UI.shOrdEdit = d.id; render(); };
ACTS.shordcancel = () => { UI.shOrdEdit = null; UI.dirty = false; render(); };
ONCHANGE.shiftorder = (d, f) => { UI.draft['shiftorder:' + f.dataset.id] = d; };
FORMS.shiftorder = async (d, key) => {
  const t = get('Завдання', key.split('|')[1]); if (!t) return toast('Завдання не знайдено');
  if (!String(d.no || '').trim()) return toast('Вкажіть № наказу');
  const n = await setTripOrder(t, String(d.no).trim(), d.date || '');
  delete UI.draft['shiftorder:' + key]; UI.shOrdEdit = null; UI.dirty = false;
  savedMsg(n ? 'Наказ на вахту збережено' : 'Без змін'); render();
};
/** Заголовок вахти: період, кількість обʼєктів, стан СЗ і відомості, кнопка формування. */
function shiftHead(s, lead) {
  const no = s.objects.length;
  const sd = shiftDoc(s);
  let st;
  if (!sd) st = `<span class="warn">СЗ і відомість не сформовано</span>`;
  else if (sd.exact) st = `<span class="ok">✓ СЗ і відомість сформовано ${esc(fmtDT(sd.doc.sentAt))}</span>${sd.doc.email ? ' · надіслано на ' + esc(sd.doc.email) : ''}${sd.doc.szUrl ? ` · <a href="${esc(sd.doc.szUrl)}" target="_blank" rel="noopener">СЗ ↗</a>` : ''}${sd.doc.vidUrl ? ` · <a href="${esc(sd.doc.vidUrl)}" target="_blank" rel="noopener">відомість ↗</a>` : ''}`;
  else st = `<span class="warn">⚠ сформовано на ${uaDate(sd.doc.dateFrom)} – ${uaDate(sd.doc.dateTo)}, період вахти змінився — сформуйте повторно</span>`;
  return `<div class="shifthead"><div><b>${uaDate(s.from)} – ${uaDate(s.to)}</b> · ${no} ${plural(no, 'обʼєкт', 'обʼєкти', 'обʼєктів')}</div>
    ${shiftOrderLine(s, lead)}
    <div class="small">${st}</div>
    ${lead ? `<a class="btn small ${sd && sd.exact ? 'ghost' : 'primary'}" href="#/shiftdocs/${esc(s.brigade)}/${s.from}/${s.to}">${sd && sd.exact ? 'Сформувати повторно' : 'Сформувати СЗ і відомість'}</a>` : ''}</div>`;
}
// ═════════ ПЛАН РОБІТ ПО ДНЯХ ═════════
const WD_SHORT = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
/** Дні періоду завдання. */
function taskDayList(t) {
  const a = t.dateFrom, z = t.dateTo || t.dateFrom, out = [];
  if (!a) return out;
  for (let d = a; d <= z && out.length < 62; d = addDays(d, 1)) out.push(d);
  return out;
}
/** Методи, які показуємо в плані по днях: методи завдання + ті, що мають план або факт. */
function dayPlanKeys(t, rows, reps) {
  const ks = new Set(methodsOf(t.methods).map(m => MKEY[m]).filter(Boolean));
  Object.keys(planOf(t)).forEach(k => ks.add(k));
  rows.forEach(r => MKEYS.forEach(k => { if (num(r[k])) ks.add(k); }));
  reps.forEach(r => MKEYS.forEach(k => { if (num(r[k])) ks.add(k); }));
  return MKEYS.filter(k => ks.has(k));
}
const dayPlanRows = t => all('ПланДнів').filter(r => r.taskId === t.id);
const taskReps = t => all('Звіти').filter(r => (r.taskId === t.id || (!r.taskId && r.objectId === t.objectId)) && !isSummary(r) && r.date >= t.dateFrom && r.date <= (t.dateTo || t.dateFrom));
/** Таблиця «план / факт по днях» для розгорнутої картки обʼєкта. */
function dayPlanTable(t, o = {}) {
  const days = taskDayList(t); if (!days.length) return '';
  const rows = dayPlanRows(t), reps = taskReps(t);
  const keys = dayPlanKeys(t, rows, reps);
  const byD = Object.fromEntries(rows.map(r => [r.date, r]));
  const td = today();
  const hasPlan = rows.some(r => MKEYS.some(k => num(r[k])) || String(r.note || '').trim());
  if (!hasPlan && o.compact) return `<div class="dayplan"><div class="row between"><b class="small">План робіт по днях</b>${isLead() ? `<a class="small" href="#/dayplan/${esc(t.id)}">Скласти план ›</a>` : ''}</div><p class="small mute">План по днях ще не складено.</p></div>`;
  const tot = Object.fromEntries(keys.map(k => [k, { p: 0, f: 0 }]));
  const body = days.map(d => {
    const r = byD[d] || {}, rs = reps.filter(x => x.date === d);
    const travel = rs.length && rs.every(x => truthy(x.travel));
    const travelWork = !travel && rs.some(x => truthy(x.travelWork));
    const cells = keys.map(k => {
      const p = num(r[k]), f = rs.reduce((a, x) => a + num(x[k]), 0);
      tot[k].p += p; tot[k].f += f;
      const cls = d < td && p ? (f >= p ? 'ok' : 'bad') : '';
      return `<td class="${cls}">${p ? `<b>${fmtN(p)}</b>` : '<span class="mute">—</span>'}${f || (d <= td && p) ? `<small>ф ${fmtN(f)}</small>` : ''}</td>`;
    }).join('');
    const wd = new Date(d + 'T12:00:00').getDay();
    return `<tr class="${d === td ? 'td' : ''}${wd === 0 || wd === 6 ? ' we' : ''}"><th>${uaDate(d).slice(0, 5)}<small>${WD_SHORT[wd]}</small></th>${cells}<td class="dpn">${esc(r.note || '')}${travel ? ' <span class="mute">🚐 дорога</span>' : travelWork ? ' <span class="mute">🚐 переїзд + роботи</span>' : ''}</td></tr>`;
  }).join('');
  const plan = planOf(t);
  const foot = `<tr class="tot"><th>Разом</th>${keys.map(k => `<td><b>${fmtN(tot[k].p)}</b><small>ф ${fmtN(tot[k].f)}${plan[k] ? ' · завд. ' + fmtN(plan[k]) : ''}</small></td>`).join('')}<td></td></tr>`;
  return `<div class="dayplan"><div class="row between"><b class="small">План робіт по днях</b>${isLead() ? `<a class="small" href="#/dayplan/${esc(t.id)}">${hasPlan ? 'Змінити план' : 'Скласти план'} ›</a>` : ''}</div>
    <div class="dpwrap"><table class="dptab"><thead><tr><th>День</th>${keys.map(k => `<th>${esc(MSHORT[k])}<small>${MU(k)}</small></th>`).join('')}<th>Роботи / примітка</th></tr></thead><tbody>${body}${foot}</tbody></table></div>
    <p class="small mute">Жирним — план на день, «ф» — факт зі щоденних звітів. Зелене — виконано, червоне — не виконано (для минулих днів).</p></div>`;
}
ROUTES.dayplan = id => {
  if (!isLead()) return denied();
  const t = get('Завдання', id); if (!t) return notFound();
  const o = taskObj(t) || {};
  const days = taskDayList(t);
  if (!days.length) return page('План по днях', empty('У завдання не вказано дати'), '#/taskform/' + id);
  const rows = dayPlanRows(t), reps = taskReps(t);
  let keys = dayPlanKeys(t, rows, reps);
  if (!keys.length) keys = ['rt', 'vt'];
  const key = 'dayplan:' + id;
  const byD = Object.fromEntries(rows.map(r => [r.date, r]));
  const d = UI.draft[key] || Object.fromEntries(days.flatMap(dd => [...keys.map(k => ['p_' + dd + '_' + k, num((byD[dd] || {})[k]) || '']), ['n_' + dd, (byD[dd] || {}).note || '']]));
  const plan = planOf(t);
  const head = `<p class="small">${esc(o.short || '')} · ${brName(t.brigade)} · ${uaDate(t.dateFrom)} – ${uaDate(t.dateTo)}</p>` +
    (Object.keys(plan).length ? `<p class="small mute">План завдання: ${Object.entries(plan).map(([k, v]) => esc(MSHORT[k]) + ' ' + fmtN(v) + ' ' + MU(k)).join(' · ')}</p>` : '<p class="small mute">У завданні не задано плановий обсяг — впишіть план по днях вручну.</p>') +
    `<div class="row gap">${Object.keys(plan).length ? `<button type="button" class="btn small ghost" data-act="dpdist" data-id="${esc(id)}">Розподілити план завдання рівномірно</button>` : ''}<button type="button" class="btn small ghost" data-act="dpclear" data-id="${esc(id)}">Очистити</button></div>`;
  const grid = `<div class="dpwrap"><table class="dptab edit"><thead><tr><th>День</th>${keys.map(k => `<th>${esc(MSHORT[k])}<small>${MU(k)}</small></th>`).join('')}<th>Роботи / примітка</th></tr></thead><tbody>` +
    days.map(dd => { const wd = new Date(dd + 'T12:00:00').getDay(); return `<tr class="${wd === 0 || wd === 6 ? 'we' : ''}"><th>${uaDate(dd).slice(0, 5)}<small>${WD_SHORT[wd]}</small></th>${keys.map(k => `<td><input type="number" inputmode="decimal" min="0" step="any" name="p_${dd}_${k}" value="${esc(d['p_' + dd + '_' + k] ?? '')}"></td>`).join('')}<td><input type="text" name="n_${dd}" value="${esc(d['n_' + dd] || '')}" placeholder="напр. RT ділянка 1"></td></tr>`; }).join('') +
    `</tbody></table></div><p class="small mute" id="dpsum"></p>`;
  setTimeout(() => updDpSum(id), 0);
  return page('План робіт по днях', card('Обʼєкт', head) + card('План по днях', form('dayplan', id, grid, { submit: 'Зберегти план' })), objBack(t, '#/taskform/' + id));
};
function updDpSum(id) {
  const t = get('Завдання', id), f = $('form[data-form=dayplan]'), el = $('#dpsum'); if (!t || !f || !el) return;
  const d = formData(f), plan = planOf(t), sums = {};
  Object.entries(d).forEach(([n, v]) => { const m = n.match(/^p_\d{4}-\d\d-\d\d_(\w+)$/); if (m) sums[m[1]] = (sums[m[1]] || 0) + num(v); });
  el.innerHTML = 'Разом за планом по днях: ' + Object.entries(sums).map(([k, v]) => `${esc(MSHORT[k])} <b>${fmtN(v)}</b>${plan[k] ? ` <span class="${Math.abs(v - plan[k]) < 0.01 ? 'ok' : 'warn'}">/ ${fmtN(plan[k])}</span>` : ''}`).join(' · ');
}
ONCHANGE.dayplan = (d, f) => { UI.draft['dayplan:' + f.dataset.id] = d; updDpSum(f.dataset.id); };
document.addEventListener('input', e => { const f = e.target.closest && e.target.closest('form[data-form=dayplan]'); if (f) updDpSum(f.dataset.id); });
ACTS.dpdist = d => {
  const t = get('Завдання', d.id); if (!t) return;
  const days = taskDayList(t), plan = planOf(t), f = $('form[data-form=dayplan]');
  const cur = f ? formData(f) : {};
  // день у дорозі (за звітами) не плануємо, якщо такі дні вже відомі
  const reps = taskReps(t);
  const work = days.filter(dd => { const rs = reps.filter(x => x.date === dd); return !(rs.length && rs.every(x => truthy(x.travel))); });
  const n = work.length || days.length, list = work.length ? work : days;
  Object.entries(plan).forEach(([k, T]) => {
    days.forEach(dd => { cur['p_' + dd + '_' + k] = ''; });
    if (MU(k) !== 'дм²') { const base = Math.floor(T / n); let rest = Math.round(T - base * n); list.forEach(dd => { const v = base + (rest > 0 ? 1 : 0); if (rest > 0) rest--; cur['p_' + dd + '_' + k] = v || ''; }); }
    else { const per = Math.round(T / n * 10) / 10; let acc = 0; list.forEach((dd, i) => { const v = i === n - 1 ? Math.round((T - acc) * 10) / 10 : per; acc += v; cur['p_' + dd + '_' + k] = v || ''; }); }
  });
  UI.draft['dayplan:' + d.id] = cur; UI.dirty = true; render();
};
ACTS.dpclear = d => {
  const f = $('form[data-form=dayplan]'); const cur = f ? formData(f) : {};
  Object.keys(cur).forEach(k => { cur[k] = ''; });
  UI.draft['dayplan:' + d.id] = cur; UI.dirty = true; render();
};
FORMS.dayplan = async (d, id) => {
  const t = get('Завдання', id); if (!t) return toast('Завдання не знайдено');
  const days = taskDayList(t), byD = Object.fromEntries(dayPlanRows(t).map(r => [r.date, r]));
  let n = 0;
  for (const dd of days) {
    const row = { ...(byD[dd] || {}), taskId: t.id, objectId: t.objectId, brigade: t.brigade, date: dd, note: String(d['n_' + dd] || '').trim() };
    let any = !!row.note, changed = !byD[dd] ? false : String(byD[dd].note || '') !== row.note;
    MKEYS.forEach(k => { const nm = 'p_' + dd + '_' + k; if (nm in d) { const v = d[nm] === '' ? '' : num(d[nm]); row[k] = v; if (byD[dd] && String(byD[dd][k] ?? '') !== String(v)) changed = true; } if (num(row[k])) any = true; });
    if (!byD[dd] && !any) continue;   // порожній день без запису — не створюємо
    if (byD[dd] && !changed) continue;
    await save('ПланДнів', row); n++;
  }
  delete UI.draft['dayplan:' + id]; UI.dirty = false;
  savedMsg(n ? 'План по днях збережено' : 'Змін немає'); go('#/taskform/' + id);
};
// ═════════ ЗВІТИ ДЛЯ ЗАМОВНИКА ЗА ОБʼЄКТОМ ═════════
/** Останнє формування звітів для завдання (на ці ж дати — exact). */
/** Повна назва ЛВУМГ: у картці зазвичай лише «Подільське». */
const lvumgFull = v => { v = String(v || '').trim(); return v && !/ЛВУМГ|УМГ/i.test(v) ? v + ' ЛВУМГ' : v; };
function objDocOf(t) {
  const ds = all('ЗвітиЗамовнику').filter(d => d.taskId === t.id).sort((x, y) => num(y.sentAt) - num(x.sentAt));
  const exact = ds.find(d => d.dateFrom === t.dateFrom && d.dateTo === (t.dateTo || t.dateFrom));
  return exact ? { doc: exact, exact: true } : ds[0] ? { doc: ds[0], exact: false } : null;
}
/** «Надати звіт» — щоденний звіт по цьому завданню (поки завдання триває). */
function repBtn(t) {
  if (!canReport() || isVisitor() || t.status === 'перенесено') return '';
  const d = today();
  if (!(String(t.dateFrom) <= d && d <= String(t.dateTo || t.dateFrom))) return '';
  const ex = all('Звіти').find(r => r.date === d && String(r.brigade) === String(t.brigade) && r.objectId === t.objectId && !isSummary(r));
  return `<span role="button" tabindex="0" class="btn small ${ex ? 'ghost' : 'primary'} tdbtn tdb-rep repbtn" data-act="taskrep" data-id="${esc(t.id)}" title="${ex ? 'Звіт за сьогодні вже подано — відкрити для змін' : 'Подати щоденний звіт по цьому обʼєкту'}"><i>${ex ? '✓' : '📝'}</i>${ex ? 'Звіт подано' : 'Надати звіт'}</span>`;
}
ACTS.taskrep = d => {
  const t = get('Завдання', d.id); if (!t) return;
  const day = today();
  const ex = all('Звіти').find(r => r.date === day && String(r.brigade) === String(t.brigade) && r.objectId === t.objectId && !isSummary(r));
  if (ex) { toast('Звіт за сьогодні вже подано — відкриваю для змін'); return go(canEditReport(ex) ? '#/reportform/' + ex.id : '#/report/' + ex.id); }
  const me = get('Персонал', ME.personId) || {};
  const r = { date: day, brigade: String(t.brigade), schedule: me.schedule || '8', travel: false };
  fillFromBrigade(r); fillFromTask(r, t);
  if (!r.vol || !r.vol.length) r.vol = [{ d: '' }];
  UI.draft['report:new'] = r; UI.allowNewRep = true;
  go('#/reportform/new');
};
function objDocsBtn(t) {
  const sd = objDocOf(t);
  return `<span role="button" tabindex="0" class="btn small ${sd && sd.exact ? 'ghost' : 'primary'} tdbtn tdb-docs" data-act="objdocs" data-id="${esc(t.id)}" title="Звіт про відрядження, табель перебування, табель машин і механізмів"><i>${sd && sd.exact ? '✓' : '📄'}</i>Табеля для замовника</span>`;
}
ACTS.objdocs = d => go('#/objdocs/' + d.id);
/** Наказ на відрядження бригади на цей період: з самого завдання, інакше — із завдань тієї ж вахти, інакше — за місяць. */
function periodOrder(t) {
  if (String(t.orderNo || '').trim()) return String(t.orderNo).trim();
  const sh = brigShifts(t.month || ym(t.dateFrom), t.brigade).find(s => s.tasks.some(x => x.id === t.id));
  const x = sh && sh.tasks.find(y => String(y.orderNo || '').trim());
  return x ? String(x.orderNo).trim() : tripOrderNo(t);
}
/** «7500-26-2343 від 1.10.2026» → { no: '7500-26-2343', date: '2026-10-01' }. */
function splitOrder(s) {
  s = String(s || '').trim();
  const m = s.match(/^(.*?)[\s,]*від\s*(\d{1,2})\.(\d{1,2})\.(\d{2,4})\s*р?\.?\s*$/i);
  if (!m) return { no: s, date: '' };
  const y = m[4].length === 2 ? '20' + m[4] : m[4];
  return { no: m[1].trim(), date: `${y}-${z2(m[3])}-${z2(m[2])}` };
}
function objDocsData(t) {
  const m = t.month || ym(t.dateFrom), from = t.dateFrom, to = t.dateTo || t.dateFrom;
  const b = brigadeOf(m, t.brigade) || {};
  const days = daysBetween(from, to) + 1;
  const mem = brigadeMembers(b);
  const workers = mem.filter(id => vacDaysIn(id, from, to).size < days);
  const off = mem.filter(id => !workers.includes(id));
  return { m, from, to, b, days, workers, off, car: b.carId ? get('Авто', b.carId) : null };
}
ROUTES.objdocs = id => {
  if (!isLead()) return denied();
  const t = get('Завдання', id); if (!t) return notFound();
  const o = taskObj(t) || {};
  const x = objDocsData(t);
  const sd = objDocOf(t);
  let h = card(`${esc(o.short || '—')} · ${uaDate(x.from)} – ${uaDate(x.to)}`, (o.name ? `<p class="objfull">${esc(o.name)}</p>` : '') + kv([
    ['Період', `${uaDate(x.from)} – ${uaDate(x.to)} · ${x.days} ${plural(x.days, 'день', 'дні', 'днів')}`],
    ['Бригада', esc(brName(t.brigade))],
    ['Замовник', esc([lvumgFull(o.lvumg), o.contact ? `(${[o.contactPos || (objResp(o) || {}).posada || '', o.contact].filter(Boolean).join(' ')})` : ''].filter(Boolean).join(' '))],
    ['Наказ на відрядження бригади', (() => { const so = splitOrder(periodOrder(t)); return so.no ? `№ <b>${esc(so.no)}</b>${so.date ? ' від <b>' + uaDate(so.date) + '</b>' : ''}` : '<span class="warn">не вказано — впишіть нижче або в завданні</span>'; })()],
    ['ТОРО-замовлення', esc(o.soOrder || '—')], ['ТОРО-підзамовлення', esc(o.soSubOrder || '—')], ['№ ICP', esc(o.icp || '—')],
    ['Автомобіль', x.car ? carFull(x.car.id) : '<span class="mute">не закріплено</span>'],
    ['Працівники', x.workers.map(wid => { const p = get('Персонал', wid) || {}; return esc(shortName(p.pib || '—')) + (p.tabNo ? ` <span class="small mute">таб. ${esc(p.tabNo)}</span>` : ''); }).join('<br>') || '<span class="bad">склад бригади не призначено</span>'],
    ['У відпустці весь період', x.off.map(wid => esc(shortName(personName(wid)))).join(', ')]
  ]) + (sd ? `<p class="small mute">${sd.exact ? '✓ Уже сформовано' : '⚠ Формувалось на ' + uaDate(sd.doc.dateFrom) + ' – ' + uaDate(sd.doc.dateTo) + ', дати змінились'}: ${esc(fmtDT(sd.doc.sentAt))}, ${esc(sd.doc.email || '')}${arr(sd.doc.files).map(f => f && f.url ? ` · <a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(String(f.name || '').replace(/ .*$/, '') || 'файл')} ↗</a>` : '').join('')}${resendBtn('ЗвітиЗамовнику', sd.doc)}</p>` : ''));
  const warn = [];
  const noTab = x.workers.filter(wid => !String((get('Персонал', wid) || {}).tabNo || '').trim());
  if (noTab.length) warn.push(`Немає табельного номера: ${noTab.map(wid => `<a href="#/personform/${esc(wid)}">${esc(shortName(personName(wid)))}</a>`).join(', ')} — буде взято з попереднього порталу, якщо там є.`);
  if (!o.soOrder || !o.soSubOrder) warn.push(`Не вказано № ТОРО-замовлення / підзамовлення — у табелях буде «____». <a href="#/objform/${esc(o.id)}">Заповнити в картці обʼєкта</a>`);
  if (!o.contact) warn.push('Не вказано відповідального від замовника — рядок «Перевірив (замовник)» лишиться порожнім.');
  if (!x.car) warn.push('Бригаді не закріплено автомобіль — реєстр машин буде порожнім.');
  else if (!x.car.sapNo) warn.push(`В автомобіля немає SAP (інвентарного) номера. <a href="#/carform/${esc(x.car.id)}">Заповнити</a>`);
  if (ym(x.from) !== ym(x.to)) warn.push('Період переходить на інший місяць — табелі буде заповнено лише за ' + monthName(ym(x.from)) + '.');
  if (warn.length) h += `<div class="note warn">${warn.join('<br>')}</div>`;
  const d = UI.draft['objdocs'] || { rate: setting('travelRate', '600'), hours: setting('machineHours', '8'), orderNo: splitOrder(periodOrder(t)).no, orderDate: splitOrder(periodOrder(t)).date, travelFirst: true, travelLast: false, email: setting('docsEmail', ''), remember: true };
  h += card('Підтвердження формування', form('objdocs', id,
    `<div class="grid2">${fInp('№ наказу на відрядження', 'orderNo', d.orderNo, { ph: '7500РХ-26-____', hint: 'наказ на бригаду на цей період' })}${fInp('Дата наказу', 'orderDate', d.orderDate, { type: 'date', hint: 'порожньо — «__.__.____»' })}</div>` +
    `<div class="grid2">${fNum('Пересувний, грн за добу (на 1 особу)', 'rate', d.rate, { ph: '600' })}${fNum('Машино-годин на день (реєстр машин)', 'hours', d.hours, { ph: '8' })}</div>` +
    fChk('Перший день — у дорозі (Д у табелі, П у реєстрі машин)', 'travelFirst', d.travelFirst) +
    fChk('Останній день — у дорозі', 'travelLast', d.travelLast) +
    `<input type="hidden" name="_mode" value="mail">` + emailField('Email, на який надіслати звіти', d.email) +
    fChk('Запамʼятати email, ставку пересувних і машино-години', 'remember', d.remember) +
    `<p class="small mute">Буде сформовано 3 документи за шаблонами попереднього порталу: звіт про виконання завдання з пересувним характером робіт, табель перебування працівників і реєстр машин і механізмів. ${docsWhere('Звіти для замовника', x.from)}</p>`,
    { submit: docsLocal() ? '✉ Сформувати й надіслати' : 'Сформувати й надіслати', extra: docsLocal() ? '<button type="button" class="btn ghost" data-act="docdl">⬇ Сформувати й завантажити</button>' : '' }));
  return page('Табеля для замовника', h, objBack(t, '#/plan'));
};
ONCHANGE.objdocs = d => { UI.draft['objdocs'] = d; };
FORMS.objdocs = async (d, id) => {
  const t = get('Завдання', id); if (!t) return toast('Завдання не знайдено');
  const o = taskObj(t) || {};
  const x = objDocsData(t);
  // «⬇ Сформувати й завантажити» — лише на пристрій; «✉ Сформувати й надіслати» — лише на пошту (обидва зберігають файли в порталі)
  const dl = docsLocal() && d._mode === 'download';
  { const fm = document.querySelector('form[data-form="objdocs"] input[name="_mode"]'); if (fm) fm.value = 'mail'; }
  const email = dl ? '' : normEmails(d.email);
  if (!dl && !email) return toast('Вкажіть коректний email (кілька адрес — через кому)');
  if (!x.workers.length) return toast('У бригади немає працівників на цей період');
  if (d.remember && email) await rememberEmail(email);
  if (d.remember) for (const [k, v] of [ ['travelRate', String(num(d.rate))], ['machineHours', String(num(d.hours))]]) { const cur = all('Налаштування').find(r => r.key === k); if (!cur || String(cur.value) !== v) await save('Налаштування', cur ? { ...cur, value: v } : { key: k, value: v }); }
  const docs = {
    taskId: t.id, brigade: t.brigade, from: x.from, to: x.to, orderNo: String(d.orderNo || '').trim(), orderDate: d.orderDate || '',
    rate: num(d.rate), hours: num(d.hours), travelFirst: !!d.travelFirst, travelLast: !!d.travelLast, email, download: dl,
    object: { id: o.id, short: o.short || '', name: o.name || o.short || '', lvumg: lvumgFull(o.lvumg), contact: o.contact || '', contactPos: o.contactPos || (objResp(o) || {}).posada || '', soOrder: o.soOrder || '', soSubOrder: o.soSubOrder || '' },
    car: x.car ? { name: x.car.name || '', plate: x.car.plate || '', sapNo: x.car.sapNo || '' } : null,
    workers: x.workers.map(wid => { const p = get('Персонал', wid) || {}; return { id: wid, pib: p.pib || '', posada: p.posada || '', tabNo: p.tabNo || '' }; })
  };
  if (MODE === 'demo') {
    await save('ЗвітиЗамовнику', { taskId: t.id, objectId: o.id, brigade: t.brigade, dateFrom: x.from, dateTo: x.to, workers: JSON.stringify(x.workers), email, files: '[]', authorId: ME.personId || '', sentAt: Date.now() });
    delete UI.draft['objdocs']; UI.dirty = false;
    const tag = `${o.short} ${uaDate(x.from)}-${uaDate(x.to)}`;
    await ask(`ДЕМО: у робочій версії буде сформовано 3 файли xlsx і надіслано на ${email}:\n\n📎 Звіт про відрядження ${tag}.xlsx\n📎 Табель перебування ${tag}.xlsx\n📎 Табель машин і механізмів ${tag}.xlsx\n\nПрацівників: ${x.workers.length}, ${x.days} ${plural(x.days, 'день', 'дні', 'днів')}${docs.rate ? `, пересувні ${fmtN(docs.rate * x.days * x.workers.length)} грн` : ''}`, 'Зрозуміло', 'Закрити');
    return go('#/plan');
  }
  if (!navigator.onLine) return toast('Потрібен інтернет');
  toast('Формую звіти…');
  const res = await api({ action: 'genobjdocs', docs }, 180000).catch(e => ({ ok: false, error: e.name === 'AbortError' ? 'сервер не відповів вчасно' : e.message }));
  if (!res.ok) return toast('Не вдалося сформувати: ' + (res.error === 'Невідома дія' ? 'оновіть серверну частину порталу' : res.error));
  await applyLocal('ЗвітиЗамовнику', res.row);
  for (const r of res.tabNos || []) { const p = get('Персонал', r.id); if (p) await applyLocal('Персонал', { ...p, tabNo: r.tabNo }); }
  delete UI.draft['objdocs']; UI.dirty = false;
  savedMsg(res.local ? genDoneMsg(res) : 'Звіти сформовано й надіслано на ' + email); history.back();
};
// ═════════ EMAIL ДЛЯ НАДСИЛАННЯ ДОКУМЕНТІВ ═════════
/** «a@x.ua; b@y.ua» → «a@x.ua, b@y.ua»; порожньо, якщо хоч одна адреса некоректна. */
function normEmails(v) {
  const a = String(v || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  if (!a.length || a.some(x => !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(x))) return '';
  return [...new Set(a)].join(', ');
}
/** Нещодавні адреси (останні 8) + власна пошта — для підказки у полі email. */
function recentEmails() {
  let a = []; try { a = JSON.parse(setting('docsEmails', '[]')) || []; } catch (e) { a = []; }
  const me = (get('Персонал', ME.personId) || {});
  return [...new Set([setting('docsEmail', ''), ...a, me.email, me.emailCorp, ME.email].map(x => String(x || '').trim()).filter(Boolean))].slice(0, 10);
}
async function rememberEmail(email) {
  const set = async (k, v) => { const cur = all('Налаштування').find(r => r.key === k); if (!cur || String(cur.value) !== v) await save('Налаштування', cur ? { ...cur, value: v } : { key: k, value: v }); };
  let a = []; try { a = JSON.parse(setting('docsEmails', '[]')) || []; } catch (e) { a = []; }
  const list = [...new Set([...email.split(/,\s*/), ...a])].slice(0, 8);
  await set('docsEmail', email); await set('docsEmails', JSON.stringify(list));
}
/** Поле email: можна змінити адресу, вибрати з нещодавніх або вписати кілька через кому. */
function emailField(label, value) {
  const rec = recentEmails();
  const opt = typeof docsLocal === 'function' && docsLocal();
  return `<label class="f"><span>${opt ? label + ' (для «✉ Надіслати»)' : label + ' *'}</span><input name="email" type="text" inputmode="email" autocomplete="off" value="${esc(value || '')}" placeholder="name@example.com" list="emailrec"${opt ? '' : ' required'}>
    <small>Адресу можна змінити; кілька адрес — через кому.${rec.length > 1 ? ' Нещодавні:' : ''}</small></label>
    <datalist id="emailrec">${rec.map(e => `<option value="${esc(e)}">`).join('')}</datalist>
    ${rec.length > 1 ? `<div class="chips emailchips">${rec.map(e => `<button type="button" class="chip" data-act="pickemail" data-v="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : ''}`;
}
ACTS.pickemail = (d, el) => {
  const f = (el && el.closest ? el.closest('form') : null) || document.querySelector('form[data-form] input[name=email]').form;
  const inp = f.querySelector('input[name=email]'); if (!inp) return;
  inp.value = d.v; UI.dirty = true; inp.focus();
};
/** Кнопка «надіслати ще раз / на іншу адресу» для вже сформованих документів. */
const resendBtn = (t, doc) => doc && doc.id && isLead() ? ` <a class="btn small ghost" href="#/resend/${encodeURIComponent(t)}/${esc(doc.id)}">✉ Надіслати на іншу адресу</a>` : '';
const RESEND_KIND = { 'ЗвітиЗамовнику': 'Табеля для замовника', 'СписанняПММ': 'Списання ПММ', 'ВимогиМатеріалів': 'Вимоги на матеріали', 'ДокументиВахт': 'СЗ і відомість проживання' };
const resendFiles = doc => doc.szUrl || doc.vidUrl || doc.szFileId ? [{ name: 'СЗ пересувний', url: doc.szUrl }, { name: 'Відомість проживання', url: doc.vidUrl }] : arr(doc.files);
ROUTES.resend = (t, id) => {
  if (!isLead()) return denied();
  const doc = get(t, id); if (!doc || !RESEND_KIND[t]) return notFound();
  const what = doc.objectId ? objShort(doc.objectId) : doc.brigade ? brName(doc.brigade) : '';
  const files = resendFiles(doc);
  let h = card(`${esc(RESEND_KIND[t])} · ${esc(what)}`, kv([
    ['Період', `${uaDate(doc.dateFrom)} – ${uaDate(doc.dateTo)}`],
    ['Сформовано', esc(fmtDT(doc.sentAt))], ['Надсилалось на', esc(doc.email || '—')],
    ['Файли', files.map(f => f && f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name || 'файл')} ↗</a>` : esc((f && f.name) || '')).join('<br>') || '—']
  ]));
  h += card('Надіслати повторно', form('resend', t + '|' + id,
    emailField('Email, на який надіслати', (UI.draft['resend'] || {}).email || '') +
    fChk('Запамʼятати email', 'remember', true) +
    '<p class="small mute">Буде надіслано вже сформовані файли (без повторного формування).</p>', { submit: 'Надіслати' }));
  return page('Надіслати документи', h, '#/plan');
};
FORMS.resend = async (d, key) => {
  const [t, id] = key.split('|');
  const doc = get(t, id); if (!doc) return toast('Документ не знайдено');
  const email = normEmails(d.email);
  if (!email) return toast('Вкажіть коректний email (кілька адрес — через кому)');
  if (d.remember) await rememberEmail(email);
  if (MODE === 'demo') {
    UI.dirty = false;
    await ask(`ДЕМО: у робочій версії вже сформовані документи «${RESEND_KIND[t]}» буде надіслано на ${email}.`, 'Зрозуміло', 'Закрити');
    return dlgDone();
  }
  if (!navigator.onLine) return toast('Потрібен інтернет');
  toast('Надсилаю…');
  const res = await api({ action: 'resenddocs', table: t, id, email }, 120000).catch(e => ({ ok: false, error: e.message }));
  if (!res.ok) return toast('Не надіслано: ' + (res.error === 'Невідома дія' ? 'оновіть серверну частину порталу' : res.error));
  UI.dirty = false; savedMsg('Документи надіслано на ' + email); dlgDone();
};
// ═════════ СПИСАННЯ МАТЕРІАЛІВ (вимоги на рентгенплівку і реактиви) ═════════
const MALE_A = ['Микола', 'Ілля', 'Кузьма', 'Фома', 'Сава', 'Лука', 'Хома', 'Никита', 'Мина'];
/** Родовий відмінок «Імʼя ПРІЗВИЩЕ»: «Руслан ГОНЧАРУК» → «Руслана ГОНЧАРУКА», «Юлія ІГНАТЕНКО» → «Юлії ІГНАТЕНКО». */
function genitiveName(s) {
  const a = String(s || '').trim().split(/\s+/); if (a.length < 2) return String(s || '').trim();
  const [nm, sur] = a, fem = /[ая]$/i.test(nm) && !MALE_A.includes(nm);
  let n;
  if (/ія$/.test(nm)) n = nm.slice(0, -1) + 'ї';
  else if (/я$/.test(nm)) n = nm.slice(0, -1) + 'і';
  else if (/а$/.test(nm)) n = nm.slice(0, -1) + 'и';
  else if (/[йь]$/.test(nm)) n = nm.slice(0, -1) + 'я';
  else if (/о$/.test(nm)) n = nm.slice(0, -1) + 'а';
  else n = nm + 'а';
  const l = sur.toLowerCase();
  let g;
  if (fem) g = /((ськ|цьк|зьк)|(ов|ев|єв|ін|ин|їн))а$/.test(l) ? l.slice(0, -1) + 'ої' : /ая$/.test(l) ? l.slice(0, -2) + 'ої' : l;
  else if (/ко$/.test(l)) g = l.slice(0, -1) + 'а';
  else if (/ий$/.test(l)) g = l.slice(0, -2) + 'ого';
  else if (/ій$/.test(l)) g = l.slice(0, -2) + 'ія';
  else if (/[йь]$/.test(l)) g = l.slice(0, -1) + 'я';
  else if (/а$/.test(l)) g = l.slice(0, -1) + 'и';
  else if (/я$/.test(l)) g = l.slice(0, -1) + 'і';
  else if (/[еиіоуюєї]$/.test(l)) g = l;
  else g = l + 'а';
  g = sur === sur.toUpperCase() ? g.toUpperCase() : g[0].toUpperCase() + g.slice(1);
  return n + ' ' + g + (a.length > 2 ? ' ' + a.slice(2).join(' ') : '');
}
const lcFirst = s => { s = String(s || '').trim(); return s ? s[0].toLowerCase() + s.slice(1) : ''; };
function matDocOf(t) {
  const ds = all('ВимогиМатеріалів').filter(d => d.taskId === t.id).sort((x, y) => num(y.sentAt) - num(x.sentAt));
  const exact = ds.find(d => d.dateFrom === t.dateFrom && d.dateTo === (t.dateTo || t.dateFrom));
  return exact ? { doc: exact, exact: true } : ds[0] ? { doc: ds[0], exact: false } : null;
}
/** Витрата рентгенплівки, проявника і фіксажу за звітами обʼєкта в період завдання. */
function matData(t) {
  const from = t.dateFrom, to = t.dateTo || t.dateFrom;
  const reps = all('Звіти').filter(r => r.objectId === t.objectId && r.date >= from && r.date <= to && !truthy(r.travel));
  const sum = k => Math.round(reps.reduce((a, r) => a + repMat(r, k), 0) * 1000) / 1000;
  const work = reps.map(r => r.date).sort();
  const lastDay = work.length ? work[work.length - 1] : to;
  return { from, to, reps, film: sum('film'), dev: sum('dev'), fix: sum('fix'), lastDay, docDate: addDays(lastDay, 1) };
}
function matBtn(t) {
  const x = matData(t);
  if (!(x.film > 0)) return `<span class="btn small ghost tdbtn tdb-mat disabled" aria-disabled="true" title="На обʼєкті в цей період не використовувалась рентгенплівка"><i>🧾</i>Списання матеріалів</span>`;
  const sd = matDocOf(t);
  return `<span role="button" tabindex="0" class="btn small ${sd && sd.exact ? 'ghost' : 'primary'} tdbtn tdb-mat" data-act="matreq" data-id="${esc(t.id)}" title="Вимоги на списання рентгенплівки і реактивів"><i>${sd && sd.exact ? '✓' : '🧾'}</i>Списання матеріалів</span>`;
}
ACTS.matreq = d => go('#/matreq/' + d.id);
/** Одержувач / «Зі складу … в підзвіт» / «Отримав» — відповідальний від замовника. */
function matRecipient(o) {
  const pos = lcFirst(o.contactPos || (objResp(o) || {}).posada || '');
  const nm = o.contact ? nameSur(o.contact) : '';
  return { pos, name: nm, recipient: [pos, nm].filter(Boolean).join(' '), recipientGen: genitiveName(nm),
    recipientSign: pos && nm ? pos + ' '.repeat(Math.max(3, 66 - pos.length - nm.length)) + nm : (pos || nm) };
}
const xDateWordsUA = s => s ? `${Number(s.slice(8, 10))} ${MONTHS_GEN[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)} р.` : '';
ROUTES.matreq = id => {
  if (!isLead()) return denied();
  const t = get('Завдання', id); if (!t) return notFound();
  const o = taskObj(t) || {};
  const x = matData(t), r = matRecipient(o), sd = matDocOf(t);
  let h = card(`${esc(o.short || '—')} · ${uaDate(x.from)} – ${uaDate(x.to)}`, (o.name ? `<p class="objfull">${esc(o.name)}</p>` : '') + kv([
    ['Дата вимог', `Від <b>${esc(xDateWordsUA(x.docDate))}</b> <span class="small mute">наступний день після останнього дня робіт (${uaDate(x.lastDay)})</span>`],
    ['Одержувач / Отримав', r.recipient ? esc(r.recipient) : '<span class="warn">не вказано відповідального від замовника</span>'],
    ['Плівка рентгенівська, дм²', `<b>${fmtN3(x.film)}</b>`],
    ['Проявник, л (затребувано)', fmtN3(x.dev)], ['Фіксаж, л (затребувано)', fmtN3(x.fix)],
    ['ICP / ТОРО', o.icp ? 'ICP <b>' + esc(o.icp) + '</b>' : o.soSubOrder ? 'ТОРО-підзамовлення <b>' + esc(o.soSubOrder) + '</b> <span class="small mute">ICP не вказано</span>' : '<span class="warn">немає ні ICP, ні ТОРО-підзамовлення</span>'],
    ['Звітів за період', String(x.reps.length)]
  ]) + (sd ? `<p class="small mute">${sd.exact ? '✓ Уже сформовано' : '⚠ Формувалось на ' + uaDate(sd.doc.dateFrom) + ' – ' + uaDate(sd.doc.dateTo) + ', дати змінились'}: ${esc(fmtDT(sd.doc.sentAt))}, ${esc(sd.doc.email || '')}${arr(sd.doc.files).map(f => f && f.url ? ` · <a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(/плівка/.test(f.name) ? 'плівка' : 'реактиви')} ↗</a>` : '').join('')}${resendBtn('ВимогиМатеріалів', sd.doc)}</p>` : ''));
  if (!(x.film > 0)) return page('Списання матеріалів', h + `<div class="note warn">У щоденних звітах по цьому обʼєкту за ${uaDate(x.from)} – ${uaDate(x.to)} немає витрати рентгенплівки — вимоги не формуються.</div>`, '#/plan');
  const warn = [];
  if (!o.contact) warn.push(`Не вказано відповідального від замовника. <a href="#/taskform/${esc(t.id)}">Вказати в завданні</a>`);
  if (!o.icp && !o.soSubOrder) warn.push(`Немає № ICP і ТОРО-підзамовлення. <a href="#/objform/${esc(o.id)}">Заповнити</a>`);
  if (warn.length) h += `<div class="note warn">${warn.join('<br>')}</div>`;
  const d = UI.draft['matreq'] || { recipientGen: r.recipientGen, email: setting('docsEmail', ''), remember: true };
  h += card('Підтвердження формування', form('matreq', id,
    fInp('«Зі складу 1010 в підзвіт Z110» — кого (родовий відмінок)', 'recipientGen', d.recipientGen, { hint: 'перевірте відмінок, напр. «Руслана ГОНЧАРУКА»' }) +
    `<input type="hidden" name="_mode" value="mail">` + emailField('Email, на який надіслати вимоги', d.email) +
    fChk('Запамʼятати email', 'remember', d.remember) +
    `<p class="small mute">Буде сформовано 2 вимоги (docx, А4 книжкова) за шаблонами: на плівку рентгенівську і на реактиви (проявник, фіксаж — у стовпці «Затребувано»). ${docsWhere('Вимоги на матеріали', x.from)}</p>`,
    { submit: docsLocal() ? '✉ Сформувати й надіслати' : 'Сформувати й надіслати', extra: docsLocal() ? '<button type="button" class="btn ghost" data-act="docdl">⬇ Сформувати й завантажити</button>' : '' }));
  return page('Списання матеріалів', h, objBack(t, '#/plan'));
};
ONCHANGE.matreq = d => { UI.draft['matreq'] = d; };
FORMS.matreq = async (d, id) => {
  const t = get('Завдання', id); if (!t) return toast('Завдання не знайдено');
  const o = taskObj(t) || {};
  const x = matData(t), r = matRecipient(o);
  if (!(x.film > 0)) return toast('Рентгенплівка не використовувалась');
  // «⬇ Сформувати й завантажити» — лише на пристрій; «✉ Сформувати й надіслати» — лише на пошту (обидва зберігають файли в порталі)
  const dl = docsLocal() && d._mode === 'download';
  { const fm = document.querySelector('form[data-form="matreq"] input[name="_mode"]'); if (fm) fm.value = 'mail'; }
  const email = dl ? '' : normEmails(d.email);
  if (!dl && !email) return toast('Вкажіть коректний email (кілька адрес — через кому)');
  if (d.remember && email) await rememberEmail(email);
  const mat = {
    taskId: t.id, from: x.from, to: x.to, docDate: x.docDate, email, download: dl, film: x.film, dev: x.dev, fix: x.fix,
    recipient: r.recipient, recipientGen: String(d.recipientGen || r.recipientGen).trim(), recipientSign: r.recipientSign,
    object: { id: o.id, short: o.short || '', name: o.name || o.short || '', icp: o.icp || '', soSubOrder: o.soSubOrder || '' }
  };
  if (MODE === 'demo') {
    await save('ВимогиМатеріалів', { taskId: t.id, objectId: o.id, dateFrom: x.from, dateTo: x.to, film: x.film, dev: x.dev, fix: x.fix, email, files: '[]', authorId: ME.personId || '', sentAt: Date.now() });
    delete UI.draft['matreq']; UI.dirty = false;
    await ask(`ДЕМО: у робочій версії буде сформовано й надіслано на ${email}:\n\n📎 Вимога рентгенплівка — ${fmtN3(x.film)} дм²\n📎 Вимога реактиви — проявник ${fmtN3(x.dev)} л, фіксаж ${fmtN3(x.fix)} л\n\nВід ${xDateWordsUA(x.docDate)}, одержувач: ${r.recipient || '—'}, в підзвіт ${mat.recipientGen || '—'}`, 'Зрозуміло', 'Закрити');
    return go('#/plan');
  }
  if (!navigator.onLine) return toast('Потрібен інтернет');
  toast('Формую вимоги…');
  const res = await api({ action: 'genmat', mat }, 180000).catch(e => ({ ok: false, error: e.name === 'AbortError' ? 'сервер не відповів вчасно' : e.message }));
  if (!res.ok) return toast('Не вдалося сформувати: ' + (res.error === 'Невідома дія' ? 'оновіть серверну частину порталу' : res.error));
  await applyLocal('ВимогиМатеріалів', res.row);
  delete UI.draft['matreq']; UI.dirty = false;
  savedMsg(res.local ? genDoneMsg(res) : 'Вимоги сформовано й надіслано на ' + email); history.back();
};
// ═════════ СПИСАННЯ ПММ ЕЛЕКТРОСТАНЦІЇ ═════════
/** «Кушнір Сергій Миколайович» → «Сергій КУШНІР». */
const nameSur = pib => { const a = String(pib || '').trim().split(/\s+/); return a.length >= 2 ? a[1] + ' ' + a[0].toUpperCase() : String(pib || '').trim(); };
const num2 = v => Math.round(num(v) * 100) / 100;
function pmmDocOf(t) {
  const ds = all('СписанняПММ').filter(d => d.taskId === t.id).sort((x, y) => num(y.sentAt) - num(x.sentAt));
  const exact = ds.find(d => d.dateFrom === t.dateFrom && d.dateTo === (t.dateTo || t.dateFrom));
  return exact ? { doc: exact, exact: true } : ds[0] ? { doc: ds[0], exact: false } : null;
}
function pmmBtn(t) {
  const sd = pmmDocOf(t);
  return `<span role="button" tabindex="0" class="btn small ${sd && sd.exact ? 'ghost' : 'primary'} tdbtn tdb-pmm" data-act="pmm" data-id="${esc(t.id)}" title="Акт на списання ПММ і відомість використання ПММ електростанції"><i>${sd && sd.exact ? '✓' : '⛽'}</i>Списання ПММ</span>`;
}
ACTS.pmm = d => go('#/pmm/' + d.id);
/** Дані для списання ПММ: роботи електростанцій за щоденними звітами обʼєкта в період завдання. */
/** Залишок на кінець (K42) останньої відомості цієї електростанції по попередньому обʼєкту — це залишок на початок. */
function pmmPrevEnd(gid, t, from) {
  let best = null;
  all('СписанняПММ').forEach(d => {
    if (d.taskId === t.id || !(String(d.dateFrom) < from)) return;
    const g = arr(d.gens).find(x => x && typeof x === 'object' && x.id === gid);
    if (!g || g.end === undefined) return;
    if (!best || String(d.dateTo) > String(best.d.dateTo) || (d.dateTo === best.d.dateTo && num(d.sentAt) > num(best.d.sentAt))) best = { d, g };
  });
  return best ? { end: num2(best.g.end), objectId: best.d.objectId, from: best.d.dateFrom, to: best.d.dateTo } : { end: 0 };
}
function pmmData(t) {
  const from = t.dateFrom, to = t.dateTo || t.dateFrom;
  const b = brigadeOf(t.month || ym(from), t.brigade) || {};
  const reps = all('Звіти').filter(r => r.objectId === t.objectId && r.date >= from && r.date <= to && r.genId && !truthy(r.travel) && (num(r.genHours) || num(r.genRefuel)))
    .sort((x, y) => String(x.date).localeCompare(String(y.date)));
  const leaderId = b.leaderId || brigadeMembers(b)[0] || (reps[0] && reps[0].authorId) || '';
  const by = {};
  reps.forEach(r => (by[r.genId] = by[r.genId] || []).push(r));
  const gens = Object.keys(by).map(gid => {
    const g = get('Генератори', gid) || { name: '—' };
    const days = {}, refs = {};
    by[gid].forEach(r => {
      const nr = genNorm(g, r.date), h = num(r.genHours);
      // витрата — як у формі звіту (genDay): з «чистим нулем», щоб залишок у документах збігався з «Залишком після роботи»
      const ref0 = r.genRefuel === '' || r.genRefuel == null ? h * nr : num(r.genRefuel);
      const xd = h ? genDay(gid, h, ref0, r.date, r.id, num(r.updatedAt) || Infinity) : null;
      const cons = xd ? xd.cons : h * nr;
      const d = days[r.date] = days[r.date] || { date: r.date, hours: 0, used: 0 };
      d.hours += h; d.used += cons;
      const ref = r.genRefuel === '' || r.genRefuel == null ? cons : num(r.genRefuel);
      if (ref > 0) refs[r.date] = (refs[r.date] || 0) + ref;
    });
    const rows = Object.values(days).filter(d => d.hours > 0).map(d => ({ date: d.date, hours: num2(d.hours), used: num2(d.used) }));
    const refuels = Object.keys(refs).sort().map(d => ({ date: d, liters: num2(refs[d]) }));
    const norms = [...new Set(by[gid].map(r => genNorm(g, r.date)).filter(Boolean))].map(n => String(n).replace('.', ','));
    const fuel = by[gid].map(r => r.genFuel).find(Boolean) || g.fuel || 'ДП';
    const prev = pmmPrevEnd(gid, t, from);
    return { id: gid, name: g.name || '', invNo: g.sapNo || g.invNo || '', serialNo: g.serialNo || g.invNo || '', fuel, normText: norms.join(' / '), normOrderNo: g.normOrderNo || '', normOrderDate: g.normOrderDate || '', rows, refuels, start: prev.end, prev,
      hours: num2(rows.reduce((a, w) => a + w.hours, 0)), used: num2(rows.reduce((a, w) => a + w.used, 0)), refuel: num2(refuels.reduce((a, w) => a + w.liters, 0)) };
  });
  // номер і дата акта та відомості — наступний день після останнього робочого дня на обʼєкті (за звітами, інакше — кінець завдання)
  const work = all('Звіти').filter(r => r.objectId === t.objectId && r.date >= from && r.date <= to && !truthy(r.travel)).map(r => r.date).sort();
  const lastDay = work.length ? work[work.length - 1] : to;
  const docDate = addDays(lastDay, 1);
  return { from, to, b, leaderId, gens, reps, lastDay, docDate };
}
ROUTES.pmm = id => {
  if (!isLead()) return denied();
  const t = get('Завдання', id); if (!t) return notFound();
  const o = taskObj(t) || {};
  const x = pmmData(t);
  const sd = pmmDocOf(t);
  const so = splitOrder(periodOrder(t));
  let h = card(`${esc(o.short || '—')} · ${uaDate(x.from)} – ${uaDate(x.to)}`, (o.name ? `<p class="objfull">${esc(o.name)}</p>` : '') + kv([
    ['Період', `${uaDate(x.from)} – ${uaDate(x.to)}`],
    ['Відповідальний виконавець / підзвітна особа', x.leaderId ? esc(nameSur(personName(x.leaderId))) + ' <span class="small mute">старший бригади</span>' : '<span class="warn">не визначено — призначте старшого бригади</span>'],
    ['Матеріально відповідальна особа', o.contact ? esc(nameSur(o.contact)) + ' <span class="small mute">відповідальний від замовника</span>' : '<span class="warn">не вказано відповідального від замовника</span>'],
    ['ТОРО-замовлення / підзамовлення', esc((o.soOrder || '—') + ' / ' + (o.soSubOrder || '—'))],
    ['№ і дата акта та відомості', `№ <b>${uaDate(x.docDate).slice(0, 5)}</b> від <b>${uaDate(x.docDate)}</b> <span class="small mute">наступний день після останнього дня робіт (${uaDate(x.lastDay)})</span>`]
  ]) + (sd ? `<p class="small mute">${sd.exact ? '✓ Уже сформовано' : '⚠ Формувалось на ' + uaDate(sd.doc.dateFrom) + ' – ' + uaDate(sd.doc.dateTo) + ', дати змінились'}: ${esc(fmtDT(sd.doc.sentAt))}, ${esc(sd.doc.email || '')}${arr(sd.doc.files).map(f => f && f.url ? ` · <a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(/^Акт/.test(f.name) ? 'акт' : 'відомість')} ↗</a>` : '').join('')}${resendBtn('СписанняПММ', sd.doc)}</p>` : ''));
  if (!x.gens.length) h += `<div class="note warn">У щоденних звітах по цьому обʼєкту за ${uaDate(x.from)} – ${uaDate(x.to)} немає роботи електростанції (мотогодин або заправок). Списувати нічого.</div>`;
  x.gens.forEach(g => {
    h += card(`⚡ ${esc(g.name)}${g.invNo ? ' · інв. № ' + esc(g.invNo) : ''}`, kv([
      ['Паливо', esc(g.fuel)], ['Норма, л/мотогод', esc(g.normText || '—')],
      ['Відпрацьовано', fmtN(g.hours) + ' мотогод за ' + g.rows.length + ' ' + plural(g.rows.length, 'день', 'дні', 'днів')],
      ['Залишок на початок', fmtN3(g.start) + ' л ' + (g.prev.objectId ? `<span class="small mute">з відомості по «${esc(objShort(g.prev.objectId))}» (${uaDate(g.prev.from)} – ${uaDate(g.prev.to)})</span>` : '<span class="small mute">попередньої відомості для цієї електростанції немає</span>')],
      ['Використано за нормою', fmtN3(g.used) + ' л'], ['Заправлено', fmtN3(g.refuel) + ' л' + (g.refuels.length ? ' (' + g.refuels.map(r => uaDate(r.date).slice(0, 5) + ': ' + fmtN3(r.liters)).join(', ') + ')' : '')],
      ['Залишок на кінець (початок + заправлено − використано)', `<b class="${num2(g.start + g.refuel - g.used) < 0 ? 'bad' : ''}">${fmtN3(num2(g.start + g.refuel - g.used))} л</b>`]
    ]) + (!num(g.normText.replace(',', '.')) ? '<p class="small warn">У картці електростанції не задано норму витрати — використано буде 0.</p>' : ''));
  });
  if (x.gens.length) {
    const d = UI.draft['pmm'] || { orderNo: so.no, orderDate: so.date, email: setting('docsEmail', ''), remember: true };
    h += card('Підтвердження формування', form('pmm', id,
      `<div class="grid2">${fInp('№ наказу (підстава у відомості)', 'orderNo', d.orderNo)}${fInp('Дата наказу', 'orderDate', d.orderDate, { type: 'date' })}</div>` +
      `<input type="hidden" name="_mode" value="mail">` + emailField('Email, на який надіслати документи', d.email) +
      fChk('Запамʼятати email', 'remember', d.remember) +
      `<p class="small mute">Для кожної електростанції буде сформовано 2 документи за шаблонами: акт на списання ПММ (docx, А4 книжкова, односторонній друк) і відомість використання ПММ (xlsx, А4 книжкова, двосторонній друк: заправка — з лицьового боку, витрати — зі зворотного). ${docsWhere('Списання ПММ', x.from)}</p>`,
      { submit: docsLocal() ? '✉ Сформувати й надіслати' : 'Сформувати й надіслати', extra: docsLocal() ? '<button type="button" class="btn ghost" data-act="docdl">⬇ Сформувати й завантажити</button>' : '' }));
  }
  return page('Списання ПММ', h, objBack(t, '#/plan'));
};
ONCHANGE.pmm = d => { UI.draft['pmm'] = d; };
FORMS.pmm = async (d, id) => {
  const t = get('Завдання', id); if (!t) return toast('Завдання не знайдено');
  const o = taskObj(t) || {};
  const x = pmmData(t);
  if (!x.gens.length) return toast('Немає роботи електростанції у звітах');
  // «⬇ Сформувати й завантажити» — лише на пристрій; «✉ Сформувати й надіслати» — лише на пошту (обидва зберігають файли в порталі)
  const dl = docsLocal() && d._mode === 'download';
  { const fm = document.querySelector('form[data-form="pmm"] input[name="_mode"]'); if (fm) fm.value = 'mail'; }
  const email = dl ? '' : normEmails(d.email);
  if (!dl && !email) return toast('Вкажіть коректний email (кілька адрес — через кому)');
  if (d.remember && email) await rememberEmail(email);
  const pmm = {
    taskId: t.id, from: x.from, to: x.to, docDate: x.docDate, orderNo: String(d.orderNo || '').trim(), orderDate: d.orderDate || '', email, download: dl,
    leader: x.leaderId ? nameSur(personName(x.leaderId)) : '', leaderShort: x.leaderId ? shortName(personName(x.leaderId)) : '', mvo: o.contact ? nameSur(o.contact) : '',
    object: { id: o.id, short: o.short || '', name: o.name || o.short || '', soOrder: o.soOrder || '', soSubOrder: o.soSubOrder || '' },
    gens: x.gens.map(g => ({ id: g.id, name: g.name, invNo: g.invNo, serialNo: g.serialNo, fuel: g.fuel, normText: g.normText, normOrderNo: g.normOrderNo, normOrderDate: g.normOrderDate, start: g.start, used: g.used, rows: g.rows, refuels: g.refuels }))
  };
  if (MODE === 'demo') {
    await save('СписанняПММ', { taskId: t.id, objectId: o.id, dateFrom: x.from, dateTo: x.to, gens: JSON.stringify(x.gens.map(g => ({ id: g.id, name: g.name, start: g.start, end: num2(g.start + g.refuel - g.used) }))), email, files: '[]', authorId: ME.personId || '', sentAt: Date.now() });
    delete UI.draft['pmm']; UI.dirty = false;
    await ask(`ДЕМО: у робочій версії буде сформовано й надіслано на ${email}:\n\n${x.gens.map(g => `📎 Акт списання ПММ — ${g.name}.docx\n📎 Відомість ПММ — ${g.name}.xlsx\n   ${fmtN(g.hours)} мотогод, використано ${fmtN3(g.used)} л ${g.fuel}, заправлено ${fmtN3(g.refuel)} л`).join('\n\n')}`, 'Зрозуміло', 'Закрити');
    return go('#/plan');
  }
  if (!navigator.onLine) return toast('Потрібен інтернет');
  toast('Формую документи…');
  const res = await api({ action: 'genpmm', pmm }, 180000).catch(e => ({ ok: false, error: e.name === 'AbortError' ? 'сервер не відповів вчасно' : e.message }));
  if (!res.ok) return toast('Не вдалося сформувати: ' + (res.error === 'Невідома дія' ? 'оновіть серверну частину порталу' : res.error));
  await applyLocal('СписанняПММ', res.row);
  delete UI.draft['pmm']; UI.dirty = false;
  savedMsg(res.local ? genDoneMsg(res) : 'Списання ПММ сформовано й надіслано на ' + email); history.back();
};
// ── формування СЗ і відомості проживання на період вахти
function shiftData(n, from, to) {
  const s = brigShifts(ym(from), n).find(x => x.from === from && x.to === to) || brigShifts(ym(to), n).find(x => x.from === from && x.to === to);
  if (!s) return null;
  const b = brigadeOf(ym(from), n) || {};
  const days = daysBetween(from, to) + 1;
  const all_ = brigadeMembers(b);
  const workers = all_.filter(id => vacDaysIn(id, from, to).size < days);
  const off = all_.filter(id => !workers.includes(id));
  const driver = pickDriver(workers, b.carId);
  return { s, b, workers, off, driver, nights: daysBetween(from, to), car: b.carId ? carName(b.carId) : '' };
}
ROUTES.shiftdocs = (n, from, to) => {
  if (!isLead()) return denied();
  const x = shiftData(n, from, to);
  if (!x) return page('СЗ і відомість', empty('Вахту не знайдено — можливо, змінилися дати завдань') + '<a class="btn ghost" href="#/plan">← Планування</a>', '#/plan');
  const { s, workers, off, driver, nights, car } = x;
  const objs = s.objects.map(id => taskObj(s.tasks.filter(t => t.objectId === id).pop())).filter(Boolean);
  const noDist = objs.filter(o => !o.distBase || !o.distObj || !o.travelTime);
  const noTab = workers.filter(id => !String((get('Персонал', id) || {}).tabNo || '').trim());
  const sd = shiftDoc(s);
  let h = card(`${brName(n)} · ${uaDate(from)} – ${uaDate(to)}`, kv([
    ['Період вахти', `${uaDate(from)} – ${uaDate(to)} · ${nights} ${plural(nights, 'доба', 'доби', 'діб')} проживання`],
    ['Обʼєкти', objs.map(o => `<a href="#/object/${esc(o.id)}">${esc(o.short)}</a>`).join(', ')],
    ['Автомобіль', esc(car || '—')],
    ['Наказ на вахту', (() => { const so = shiftOrder(s); return so.no ? `№ <b>${esc(so.no)}</b>${so.date ? ' від <b>' + uaDate(so.date) + '</b>' : ''}` : '<span class="warn">не вказано — впишіть нижче</span>'; })()],
    ['Працівники', workers.map(id => esc(shortName(personName(id))) + (id === driver ? ' 🚐' : '') + ((get('Персонал', id) || {}).tabNo ? ` <span class="small mute">таб. ${esc(get('Персонал', id).tabNo)}</span>` : '')).join('<br>') || '<span class="bad">склад бригади не призначено</span>'],
    ['У відпустці весь період', off.map(id => esc(shortName(personName(id)))).join(', ')]
  ]) + (sd ? `<p class="small mute">Попереднє формування: ${esc(fmtDT(sd.doc.sentAt))}, ${uaDate(sd.doc.dateFrom)} – ${uaDate(sd.doc.dateTo)}, ${esc(sd.doc.email || '')}${resendBtn('ДокументиВахт', sd.doc)}</p>` : ''));
  const warn = [];
  if (noTab.length) warn.push(`Немає табельного номера: ${noTab.map(id => `<a href="#/personform/${esc(id)}">${esc(shortName(personName(id)))}</a>`).join(', ')} — буде взято з попереднього порталу, якщо там є.`);
  if (noDist.length) warn.push(`Не вказано відстані / час у дорозі: ${noDist.map(o => `<a href="#/objform/${esc(o.id)}">${esc(o.short)}</a>`).join(', ')} — у СЗ буде «____», впишіть від руки або заповніть у картці обʼєкта.`);
  if (!objs.some(o => o.contact)) warn.push('У обʼєктів не вказано відповідального від замовника — рядок про відповідального за ОП лишиться порожнім.');
  if (warn.length) h += `<div class="note warn">${warn.join('<br>')}</div>`;
  const so0 = shiftOrder(s);
  const o1 = objs.find(o => o.distBase || o.distObj || o.travelTime) || objs[0] || {};
  const d = UI.draft['shiftdocs'] || { price: setting('lodgingPrice', ''), email: setting('docsEmail', ''), remember: true, orderNo: so0.no, orderDate: so0.date,
    distBase: o1.distBase || '', distObj: o1.distObj || '', travelTime: o1.travelTime || '' };
  h += card('Підтвердження формування', form('shiftdocs', `${n}|${from}|${to}`,
    `<div class="grid2">${fInp('№ наказу на вахту', 'orderNo', d.orderNo, { ph: '7500РХ-26-____', hint: 'можна не вказувати — у документах буде «____», а на головній зʼявиться нагадування внести номер' })}${fInp('Дата наказу', 'orderDate', d.orderDate, { type: 'date' })}</div>` +
    `<fieldset class="f"><legend>Дані для СЗ${objs.length > 1 ? ' (один обʼєкт — ' + esc(o1.short || '') + ')' : ''}</legend>` +
    fNum('Відстань до місця проведення робіт від місця проживання, км', 'distBase', d.distBase, { req: true, ph: 'напр. 460' }) +
    fNum('Відстань від місця проживання до обʼєкта, км', 'distObj', d.distObj, { req: true, ph: 'напр. 55' }) +
    fInp('Час знаходження в дорозі', 'travelTime', d.travelTime, { req: true, ph: 'напр. 7 год. 35 хв.' }) + `</fieldset>` +
    fNum('Вартість проживання, грн за добу (на 1 особу)', 'price', d.price, { req: true, ph: 'напр. 1000' }) +
    `<p class="small mute" id="sdsum"></p>` +
    emailField('Email, на який надіслати документи', d.email) +
    fChk('Запамʼятати email і вартість для наступних вахт', 'remember', d.remember) +
    `<p class="small mute">Буде сформовано 2 документи за шаблонами: службову записку на пересувний характер робіт і відомість (розрахунок) витрат на проживання. Копія (xlsx) зберігається в порталі (тека «Сформовані документи / ${esc(from.slice(0, 7))}»), файли прийдуть листом на вказаний email. Шаблони можна змінити: <a href="#/templates">Налаштування → Шаблони документів</a>.</p>`,
    { submit: 'Сформувати й надіслати' }));
  setTimeout(() => updShiftSum(workers.length, nights), 0);
  return page('СЗ і відомість', h, '#/plan');
};
function updShiftSum(nw, nights) {
  const f = $('form[data-form=shiftdocs]'); const el = $('#sdsum'); if (!f || !el) return;
  const p = num(formData(f).price);
  el.textContent = p ? `Разом: ${fmtN(p)} грн × ${nights} ${plural(nights, 'доба', 'доби', 'діб')} × ${nw} ${plural(nw, 'особа', 'особи', 'осіб')} = ${fmtN(p * nights * nw)} грн` : '';
}
ONCHANGE.shiftdocs = (d, f) => { UI.draft['shiftdocs'] = d; };
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('form[data-form=shiftdocs]') && e.target.name === 'price') { const [n, a, b] = e.target.form.dataset.id.split('|'); const x = shiftData(n, a, b); if (x) updShiftSum(x.workers.length, x.nights); } });
FORMS.shiftdocs = async (d, id) => {
  const [n, from, to] = id.split('|');
  const x = shiftData(n, from, to); if (!x) return toast('Вахту не знайдено');
  if (!String(d.distBase || '').trim()) return toast('Вкажіть відстань до місця проведення робіт');
  if (!String(d.distObj || '').trim()) return toast('Вкажіть відстань від місця проживання до обʼєкта');
  if (!String(d.travelTime || '').trim()) return toast('Вкажіть час знаходження в дорозі');
  if (!(num(d.price) > 0)) return toast('Вкажіть вартість проживання');
  const noOrder = !String(d.orderNo || '').trim();
  if (!noOrder) await setTripOrder(x.s.tasks[0], String(d.orderNo).trim(), d.orderDate || '');
  const email = normEmails(d.email);
  if (!email) return toast('Вкажіть коректний email (кілька адрес — через кому)');
  if (!x.workers.length) return toast('У бригади немає працівників на цей період');
  if (d.remember) await rememberEmail(email);
  if (d.remember) for (const [k, v] of [ ['lodgingPrice', String(num(d.price))]]) { const cur = all('Налаштування').find(r => r.key === k); if (!cur || String(cur.value) !== v) await save('Налаштування', cur ? { ...cur, value: v } : { key: k, value: v }); }
  const objs = x.s.objects.map(oid => taskObj(x.s.tasks.filter(t => t.objectId === oid).pop())).filter(Boolean);
  const shift = {
    brigade: n, from, to, price: num(d.price), email, car: x.car, orderNo: String(d.orderNo || '').trim(), orderDate: noOrder ? '' : d.orderDate || '', base: setting('baseName', 'с. Юрівка'),
    taskIds: x.s.tasks.map(t => t.id), distBase: String(d.distBase).trim(), distObj: String(d.distObj).trim(), travelTime: String(d.travelTime).trim(),
    objects: objs.map(o => ({ short: o.short || '', name: o.name || o.short || '', distBase: o.distBase || '', distObj: o.distObj || '', travelTime: o.travelTime || '', contact: o.contact || '', contactPos: o.contactPos || (objResp(o) || {}).posada || '' })),
    workers: x.workers.map(wid => { const p = get('Персонал', wid) || {}; return { id: wid, pib: p.pib || '', posada: p.posada || '', tabNo: p.tabNo || '', driver: wid === x.driver }; })
  };
  if (MODE === 'demo') {
    await save('ДокументиВахт', { brigade: n, dateFrom: from, dateTo: to, taskIds: JSON.stringify(shift.taskIds), workers: JSON.stringify(x.workers), price: shift.price, email, szUrl: '', vidUrl: '', authorId: ME.personId || '', sentAt: Date.now() });
    delete UI.draft['shiftdocs']; UI.dirty = false;
    await ask(`ДЕМО: у робочій версії буде сформовано 2 файли xlsx і надіслано на ${email}:\n\n📎 СЗ пересувний Б${n} ${uaDate(from).slice(0, 5)}-${uaDate(to)}.xlsx\n📎 Відомість проживання Б${n} ${uaDate(from).slice(0, 5)}-${uaDate(to)}.xlsx\n\nОбʼєкти: ${objs.map(o => o.short).join(', ')}\nПрацівників: ${x.workers.length}, ${x.nights} діб × ${fmtN(shift.price)} грн = ${fmtN(shift.price * x.nights * x.workers.length)} грн`, 'Зрозуміло', 'Закрити');
    return go('#/plan');
  }
  if (!navigator.onLine) return toast('Потрібен інтернет: документи формуються на сервері');
  toast('Формую документи…');
  const res = await api({ action: 'genshift', shift }, 180000).catch(e => ({ ok: false, error: e.name === 'AbortError' ? 'сервер не відповів вчасно' : e.message }));
  if (!res.ok) return toast('Не вдалося сформувати: ' + (res.error === 'Невідома дія' ? 'оновіть серверну частину порталу' : res.error));
  await applyLocal('ДокументиВахт', res.row);
  for (const t of res.tabNos || []) { const p = get('Персонал', t.id); if (p) await applyLocal('Персонал', { ...p, tabNo: t.tabNo }); }
  delete UI.draft['shiftdocs']; UI.dirty = false;
  savedMsg((res.local ? genDoneMsg(res) : 'СЗ і відомість сформовано й надіслано на ' + email) + (noOrder ? ' · ⚠ № наказу не вказано — нагадування на головній' : '')); go('#/plan');
};
/** Нагадування керівнику: СЗ і відомість сформовано без № наказу на вахту (зникає, щойно номер внесено). */
function shiftNoOrderAlerts() {
  const seen = new Set(), out = [], lim = addDays(today(), -62);
  for (const doc of all('ДокументиВахт').slice().sort((a, b) => num(b.sentAt) - num(a.sentAt))) {
    const k = doc.brigade + '|' + doc.dateFrom + '|' + doc.dateTo; if (seen.has(k)) continue; seen.add(k);
    if (!doc.dateTo || doc.dateTo < lim) continue;
    let ids = []; try { ids = JSON.parse(doc.taskIds || '[]'); } catch (e) {}
    const t = ids.map(id => get('Завдання', id)).find(Boolean); if (!t || tripOrderNo(t)) continue;
    out.push({ cls: 'warn', href: `#/shiftdocs/${esc(doc.brigade)}/${doc.dateFrom}/${doc.dateTo}`, text: `Внесіть № наказу на вахту: ${esc(brName(doc.brigade))}, ${uaDate(doc.dateFrom)} – ${uaDate(doc.dateTo)} — СЗ і відомість сформовано без номера наказу, після внесення сформуйте їх повторно` });
  }
  return out;
}
ACTS.vacmoved = async d => {
  const v = get('Відпустки', d.id); if (!v) return toast('Відпустку не знайдено');
  const [a, b] = vacRange(v);
  if (!await ask(`${shortName(personName(v.personId))}: відпустку ${uaDate(a)} – ${uaDate(b)} не погоджено / перенесено на інший термін?\n\nПрацівник буде включений до складу бригади, у СЗ, відомість проживання й табель на цей період. Нові дати відпустки можна буде внести в графіку відпусток.`, 'Так, працює', 'Скасувати')) return;
  const row = { ...v, moved: '1' }; if (row.factFrom === row.planFrom) { row.factFrom = ''; row.factTo = ''; }
  row.note = [v.note, 'Не погоджено / перенесено (' + uaDate(today()) + ')'].filter(Boolean).join('; ');
  await save('Відпустки', row); savedMsg('Відпустку позначено як перенесену — працівник у складі бригади'); render();
};
ACTS.newshift = d => { UI.tmonth = UI.bmonth || ym(today()); go('#/taskform/new/' + (d.n || '') + (d.kind ? '/' + d.kind : '')); };

// ═════════ ЩОДЕННІ ЗВІТИ ═════════
ROUTES.reports = () => {
  const fd = UI.rdate || '';
  const fb = UI.rbrig || 'all';
  let list = all('Звіти');
  if (fd) list = list.filter(r => r.date === fd);
  if (fb !== 'all') list = list.filter(r => String(r.brigade) === String(fb));
  if (UI.rmine === '1' && ME.personId) list = list.filter(r => arr(r.workers).includes(ME.personId) || r.authorId === ME.personId);
  if (UI.rmine === 'rep') list = list.filter(r => isRepeatReport(r) || hasRepeat(r));
  list = list.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.brigade).localeCompare(String(b.brigade)));
  let h = `<div class="filters">${fInp('Дата', 'rd', fd, { type: 'date' }).replace('name="rd"', 'data-set="rdate"')}
    ${fSel('Бригада', 'rb', [['all', 'Усі'], ...BRIGADES.map(n => [n, brName(n)])], fb).replace('name="rb"', 'data-set="rbrig"')}</div>`;
  const nRep = all('Звіти').filter(isRepeatReport).length;
  h += seg('rmine', [['', 'Усі звіти'], ...(ME.personId ? [['1', 'Лише мої']] : []), ...(nRep || UI.rmine === 'rep' ? [['rep', `⚠ Повторні (${nRep})`]] : [])], UI.rmine || '');
  if (canReport()) h += fab('#/reportform/new');
  h += list.length ? list.slice(0, UI.limit).map(reportItem).join('') + more(list.length) : empty('Звітів не знайдено');
  return page('Щоденні звіти', h);
};

/** Витрати матеріалів НК для Моніторингу: зведення за період + розбивка по бригадах / обʼєктах. */
function matCard(reps, per) {
  const t = agg(reps); const chem = q => q.dev + q.fix, pt = q => q.pts + q.ptp + q.ptd;
  const row = (name, v, unit, sub) => `<span>${name}${sub ? `<br><span class="small mute">${sub}</span>` : ''}</span><b>${v ? fmtN3(v) + ' ' + unit : '—'}</b>`;
  let body = `<div class="matgrid">
    ${row('Рентгенплівка', t.film, 'дм²')}
    ${row('Проявник RT', t.dev, 'л')}
    ${row('Фіксаж RT', t.fix, 'л')}
    ${row('Пенетранти (PT)', pt(t), 'л', `розчинник ${fmtN3(t.pts)} · пенетрант ${fmtN3(t.ptp)} · проявник ${fmtN3(t.ptd)} л`)}
    ${t.ptMat ? row('Матеріали PT', t.ptMat, 'компл.') : ''}</div>`;
  const line = q => [fmtN3(q.film), fmtN3(q.dev), fmtN3(q.fix), fmtN3(pt(q))];
  const has = q => q.film || chem(q) || pt(q);
  const byB = BRIGADES.map(n => [n, agg(reps.filter(r => +r.brigade === n))]).filter(([, q]) => has(q));
  if (per !== 'day' && byB.length) body += `<p class="small"><b>По бригадах</b></p>` + table(['Бр.', 'Плівка, дм²', 'Проявник, л', 'Фіксаж, л', 'Пенетранти, л'], byB.map(([n, q]) => [n === 5 ? '5 (рез.)' : n, ...line(q)]), 'num');
  const byO = [...new Set(reps.map(r => r.objectId))].map(id => [id, agg(reps.filter(r => r.objectId === id))]).filter(([, q]) => has(q)).sort((x, y) => y[1].film - x[1].film);
  if (byO.length) body += `<p class="small"><b>По обʼєктах</b></p>` + table(['Обʼєкт', 'Плівка, дм²', 'Проявник, л', 'Фіксаж, л', 'Пенетранти, л'], byO.map(([id, q]) => [`<a href="#/object/${esc(id)}">${esc(objShort(id))}</a>`, ...line(q)]), 'num first');
  return card('Витрати матеріалів', body + `<p class="small mute">За звітами: фактичні значення, а де їх не внесено — за нормами на діаметр.</p>`);
}

function reportItem(r) {
  const c = calc(r);
  const vol = volText(r);
  return `<a class="item" href="#/report/${esc(r.id)}">
    <div class="row between"><b>${isSummary(r) && r.periodFrom ? uaDate(r.periodFrom) + ' – ' : ''}${uaDate(r.date)} · ${esc(objShort(r.objectId))}</b>${r.brigade ? badge('Б' + esc(r.brigade)) : ''}</div>
    <span class="small mute">${isSummary(r) ? badge('підсумок за період', 'warn') + ' ' + c.workers.length + ' чол.' : `${c.workers.length} чол. × ${c.h} год${num(r.km) ? ' · ' + fmtN(num(r.km)) + ' км' : ''}`}</span>
    <span class="small">${truthy(r.travel) ? badge('переїзд', 'warn') : (truthy(r.travelWork) ? badge('переїзд + роботи', 'warn') + ' ' : '') + (vol || '<span class="mute">обсяг не вказано</span>')} ${r.problems ? badge('⚠ проблеми', 'bad') : ''}${repPhotos(r.id).length ? ' ' + badge('📷 ' + repPhotos(r.id).length) : ''} ${isRepeatReport(r) ? badge('⚠ повторний звіт', 'bad') : hasRepeat(r) ? badge('є повторний', 'warn') : ''}</span>
    <span class="small mute">Подав: ${esc(repAuthor(r))}${repWhen(r) ? ' · ' + fmtDT(repWhen(r)) : ''}</span></a>`;
}

/** Журнал змін звіту: [{id, name, at}] (хто й коли вносив зміни після створення). */
const meShort = () => ME.personId && get('Персонал', ME.personId) ? shortName(personName(ME.personId)) : (ME.name || ME.email || '');
const repEditLog = r => { try { const v = typeof r.editLog === 'string' ? JSON.parse(r.editLog || '[]') : (r.editLog || []); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
/** Звіти бригади за дату (крім підсумкових). */
const brigDayReports = (date, brigade) => all('Звіти').filter(r => r.date === date && String(r.brigade) === String(brigade) && !isSummary(r)).sort((a, b) => repWhen(a) - repWhen(b));
function canEditReport(r) { return isLead() || (canReport() && (r.authorId === ME.personId || arr(r.workers).includes(ME.personId))); }

ROUTES.report = id => {
  const r = get('Звіти', id);
  if (!r) return notFound();
  const c = calc(r);
  const t = get('Завдання', r.taskId);
  let h = (isSummary(r) ? `<div class="note warn">Підсумковий запис за період ${uaDate(r.periodFrom)} – ${uaDate(r.date)}, перенесений з шаблону «ВиконаноЗПочаткуРоку». Враховується в обсягах і матеріалах; у табелях, паливі та люд-годинах — ні.</div>` : '') + card(`${uaDate(r.date)} · ${brName(r.brigade)}`, kv([
    ['Обʼєкт', `<a href="#/object/${esc(r.objectId)}">${esc(objShort(r.objectId))}</a>`],
    ['Завдання', t ? esc(uaDate(t.dateFrom) + ' – ' + uaDate(t.dateTo)) + (t.requestNo ? ', заявка № ' + esc(t.requestNo) : '') : ''],
    ['Вид робіт', esc(r.workType)],
    ['Графік', c.h === 11 ? '11 год (07:00–19:00)' : '8 год (08:00–17:00)'],
    ['Працівники', c.workers.map(w => esc(shortName(personName(w))) + (w === r.driverId ? ' 🚐' : '')).join(', ')],
    ['Авто', r.carId ? esc(carName(r.carId)) + (num(r.km) ? `, ${fmtN(num(r.km))} км` : '') : ''],
    ['Характер', truthy(r.travel) ? 'переїзд між обʼєктами (без виконання)' : truthy(r.travelWork) ? 'переїзд між обʼєктами з виконанням робіт' : 'виконання робіт']
  ]));
  if (!truthy(r.travel)) {
    const vr = volRows(r);
    const cols = METHODS.filter(m => vr.some(v => num(v[MKEY[m]])));
    const man = arr(r.matManual);
    h += card('Виконано по діаметрах', (vr.length && cols.length ? table(['Ø, мм', ...cols.map(mHead)], [...vr.map(v => [esc(v.d || '—'), ...cols.map(m => fmtN(num(v[MKEY[m]])))]),
      ...(vr.length > 1 ? [['<b>Разом</b>', ...cols.map(m => '<b>' + fmtN(num(r[MKEY[m]])) + '</b>')]] : [])], 'num first') : empty('Обсяг не вказано')) +
      '');
    const mats = MAT.filter(([k]) => repMat(r, k));
    if (mats.length || num(r.ptMat)) h += card('Матеріали', `<div class="matgrid">${mats.map(([k, , name, unit]) => `<span>${name}</span><b>${fmtN3(repMat(r, k))} ${unit}${man.includes(k) ? ' <span class="small warn">факт</span>' : ' <span class="small mute">норма</span>'}</b>`).join('')}${num(r.ptMat) ? `<span>Матеріали PT</span><b>${fmtN(num(r.ptMat))} компл.</b>` : ''}</div>`);
  }
  h += card('Розрахунок', kv([
    ['Люд-год', fmtN(c.manH)],
    ['Особливий характер', c.special ? fmtN(c.special) + ' люд-год (' + fmtN(c.specialPer) + ' на особу, крім водія)' : '—'],
    ['Пальне авто', c.carL ? (() => { const cf = carFuelParts(r); return fmtN(c.carL) + ' л ' + esc(c.carFuel) + ` <span class="small mute">(${cf.season} норма)</span><br><span class="small">` + cf.parts.map(p => `${p.kind}: ${fmtN(p.qty)} ${p.unit} × ${fmtN3(p.norm)} ${p.normU} = ${fmtN(p.l)} л`).join('<br>') + '</span>'; })() : ''],
    ['Електростанція', r.genId && (num(r.genHours) || num(r.genRefuel)) ? (() => { const x = genDay(r.genId, r.genHours, r.genRefuel === '' || r.genRefuel == null ? num(r.genHours) * genNorm(get('Генератори', r.genId), r.date) : r.genRefuel, r.date, r.id, num(r.updatedAt)); return esc((get('Генератори', r.genId) || {}).name || '') + ' · ' + esc(r.genFuel || c.genFuel) + (x ? `<br>заправлено: <b>${fmtN3(x.refuel)} л</b><br>витрачено мотогодин: <b>${fmtN(num(r.genHours))}</b><br>витрачено палива: <b>${fmtN3(x.cons)} л</b>` : ''); })() : '']
  ]));
  if (r.problems) h += card('Проблемні питання та затримки', `<p class="pre">${esc(r.problems)}</p>`);
  { const ph = repPhotos(r.id); if (ph.length) h += card('Фото з місця робіт · ' + ph.length, `<div class="rphgrid">${ph.map(p => `<div class="rph"><img class="rphimg" data-ph="${esc(p.id)}" alt="фото" data-act="rphview" data-id="${esc(p.id)}"></div>`).join('')}</div>`); }
  if (r.note) h += card('Примітка', `<p class="pre">${esc(r.note)}</p>`);
  const ed = repEditor(r), edited = num(r.createdAt) && num(r.updatedAt) - num(r.createdAt) > 60000;
  const log = repEditLog(r);
  h += card('Подання звіту', kv([
    ['Створив', esc(repAuthor(r))],
    ['Час створення', esc(fmtDT(repWhen(r)))],
    ['Зміни', log.length ? log.map(e => `${esc(e.name || '—')}, ${esc(fmtDT(e.at))}`).join('<br>') : (edited ? esc(ed) + ', ' + esc(fmtDT(r.updatedAt)) : '<span class="mute">не змінювався</span>')]
  ]));
  const ov = repOverlaps(r, r.id);
  if (ov.length) h = `<div class="note ${isRepeatReport(r) ? 'bad' : 'warn'}"><b>${isRepeatReport(r) ? '⚠ Повторний звіт.' : 'Увага.'}</b> По цьому обʼєкту за цей період є ще ${ov.length === 1 ? 'звіт' : 'звіти'}:<br>${ov.map(x => `<a href="#/report/${esc(x.id)}">${esc(repLine(x))}</a>`).join('<br>')}</div>` + h;
  if (canEditReport(r)) h += `<div class="row gap"><a class="btn primary" href="#/reportform/${esc(r.id)}">Редагувати</a></div>`;
  if (UI.savedRep && UI.savedRep.id === r.id && Date.now() - UI.savedRep.at < 180000) {
    const sv = UI.savedRep;
    h = `<div class="note okbox"><b>✅ ${sv.edit ? 'Зміни до звіту успішно збережено' : 'Ваш звіт успішно збережено'}</b><br>${esc(fmtDT(sv.at))}${MODE === 'live' && !navigator.onLine ? ' · <span class="warn">збережено на телефоні, надішлеться, коли зʼявиться інтернет</span>' : ''}</div>` + h;
  }
  return page('Звіт', h, '#/reports');
};

function fillFromBrigade(d) {
  const b = brigadeOf(ym(d.date), d.brigade);
  d.workers = brigadeMembers(b).filter(w => !onVacation(w, d.date));
  d.carId = b ? b.carId || '' : '';
  d.driverId = pickDriver(d.workers, d.carId);
  const gs = gensForCar(d.carId); d.genId = gs.own ? gs.list[0].id : ''; d.genRefuel = ''; d.genFuel = '';
}
function pickDriver(ws, carId) {
  return arr(ws).find(w => { const p = get('Персонал', w); return p && truthy(p.isDriver) && (!carId || !arr(p.carAccess).length || arr(p.carAccess).includes(carId)); }) || '';
}
function fillFromTask(d, t) {
  d.taskId = t.id; d.objectId = t.objectId; d.workType = t.workType;
  const ds = arr(t.diameters).length ? arr(t.diameters) : arr((get('Обʼєкти', t.objectId) || {}).diameter);
  d.vol = volFromDiameters(ds, d.vol || []);
}
/** Рядки обсягу з полів форми v_<i>_<ключ>; ключі видаляються з d. */
function volFromForm(d) {
  const rows = [];
  Object.keys(d).forEach(k => { const m = k.match(/^v_(\d+)_(\w+)$/); if (m) { (rows[+m[1]] = rows[+m[1]] || {})[m[2]] = d[k]; delete d[k]; } });
  return rows.filter(Boolean);
}
function volFromDiameters(list, old) { const r = arr(list).map(x => (old || []).find(v => String(v.d) === String(x)) || { d: String(x) }); return r.length ? r : [{ d: '' }]; }
function cleanVol(rows) {
  return rows.map(v => { const o = { d: String(v.d || '').trim() }; MKEYS.forEach(k => { if (num(v[k])) o[k] = num(v[k]); }); return o; })
    .filter(v => v.d || MKEYS.some(k => v[k]));
}
/** Попередній розрахунок матеріалів за нормами (оновлюється під час введення). */
function matPreviewHtml(rows) {
  rows = cleanVol(rows);
  if (!normsList().length) return '<p class="small mute">Норми витрат не задано (Ще → Норми витрат матеріалів) — вкажіть фактичну витрату вручну.</p>';
  const m = matByNorm(rows);
  const warn = rows.filter(v => v.d && normFor(v.d) && num(normFor(v.d).diameter) !== num(v.d)).map(v => `Ø${esc(v.d)} → норма Ø${esc(normFor(v.d).diameter)}`);
  const used = MAT.filter(x => m[x[0]]);
  return (used.length ? `<div class="matgrid">${used.map(x => `<span>${x[2]}</span><b>${fmtN3(m[x[0]])} ${x[3]}</b>`).join('')}</div>` : '<p class="small mute">Внесіть стики RT або PT — витрата порахується автоматично.</p>') +
    (warn.length ? `<p class="small warn">Немає точної норми: ${warn.join(', ')}</p>` : '');
}
const fmtN3 = n => (Math.round(n * 1000) / 1000).toLocaleString('uk-UA');
function updateMatPreview(f) { const el = $('#matprev', f); if (el) el.innerHTML = matPreviewHtml(volFromForm(formData(f))); }
function volBlock(d) {
  const rows = d.vol && d.vol.length ? d.vol : [{ d: '' }];
  const diams = [...new Set([...normsList().map(n => String(n.diameter)), ...arr((get('Обʼєкти', d.objectId) || {}).diameter).map(String)])];
  return `<datalist id="diams">${diams.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <fieldset class="f"><legend>Виконаний обсяг по діаметрах</legend>
    ${rows.map((v, i) => `<div class="volrow">
      <div class="row between"><label class="f dia"><span>Діаметр, мм</span><input name="v_${i}_d" type="number" inputmode="numeric" list="diams" value="${esc(v.d ?? '')}" placeholder="530"></label>
      ${rows.length > 1 ? `<button type="button" class="btn small danger" data-act="voldel" data-i="${i}" aria-label="Прибрати діаметр">✕</button>` : ''}</div>
      <div class="grid4">${METHODS.map(m => { const k = MKEY[m]; return `<label class="f"><span>${m} <small>${MU(k)}</small></span><input name="v_${i}_${k}" type="number" min="0" step="any" inputmode="decimal" value="${esc(v[k] ?? '')}"></label>`; }).join('')}</div></div>`).join('')}
    <button type="button" class="btn ghost small" data-act="voladd">+ діаметр</button>
    <p class="small mute">Облік: RT, VT-W, UT-W, PT, UTT, HB — у стиках; VT-S, UT-S — у дм².</p></fieldset>`;
}
function matBlock(d) {
  const man = arr(d.matManual);
  return `<fieldset class="f"><legend>Матеріали за нормою</legend><div id="matprev">${matPreviewHtml(d.vol || [])}</div>
    <details ${man.length ? 'open' : ''}><summary class="small">Фактична витрата, якщо відрізняється від норми</summary>
    <div class="grid3">${MAT.map(([k, , name, unit]) => fNum(name + ', ' + unit, k, man.includes(k) ? d[k] : '', { ph: 'за нормою' })).join('')}</div></details></fieldset>`;
}
/** Блок електростанції: вид палива, заправлено, залишок у баку, час роботи на залишку, мотогодини, залишок після. */
const hhmm = h => { const t = Math.round(num(h) * 60); return Math.floor(t / 60) + ' год ' + String(t % 60).padStart(2, '0') + ' хв'; };
function genBlock(d, src) {
  const gs = gensForCar(d.carId);
  const opts = gs.list.map(g => [g.id, g.name + (genCarId(g) && genCarId(g) === d.carId ? ' · в авто' : '')]);
  const g = get('Генератори', d.genId);
  return `<fieldset class="f"><legend>Електростанція</legend>
    ${fSel('Станція', 'genId', opts, d.genId, { none: 'не використовувалась', re: true, hint: d.carId ? (gs.own ? 'закріплена за вибраним авто' : 'за цим авто електростанцію не закріплено') : '' })}
    ${g ? `<div class="grid2">${fSel('Вид палива', 'genFuel', FUELS, d.genFuel || g.fuel || FUELS[0])}${fNum('Заправлено, л', 'genRefuel', d.genRefuel, { ph: '0' })}</div>
    <div class="grid2"><label class="f"><span>Залишок в баку, л</span><input id="gAvail" readonly tabindex="-1" class="ro"></label>
      <label class="f"><span>Час роботи на залишку</span><div class="ro-row"><input id="gHours" readonly tabindex="-1" class="ro"><button type="button" class="btn small ghost" data-act="genfill" title="Підставити в мотогодини">↓</button></div><small id="gHoursHm"></small></label></div>
    <div class="grid2">${fNum('Мотогодини за день', 'genHours', d.genHours)}<label class="f"><span>Залишок після роботи, л</span><input id="gAfter" readonly tabindex="-1" class="ro"></label></div>
    <div id="genprev" class="small"></div>` : ''}</fieldset>`;
}
function updateGenPreview(f) {
  if (!f || !$('#gAvail', f)) return;
  const d = formData(f); const src = f.dataset.id && f.dataset.id !== 'new' ? get('Звіти', f.dataset.id) : null;
  const x = genDay(d.genId, d.genHours, d.genRefuel, d.date, src ? src.id : '', src ? num(src.updatedAt) : Infinity);
  if (!x) return;
  $('#gAvail', f).value = fmtN3(x.avail);
  $('#gHours', f).value = x.norm ? fmtN3(x.hoursAvail) + ' год' : 'норма не задана';
  $('#gHoursHm', f).textContent = x.norm ? '≈ ' + hhmm(x.hoursAvail) + ' при ' + fmtN3(x.norm) + ' л/год' : '';
  const a = $('#gAfter', f); a.value = fmtN3(x.after); a.classList.toggle('bad', x.after < 0); a.classList.toggle('ok', x.after === 0 && num(d.genHours) > 0);
  $('#genprev', f).innerHTML = (x.need ? `<p class="bad">Пального не вистачає: ${fmtN3(x.need)} л. Заправте щонайменше ${fmtN3(x.need)} л або зменшіть мотогодини.</p>` : '') +
    `<p class="mute">До заправки в баку: ${fmtN3(x.bal)} л · витрата за день: ${fmtN3(x.cons)} л · мотогодини станції всього: ${fmtN(x.motoAfter)}</p>`;
}
ACTS.genfill = () => {
  const f = $('form[data-form=report]'); const d = formData(f); const src = f.dataset.id && f.dataset.id !== 'new' ? get('Звіти', f.dataset.id) : null;
  const x = genDay(d.genId, 0, d.genRefuel, d.date, src ? src.id : '', src ? num(src.updatedAt) : Infinity);
  if (!x || !x.norm) return toast('Для станції не задано норму витрати');
  $('input[name=genHours]', f).value = x.hoursAvail; UI.dirty = true; updateGenPreview(f);
};
function volAct(fn) {
  const f = $('form[data-form=report]'); if (!f) return;
  const key = 'report:' + (f.dataset.id || 'new');
  const d = { ...(UI.draft[key] || {}), ...formData(f) };
  const v = volFromForm(d); d.vol = v.length ? v : (d.vol || []);
  fn(d); UI.draft[key] = d; UI.dirty = false; render(); UI.dirty = true;
}
ACTS.newrepanyway = () => { UI.allowNewRep = true; delete UI.draft['report:new']; render(); };
ACTS.voladd = () => volAct(d => d.vol.push({ d: '' }));
ACTS.voldel = ds => volAct(d => d.vol.splice(Number(ds.i), 1));
/** Чи змінено в редагованому звіті дату, бригаду, обʼєкт або характер (переїзд). */
const moved_ = (src, d) => src.date !== d.date || src.objectId !== d.objectId || String(src.brigade) !== String(d.brigade) || truthy(src.travel) !== !!d.travel;
/** Відкрити раніше поданий звіт: на редагування (якщо можна) або на перегляд; чернетку нового звіту скинути. */
function openEarlierReport(r, draftKey) {
  if (draftKey) delete UI.draft[draftKey];
  UI.dirty = false;
  toast('Звіт за цей період уже подано — відкрито раніше поданий');
  go(canEditReport(r) ? '#/reportform/' + r.id : '#/report/' + r.id);
}
function autoTask(d) {
  const tks = tasksOn(d.date).filter(t => String(t.brigade) === String(d.brigade));
  if (tks.length === 1) fillFromTask(d, tks[0]); else d.taskId = '';
}

ROUTES.reportform = (id = 'new') => {
  if (!canReport()) return denied();
  if (UI.savingRep) return page('Звіт', '<p class="mute center">Зберігаю звіт…</p>', '#/reports');
  const key = 'report:' + id;
  const src = id !== 'new' ? get('Звіти', id) : null;
  if (id !== 'new' && !src) return notFound();
  if (src && !canEditReport(src)) return denied();
  let d = UI.draft[key];
  if (!src && !d && !UI.allowNewRep) {
    const mb = myBrigade(today());
    const ex = mb ? brigDayReports(today(), mb.num) : [];
    if (ex.length) {
      const h = `<div class="note warn"><b>⚠ Звіт вашої бригади за сьогодні (${uaDate(today())}) вже надіслано.</b><br>Новий бланк не створюється — відкрийте наявний звіт і внесіть зміни. Автор звіту і всі, хто вносить зміни, фіксуються.</div>` +
        ex.map(r => card(`${esc(objShort(r.objectId))}${truthy(r.travel) ? ' · переїзд' : ''}`, kv([['Створив', esc(repAuthor(r)) + ', ' + esc(fmtDT(repWhen(r)))], ['Остання зміна', repEditLog(r).length ? esc(repEditLog(r).slice(-1)[0].name) + ', ' + esc(fmtDT(repEditLog(r).slice(-1)[0].at)) : '']]) +
          `<div class="row gap">${canEditReport(r) ? `<a class="btn primary" href="#/reportform/${esc(r.id)}">✏️ Редагувати існуючий звіт</a>` : ''}<a class="btn ghost" href="#/report/${esc(r.id)}">Переглянути</a></div>`)).join('') +
        `<p class="small mute">Бригада сьогодні працювала ще на іншому обʼєкті або був переїзд? <button type="button" class="btn small ghost" data-act="newrepanyway">Новий звіт по іншому обʼєкту</button></p>`;
      return page('Щоденний звіт', h, '#/reports');
    }
  }
  if (!src && !d) UI.allowNewRep = false;
  if (!d) {
    if (src) d = { ...src, workers: arr(src.workers), vol: volRows(src).map(v => ({ ...v })), matManual: arr(src.matManual), travel: truthy(src.travel), travelWork: !truthy(src.travel) && truthy(src.travelWork) };
    else {
      const date = today(), mb = myBrigade(date);
      const me = get('Персонал', ME.personId) || {};
      d = { date, brigade: mb ? String(mb.num) : '1', schedule: me.schedule || '8', travel: false };
      fillFromBrigade(d); autoTask(d);
      if (!d.vol) d.vol = [{ d: '' }];
    }
    UI.draft[key] = d;
  }
  const tks = tasksOn(d.date).filter(t => String(t.brigade) === String(d.brigade));
  const travel = truthy(d.travel);
  let body =
    `<div class="grid2">${fInp('Дата', 'date', d.date, { type: 'date', req: true, re: true })}
     ${fSel('Бригада', 'brigade', BRIGADES.map(n => [n, brName(n)]), d.brigade, { req: true, re: true })}</div>
     ${fSel('Завдання', 'taskId', tks.map(t => [t.id, taskLabel(t) + ' (' + uaDate(t.dateFrom) + '–' + uaDate(t.dateTo) + ')']), d.taskId, { none: tks.length ? '— без привʼязки —' : 'на цю дату завдань немає', re: true })}
     ${fSel('Обʼєкт', 'objectId', objectsSorted().map(o => [o.id, o.name || o.short]), d.objectId, { req: true, none: '— оберіть обʼєкт —', re: true })}
     ${d.objectId && get('Обʼєкти', d.objectId) ? `<p class="small objfull">${esc((get('Обʼєкти', d.objectId) || {}).name || objShort(d.objectId))}</p>` : ''}
     <div class="grid2 trvchk">${fChk('Переїзд між обʼєктами (виконання робіт відсутнє)', 'travel', travel, { re: true })}
     ${fChk('Переїзд між обʼєктами з виконанням робіт', 'travelWork', !travel && truthy(d.travelWork), { re: true })}</div>
     ${!travel && truthy(d.travelWork) ? '<p class="small mute">День переїзду, коли бригада ще й виконувала роботи: обсяги, матеріали й електростанція заповнюються як звичайно, а в табелях і реєстрі день позначається як переїзд з виконанням робіт.</p>' : ''}
     <div class="grid2">${fSel('Графік роботи', 'schedule', [['8', '8 год (08–17)'], ['11', '11 год (07–19)']], d.schedule)}
     ${fSel('Вид робіт', 'workType', WORK_TYPES, d.workType, { none: '—' })}</div>
     ${(() => {
       const mem = brigadeMembers(brigadeOf(ym(d.date), d.brigade));
       const ids = [...new Set([...mem, ...arr(d.workers)])];
       const list = ids.length ? ids.map(id => get('Персонал', id)).filter(Boolean) : staff().filter(p => p.role !== 'відвідувач');
       return fMulti('Працівники на обʼєкті (склад бригади)', 'workers', list.map(p => [p.id, shortName(p.pib) + (!mem.includes(p.id) && mem.length ? ' (не з бригади)' : '')]), d.workers, { re: true }) +
         (mem.length ? '' : '<p class="small warn">Склад бригади на цей місяць не призначено — показано всіх працівників.</p>');
     })()}
     <div class="grid2">${fSel('Автомобіль', 'carId', carOpts(), d.carId, { none: 'без авто', re: true })}
     ${fSel('Водій', 'driverId', arr(d.workers).map(w => [w, shortName(personName(w))]), d.driverId, { none: '—', hint: 'водію не нараховується особливий характер' })}</div>
     <div class="grid3">${fNum('Пробіг за день, км', 'km', d.km)}${fNum('з них у важких дорожніх умовах, км', 'kmHeavy', d.kmHeavy)}${fNum('Автономний обігрівач, год', 'heaterH', d.heaterH)}</div>
     ${d.carId && get('Авто', d.carId) ? `<p class="small mute">Норми на ${uaDate(d.date)} (${seasonName(d.date)}): ${fmtN3(carNorm(get('Авто', d.carId), d.date))} л/100 км · важкі умови ${fmtN3(carNormHeavy(get('Авто', d.carId), d.date))} л/100 км · обігрівач ${fmtN3(num(get('Авто', d.carId).heaterLh))} л/год</p>` : ''}`;
  if (!travel) {
    body += volBlock(d) + genBlock(d, src);
  }
  const onVac = arr(d.workers).filter(w => onVacation(w, d.date));
  const ov = repOverlaps({ ...d, summary: src && src.summary, periodFrom: src && src.periodFrom, travel }, src ? src.id : '');
  const firstSame = ov.find(x => String(x.brigade) === String(d.brigade));
  // повторний звіт тієї ж бригади за той самий період не створюється — відкривається раніше поданий
  if (firstSame && !src) { setTimeout(() => openEarlierReport(firstSame, key), 0); return page('Звіт', '<p class="mute center">Відкриваю раніше поданий звіт…</p>', '#/reports'); }
  if (ov.length) {
    const sameBr = ov.some(x => String(x.brigade) === String(d.brigade));
    body = `<div class="note ${sameBr ? 'bad' : 'warn'}"><b>${sameBr ? '⚠ Звіт цієї бригади по цьому обʼєкту за цю дату вже подано.' : 'По цьому обʼєкту за цю дату вже є звіт іншої бригади.'}</b><br>${ov.map(x => `<a href="#/report/${esc(x.id)}">${esc(repLine(x))}</a>`).join('<br>')}${sameBr ? '<br>Якщо треба щось виправити — відкрийте наявний звіт і відредагуйте його.' : ''}</div>` + body;
  }
  if (src) body = `<div class="note">✏️ Редагування звіту, створеного: <b>${esc(repAuthor(src))}</b>, ${esc(fmtDT(repWhen(src)))}.${repEditLog(src).length ? ` Останні зміни: ${esc(repEditLog(src).slice(-1)[0].name)}, ${esc(fmtDT(repEditLog(src).slice(-1)[0].at))}.` : ''} Ваші зміни буде зафіксовано (${esc(meShort())}).</div>` + body;
  if (onVac.length) body = `<div class="note warn">У відпустці на ${uaDate(d.date)}: ${onVac.map(w => esc(shortName(personName(w)))).join(', ')}. Перевірте склад.</div>` + body;
  body += fArea('Проблемні питання та затримки в роботі', 'problems', d.problems, { ph: 'Простої, відсутність фронту робіт, несправності…' }) + repPhotoField(key, src) + fArea('Примітка', 'note', d.note, { rows: 2 });
  return page(id === 'new' ? 'Новий звіт' : 'Редагування звіту', form('report', id, body, src ? { del: { t: 'Звіти', id, back: '#/reports' } } : {}), src ? '#/report/' + id : '#/reports');
};
// ── фото до звіту: прикріплення з телефону (камера або галерея)
const REPPH_PEND = {}; // key форми → [{id, file, url}] — ще не збережені фото
function repPhotoField(key, src) {
  return `<div class="f rphf"><span>Фото з місця робіт</span>
    <div class="rphgrid" id="rphgrid">${repPhotoGrid(key, src)}</div>
    <div class="row gap"><label class="btn ghost small rphbtn">📷 Зробити фото<input type="file" accept="image/*" capture="environment" data-rph="${esc(key)}" hidden></label>
    <label class="btn ghost small rphbtn">🖼 З галереї<input type="file" accept="image/*" multiple data-rph="${esc(key)}" hidden></label></div>
    <small>Фото стискаються до 2000 px і зберігаються після натискання «Зберегти».</small></div>`;
}
function repPhotoGrid(key, src) {
  const have = src ? repPhotos(src.id) : [];
  const pend = REPPH_PEND[key] || [];
  if (!have.length && !pend.length) return '<span class="small mute">Фото не додано</span>';
  return have.map(p => `<div class="rph"><img class="rphimg" data-ph="${esc(p.id)}" alt="фото" data-act="rphview" data-id="${esc(p.id)}">${canDelRepPh(p) ? `<button type="button" class="rphx" data-act="rphdel" data-id="${esc(p.id)}" data-key="${esc(key)}" aria-label="Видалити фото">×</button>` : ''}</div>`).join('') +
    pend.map(x => `<div class="rph pend"><img src="${x.url}" alt="нове фото"><span class="rphnew">нове</span><button type="button" class="rphx" data-act="rphunpend" data-id="${esc(x.id)}" data-key="${esc(key)}" aria-label="Прибрати фото">×</button></div>`).join('');
}
const canDelRepPh = p => isLead() || (p.authorId && p.authorId === ME.personId);
function refreshRepGrid(key) {
  const g = $('#rphgrid'); if (!g) return;
  const id = key.split(':')[1]; g.innerHTML = repPhotoGrid(key, id && id !== 'new' ? get('Звіти', id) : null); loadRepPhotos();
}
document.addEventListener('change', e => {
  const el = e.target; if (!el.dataset || !el.dataset.rph || !el.files || !el.files.length) return;
  e.stopImmediatePropagation();
  const key = el.dataset.rph, list = REPPH_PEND[key] || (REPPH_PEND[key] = []);
  let bad = 0;
  [...el.files].forEach(f => { if (!/^image\//.test(f.type) && !/\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)) { bad++; return; } list.push({ id: uid(), file: f, url: URL.createObjectURL(f) }); });
  el.value = ''; UI.dirty = true;
  if (bad) toast('Пропущено файлів (не фото): ' + bad);
  refreshRepGrid(key);
}, true);
ACTS.rphunpend = d => { const l = REPPH_PEND[d.key] || []; const i = l.findIndex(x => x.id === d.id); if (i >= 0) { URL.revokeObjectURL(l[i].url); l.splice(i, 1); } refreshRepGrid(d.key); };
ACTS.rphdel = async d => { if (!await ask('Видалити це фото зі звіту?', 'Видалити')) return; await remove('Протоколи', d.id); toast('Фото видалено'); refreshRepGrid(d.key); };
ACTS.rphview = d => {
  const url = PHCACHE.get(d.id); if (!url) return;
  const p = get('Протоколи', d.id) || {};
  const ov = document.createElement('div'); ov.className = 'phov';
  ov.innerHTML = `<img src="${url}" alt="фото"><p>${uaDate(p.date)}${p.enteredBy ? ' · ' + esc(p.enteredBy) : ''}</p><div class="row gap"><button type="button" class="btn" data-act="protodl" data-id="${esc(p.id)}">⬇ Зберегти</button><button type="button" class="btn">Закрити</button></div>`;
  ov.onclick = e => { if (!e.target.closest('[data-act]')) ov.remove(); }; document.body.appendChild(ov);
};
function loadRepPhotos() {
  document.querySelectorAll('img.rphimg:not([src])').forEach(async img => {
    const id = img.dataset.ph; if (PHCACHE.has(id)) { img.src = PHCACHE.get(id); return; }
    const p = get('Протоколи', id); if (!p) return;
    try { const f = await getRowFile('Протоколи', p); const url = 'data:' + f.mime + ';base64,' + f.data; PHCACHE.set(id, url); img.src = url; }
    catch (e) { img.alt = DB.upTasks.has(id) ? '⏳ відправляється' : 'фото недоступне'; img.classList.add('phmiss'); }
  });
}
/** Після збереження звіту: створює записи фото і ставить файли в чергу на Диск. */
async function saveRepPhotos(key, rep) {
  const l = REPPH_PEND[key] || []; if (!l.length) return 0;
  let n = 0;
  for (const x of l) {
    try {
      const row = await save('Протоколи', { method: REPPH_METHOD, number: '', date: rep.date, objectId: rep.objectId, taskId: rep.taskId || '', brigade: String(rep.brigade || ''), note: '', verBy: 'rep:' + rep.id, enteredBy: meShort(), authorId: ME.personId || '' });
      await queueProto(row.id, x.file); n++;
    } catch (e) { toast('Фото не додано: ' + e.message); }
    URL.revokeObjectURL(x.url);
  }
  delete REPPH_PEND[key];
  return n;
}

ONCHANGE.report = (d, f) => {
  // два види переїзду взаємовиключні
  if (f === 'travel' && d.travel) d.travelWork = false;
  if (f === 'travelWork' && d.travelWork) d.travel = false;
  const v = volFromForm(d); if (v.length) d.vol = v;
  if (f === 'date' || f === 'brigade') { fillFromBrigade(d); autoTask(d); }
  if (f === 'taskId') { const t = get('Завдання', d.taskId); if (t) fillFromTask(d, t); }
  if (f === 'carId') { const gs = gensForCar(d.carId); d.genId = gs.own ? gs.list[0].id : ''; d.genRefuel = ''; d.genFuel = ''; }
  if (f === 'genId') { d.genRefuel = ''; d.genFuel = ''; }
  if (f === 'carId' || f === 'workers') { if (!arr(d.workers).includes(d.driverId)) d.driverId = ''; d.driverId = d.driverId || pickDriver(d.workers, d.carId); }
};
FORMS.report = async (d, id) => {
  if (!need(d, [['date', 'дата'], ['brigade', 'бригада'], ['objectId', 'обʼєкт'], ['workers', 'працівники']])) return;
  if (d.date > today()) return toast('Звіт не можна подати на майбутню дату');
  if (num(d.kmHeavy) > num(d.km)) return toast('Пробіг у важких дорожніх умовах не може перевищувати загальний пробіг');
  const src = id !== 'new' ? get('Звіти', id) : null;
  const moved = !src || moved_(src, d);
  const ov = moved ? repOverlaps({ ...d, travel: !!d.travel, summary: src && src.summary, periodFrom: src && src.periodFrom }, src ? src.id : '') : [];
  const firstSame = ov.find(x => String(x.brigade) === String(d.brigade));
  if (firstSame) {
    // повторний звіт тієї ж бригади не зберігається — перехід до раніше поданого
    await ask(`По обʼєкту «${objShort(d.objectId)}» за ${uaDate(d.date)} бригада вже подала звіт:\n• ${repLine(firstSame)}\n\nПовторний звіт не створюється — відкриваю раніше поданий звіт, внесіть зміни в нього.`, 'Відкрити звіт', 'Закрити');
    return openEarlierReport(firstSame, 'report:' + id);
  }
  if (ov.length && !await ask(`По обʼєкту «${objShort(d.objectId)}» за ${uaDate(d.date)} уже є звіт іншої бригади:\n` + ov.map(x => '• ' + repLine(x)).join('\n') + '\n\nПодати звіт вашої бригади?', 'Подати')) return;
  const vol = cleanVol(volFromForm(d));
  const row = { ...(src || {}), ...d, travel: !!d.travel };
  row.travelWork = !row.travel && !!d.travelWork;
  // обсяги по діаметрах + загальні суми по методах (для моніторингу й табелів)
  row.vol = vol;
  row.diameters = vol.map(v => v.d).filter(Boolean);
  MKEYS.forEach(k => { row[k] = vol.reduce((s, v) => s + num(v[k]), 0) || ''; });
  // матеріали: фактичні, якщо вписані, інакше — за нормами
  const norm = matByNorm(vol);
  row.matManual = MAT.map(m => m[0]).filter(k => (d[k] !== '' && d[k] !== undefined) || (d[k] === undefined && src && arr(src.matManual).includes(k)));
  MAT.forEach(([k]) => { row[k] = row.matManual.includes(k) ? num(d[k] !== undefined ? d[k] : src[k]) : (norm[k] || ''); });
  // електростанція: заправка «під нуль», якщо не вписано інше
  if (row.genId && !row.travel) {
    const g = genDay(row.genId, row.genHours, d.genRefuel, row.date, src ? src.id : '', src ? num(src.updatedAt) : Infinity);
    if (g && g.need && !await ask(`Пального в баку не вистачає на ${fmtN(num(row.genHours))} мотогод: бракує ${fmtN3(g.need)} л. Зберегти так?`)) return;
    row.genRefuel = g ? g.refuel : 0; row.genFuel = d.genFuel || (get('Генератори', row.genId) || {}).fuel || '';
  } else { row.genRefuel = ''; row.genFuel = ''; if (!row.genId) row.genHours = ''; }
  if (row.travel) { [...MKEYS, 'meters', ...MAT.map(m => m[0]), 'ptMat', 'genId', 'genHours', 'genRefuel', 'genFuel'].forEach(k => (row[k] = '')); row.vol = []; row.diameters = []; row.matManual = []; }
  const now = Date.now();
  if (!src) { row.authorId = ME.personId || ''; row.createdAt = now; row.editLog = '[]'; delete row.id; }
  else {
    if (!num(row.createdAt)) row.createdAt = num(src.updatedAt) || now;
    const log = repEditLog(src); log.push({ id: ME.personId || '', name: meShort(), at: now });
    row.editLog = JSON.stringify(log.slice(-30));
  }
  UI.savingRep = true; // поки зберігається — форма не перемальовується (інакше спрацює перехід до «вже поданого» звіту)
  let saved;
  try { saved = await save('Звіти', row); } finally { UI.savingRep = false; }
  const nph = await saveRepPhotos('report:' + id, saved);
  delete UI.draft['report:' + id]; UI.dirty = false; UI.allowNewRep = false;
  UI.savedRep = { id: saved.id, at: now, edit: !!src };
  toast((src ? 'Зміни до звіту успішно збережено' : 'Ваш звіт успішно збережено') + (nph ? ' · фото: ' + nph : '') + ' · ' + fmtDT(now));
  go('#/report/' + saved.id);
};

// ═════════ МОНІТОРИНГ ═════════
function period(per, d) {
  if (per === 'day') return [d, d, uaDate(d)];
  if (per === 'month') return [ym(d) + '-01', monthEnd(ym(d)), monthName(ym(d))];
  return [d.slice(0, 4) + '-01-01', d.slice(0, 4) + '-12-31', d.slice(0, 4) + ' рік'];
}
/** Excel: перелік обʼєктів за місяць / рік — просвічені стики RT і витрата матеріалів (плівка, реактиви RT, матеріали PT). */
ACTS.monxls = async d => {
  const per = d.k === 'year' ? 'year' : 'month';
  const [a, b, label] = period(per, UI.mdate || today());
  const reps = reportsIn(a, b);
  if (!reps.length) return toast('За ' + label + ' звітів немає');
  toast('Формую Excel…');
  try {
    await loadExcel();
    const wb = wbNew();
    const r3 = x => Math.round(x * 1000) / 1000, r1 = x => Math.round(x * 10) / 10;
    const ws = sheet(wb, 'Обʼєкти', true);
    const C = 13;
    widths(ws, [5, 30, 44, 16, 10, 8, 11, 11, 11, 11, 11, 11, 11]);
    let r = 1;
    if (org()) r = line(ws, r, org(), C, { size: 11 });
    r = line(ws, r, 'ПЕРЕЛІК ОБʼЄКТІВ: ПРОСВІЧЕНІ СТИКИ ТА ВИТРАТА МАТЕРІАЛІВ', C, { bold: true, size: 13 });
    r = line(ws, r, lab() + ' · ' + (per === 'year' ? label : 'за ' + label) + ' (' + periodText(a, b) + ')', C);
    r++;
    const ids = [...new Set(reps.map(x => x.objectId).filter(Boolean))];
    const rows = ids.map(id => {
      const rs = reps.filter(x => x.objectId === id), q = agg(rs), o = get('Обʼєкти', id) || {};
      const brs = [...new Set(rs.map(x => x.brigade).filter(Boolean))].sort().map(n => 'Б' + n).join(', ');
      return { o, short: o.short || objShort(id), q, brs };
    }).sort((x, y) => y.q.rt - x.q.rt || String(x.short).localeCompare(String(y.short), 'uk'));
    const tot = agg(reps);
    const cols = q => [r1(q.rt), r1(q.film), r3(q.dev), r3(q.fix), r3(q.pts), r3(q.ptp), r3(q.ptd)];
    const body = rows.map((x, i) => [i + 1, x.short, x.o.name || '', [x.o.lvumg ? x.o.lvumg + ' ЛВУМГ' : '', x.o.settlement].filter(Boolean).join(', '), x.brs, x.q.days.size, ...cols(x.q)]);
    body.push(['', 'Разом', '', '', '', tot.days.size, ...cols(tot)]);
    r = grid(ws, r, ['№', 'Обʼєкт', 'Повна назва', 'ЛВУМГ / населений пункт', 'Бригади', 'Днів робіт', 'Просвічено стиків (RT), шт.', 'Рентгенплівка, дм²', 'Проявник RT, л', 'Фіксаж RT, л', 'Розчинник PT, л', 'Пенетрант PT, л', 'Проявник PT, л'],
      body, { left: [1, 2, 3], boldLast: true, hh: 46 });
    if (per === 'year') {
      const wm = sheet(wb, 'По місяцях', true);
      widths(wm, [16, 8, 11, 11, 11, 11, 11, 11, 11]);
      let k = line(wm, 1, 'ПРОСВІЧЕНІ СТИКИ ТА ВИТРАТА МАТЕРІАЛІВ ПО МІСЯЦЯХ · ' + label, 9, { bold: true, size: 13 });
      k++;
      const ms = Array.from({ length: 12 }, (_, i) => a.slice(0, 4) + '-' + String(i + 1).padStart(2, '0'));
      const mrows = ms.map(m => { const q = agg(reps.filter(x => String(x.date).slice(0, 7) === m)); return [monthName(m), q.days.size, ...cols(q)]; });
      mrows.push(['Разом', tot.days.size, ...cols(tot)]);
      k = grid(wm, k, ['Місяць', 'Днів робіт', 'Просвічено стиків (RT), шт.', 'Рентгенплівка, дм²', 'Проявник RT, л', 'Фіксаж RT, л', 'Розчинник PT, л', 'Пенетрант PT, л', 'Проявник PT, л'], mrows, { left: [0], boldLast: true, hh: 46 });
    }
    signs(ws, r, C, head());
    const name = ('Обʼєкти_стики_матеріали_' + (per === 'year' ? a.slice(0, 4) : a.slice(5, 7) + '.' + a.slice(0, 4)) + '.xlsx').replace(/[\\/:*?"<>|]/g, '_');
    const buf = await wb.xlsx.writeBuffer();
    const res = await saveFile(name, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    toast(res === 'declined' ? 'Збереження скасовано' : 'Файл збережено: ' + name);
  } catch (e) { console.error(e); toast('Не вдалося сформувати Excel: ' + e.message); }
};
ACTS.mshift = d => {
  const per = ['month', 'year'].includes(UI.mper) ? UI.mper : 'day', cur = UI.mdate || today(), k = Number(d.k);
  let nx = per === 'day' ? addDays(cur, k) : per === 'month' ? addMonths(ym(cur), k) + '-01' : (Number(cur.slice(0, 4)) + k) + '-01-01';
  // майбутній період не вибирається
  if (per === 'day' && nx > today()) nx = today();
  if (per === 'month' && ym(nx) > ym(today())) nx = ym(today()) + '-01';
  if (per === 'year' && nx.slice(0, 4) > today().slice(0, 4)) nx = today().slice(0, 4) + '-01-01';
  UI.mdate = nx;
  render();
};

ROUTES.mon = () => {
  const per = ['month', 'year'].includes(UI.mper) ? UI.mper : 'day'; UI.mper = per;
  let d = UI.mdate || today();
  if (d > today()) d = UI.mdate = today();
  const [a, b, label] = period(per, d);
  const atEnd = per === 'day' ? d >= today() : per === 'month' ? ym(d) >= ym(today()) : d.slice(0, 4) >= today().slice(0, 4);
  const reps = reportsIn(a, b);
  const s = agg(reps);
  let h = seg('mper', [['day', 'Доба'], ['month', 'Місяць'], ['year', 'Рік']], per) +
    `<div class="monthnav"><button class="btn icon" data-act="mshift" data-k="-1">‹</button><b>${label}</b><button class="btn icon" data-act="mshift" data-k="1"${atEnd ? ' disabled title="Майбутній період недоступний"' : ''}>›</button></div>`;
  {
    const mm = ym(d), yy = d.slice(0, 4);
    h += `<div class="row gap wrap pmrow"><a class="btn ghost pmlink" href="#/protomon">📑 Моніторинг протоколів по обʼєктах ›</a>
      <button type="button" class="btn ghost pmlink" data-act="monxls" data-k="month" title="Обʼєкти за ${esc(monthName(mm))}: просвічені стики та витрата плівки, реактивів і пенетрантів (Excel)">⬇ Обʼєкти й матеріали за ${esc(monthName(mm))}</button>
      <button type="button" class="btn ghost pmlink" data-act="monxls" data-k="year" title="Обʼєкти за ${yy} рік: просвічені стики та витрата матеріалів (Excel)">⬇ Обʼєкти й матеріали за ${yy} рік</button></div>`;
  }
  h += kpis([
    ['люд-год', fmtN(s.manH)], ['особл. хар-р', fmtN(s.special)], ...METHODS.map((m, i) => [mHead(m), mVals(s)[i]]),
    ['км', fmtN(s.km)], ['пальне, л', fmtN(s.fuelTotal)], ['плівка, дм²', fmtN(s.film)], ['проявник, л', fmtN3(s.dev)], ['фіксаж, л', fmtN3(s.fix)], ['пенетранти, л', fmtN3(s.pts + s.ptp + s.ptd)], ['звітів', s.n]
  ]);

  if (per === 'day') {
    const tk = tasksOn(d);
    h += card('Стан бригад', table(['Бригада', 'Завдання', 'Звіт', 'Обсяг'], BRIGADES.map(n => {
      const t = tk.filter(x => +x.brigade === n); const rp = reps.filter(x => +x.brigade === n); const q = agg(rp);
      const mem = brigadeMembers(brigadeOf(ym(d), n) || {});
      const crew = mem.map(id => { const off = onVacation(id, d); return off ? `<span class="mute" title="у відпустці">${esc(shortName(personName(id)))} 🌴</span>` : esc(shortName(personName(id))); }).join(', ');
      return [`<b>${n === 5 ? '5 (рез.)' : n}</b>${crew ? `<div class="small brcrew">${crew}</div>` : '<div class="small mute">склад не призначено</div>'}`, t.map(x => esc(objShort(x.objectId))).join('<br>') || '—',
        rp.length ? rp.map(r => `<a href="#/report/${r.id}">${truthy(r.travel) ? 'переїзд' : '✓'}</a>`).join(' ') : (t.length ? '<span class="bad">немає</span>' : '—'),
        rp.length ? volText(q) : ''];
    })));
  }

  const byB = BRIGADES.map(n => { const q = agg(reps.filter(r => +r.brigade === n)); return [n === 5 ? '5 (рез.)' : n, q.days.size, fmtN(q.manH), fmtN(q.special), ...mVals(q)]; });
  if (per === 'day') {
    const off = staff().filter(p => p.role !== 'відвідувач' && onVacation(p.id, d));
    if (off.length) h += card('У відпустці', `<p class="small">${off.map(p => esc(shortName(p.pib)) + ' <span class="mute">до ' + uaDate(vacRange(onVacation(p.id, d))[1]) + '</span>').join(', ')}</p>`);
  }
  if (per !== 'day') h += card('По бригадах', table(['Бр.', 'Днів', 'Люд-год', 'Особл.', ...METHODS.map(mHead)], byB, 'num'));

  const prob = reps.filter(r => r.problems).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const tail = matCard(reps, per) + (prob.length ? card('Проблемні питання', prob.slice(0, 30).map(r => `<a class="item" href="#/report/${r.id}"><b>${uaDate(r.date)} · Б${esc(r.brigade)} · ${esc(objShort(r.objectId))}</b><p class="pre small">${esc(r.problems)}</p></a>`).join('')) : '');
  const objIds = [...new Set(reps.map(r => r.objectId))];
  if (objIds.length) {
    const rows = objIds.map(id => {
      const q = agg(reps.filter(r => r.objectId === id)); const o = get('Обʼєкти', id) || {};
      let plan = 0;
      if (per === 'month') plan = num(obj(o.monthly)[ym(d)]);
      if (per === 'year') plan = num(o['plan' + d.slice(0, 4)]);
      return { id, q, plan, name: o.short || '—' };
    }).sort((x, y) => y.q.manH - x.q.manH);
    h += card('По обʼєктах', table(['Обʼєкт', ...METHODS.map(mHead)],
      rows.map(r => [`<a href="#/object/${r.id}">${esc(r.name)}</a>`, ...mVals(r.q)]), 'num first'));
  }
  // за місяць і рік — витрати матеріалів і проблемні питання одразу після «По обʼєктах»
  if (per !== 'day') h += tail;

  if (per !== 'day') {
    const ppl = staff().filter(p => p.role !== 'відвідувач').map(p => {
      const mine = reps.filter(r => !isSummary(r) && arr(r.workers).includes(p.id));
      let hrs = 0, sp = 0; const days = new Set();
      mine.forEach(r => { const c = calc(r); hrs += c.h; days.add(r.date); if (r.driverId !== p.id) sp += c.specialPer; });
      return [esc(shortName(p.pib)), days.size, fmtN(hrs), fmtN(sp)];
    });
    h += card('По працівниках', table(['ПІБ', 'Днів', 'Годин', 'Особл. хар-р'], ppl, 'num first'));
  }

  if (per === 'month') {
    const days = dateRange(a, b); const vals = days.map(x => agg(reps.filter(r => r.date === x)).manH); const mx = Math.max(1, ...vals);
    h += card('Люд-години по днях', `<div class="chart">${days.map((x, i) => `<div title="${uaDate(x)}: ${vals[i]}"><i style="height:${vals[i] / mx * 100}%"></i><span>${+x.slice(8)}</span></div>`).join('')}</div>`);
  }
  if (per === 'year') {
    const rows = MONTHS.map((mn, i) => { const mm = d.slice(0, 4) + '-' + z2(i + 1); const q = agg(reps.filter(r => ym(r.date) === mm)); return [mn, fmtN(q.manH), fmtN(q.special), ...mVals(q)]; });
    h += card('По місяцях', table(['Місяць', 'Люд-год', 'Особл.', ...METHODS.map(mHead)], rows, 'num first'));
  }

  if (per === 'day') h += tail;
  return page('Моніторинг', h);
};

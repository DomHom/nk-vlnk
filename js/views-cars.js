/* Портал ВЛНК — автомобілі: документи (техпаспорт зі сканом, страховка, ОТК/техогляд),
   технічне обслуговування (журнал ТО з пробігом і наступним ТО), зауваження та проблеми. */
'use strict';

FILE_KIND['Авто'] = 'carfile'; KIND_TBL.carfile = 'Авто'; KIND_ACT.carfile = 'uploadcar';
const CAR_EV = 'ОбслуговуванняАвто'; // записи ТО (kind: 'то') і зауваження (kind: 'зауваження')
const carEvents = (cid, kind) => all(CAR_EV).filter(e => e.carId === cid && (!kind || e.kind === kind))
  .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || num(b.km) - num(a.km));
const lastTo = cid => carEvents(cid, 'то')[0] || null;
/** Орієнтовний пробіг: показник з останнього ТО + км зі щоденних звітів після нього. */
function carOdo(c) {
  const t = lastTo(c.id);
  const base = t ? num(t.km) : num(c.odoStart), from = t ? t.date : (c.odoDate || '');
  if (!base && !t) return null;
  const add = all('Звіти').filter(r => r.carId === c.id && !isSummary(r) && (!from || r.date > from)).reduce((s, r) => s + num(r.km), 0);
  return Math.round(base + add);
}
/** Стан наступного ТО: {cls, text}. */
function carToState(c) {
  const t = lastTo(c.id);
  if (!t) return { cls: 'mute', text: 'ТО не внесено' };
  const parts = [];
  let cls = 'ok';
  if (t.nextDate) { const v = validity(t.nextDate); parts.push('до ' + uaDate(t.nextDate) + (v.cls === 'bad' ? ' (прострочено)' : '')); if (v.cls === 'bad') cls = 'bad'; else if (daysBetween(today(), t.nextDate) <= 14 && cls === 'ok') cls = 'warn'; }
  if (num(t.nextKm)) {
    const odo = carOdo(c), left = odo == null ? null : num(t.nextKm) - odo;
    parts.push('на ' + fmtN(num(t.nextKm)) + ' км' + (left == null ? '' : left < 0 ? ` (перевищено на ~${fmtN(-left)} км)` : ` (лишилось ~${fmtN(left)} км)`));
    if (left != null && left < 0) cls = 'bad'; else if (left != null && left <= 1000 && cls === 'ok') cls = 'warn';
  }
  return { cls, text: parts.length ? 'наступне ТО ' + parts.join(', ') : 'наступне ТО не вказано' };
}
const carOpenNotes = cid => carEvents(cid, 'зауваження').filter(e => !truthy(e.resolved));
/** Попередження для головної (керівнику). */
function carAlerts() {
  const out = [];
  for (const c of all('Авто')) {
    const n = esc(c.name + (c.plate ? ' ' + c.plate : ''));
    for (const [k, l] of [['insTo', 'Страховка'], ['otkTo', 'ОТК (техогляд)']]) {
      if (!c[k]) continue; const v = validity(c[k]);
      if (v.cls !== 'ok' && daysBetween(today(), c[k]) <= 30) out.push({ cls: v.cls, href: '#/car/' + c.id, text: `${l}: ${n} — ${v.text}` });
    }
    const s = carToState(c); if (s.cls === 'bad' || s.cls === 'warn') out.push({ cls: s.cls, href: '#/car/' + c.id, text: `ТО: ${n} — ${esc(s.text)}` });
    const o = carOpenNotes(c.id).length; if (o) out.push({ cls: 'warn', href: '#/car/' + c.id, text: `Зауваження до авто ${n}: ${o}` });
  }
  return out;
}

// ───────── список автомобілів (усім працівникам) ─────────
ROUTES.cars = () => {
  if (isVisitor()) return denied();
  const list = all('Авто');
  const h = list.length ? list.map(c => {
    const ins = validity(c.insTo), otk = validity(c.otkTo), to = carToState(c), no = carOpenNotes(c.id).length;
    return `<a class="item" href="#/car/${esc(c.id)}"><div class="row between"><b>${esc(c.name)} ${esc(c.plate || '')}</b>${c.status ? badge(esc(c.status)) : ''}</div>
      <span class="small">${badge('Страховка ' + ins.text, ins.cls)} ${badge('ОТК ' + otk.text, otk.cls)} ${badge(to.text, to.cls)}${no ? ' ' + badge('⚠ зауважень: ' + no, 'warn') : ''}</span></a>`;
  }).join('') : empty('Автомобілів немає');
  return page('Автомобілі', card('Автомобілі · ' + list.length, h, isLead() ? `<a class="small" href="#/carform/new">+ додати</a>` : ''), '#/menu');
};

// ───────── картка автомобіля ─────────
ROUTES.car = id => {
  if (isVisitor()) return denied();
  const c = get('Авто', id); if (!c) return notFound();
  const lead = isLead();
  const ins = validity(c.insTo), otk = validity(c.otkTo), to = carToState(c), odo = carOdo(c);
  const pend = DB.upTasks.has(c.id), has = !!(c.file || c.fileId) || pend;
  let h = card(esc(c.name) + ' ' + esc(c.plate || ''), kv([
    ['Держ. номер', esc(c.plate || '')], ['SAP-номер', esc(c.sapNo || '')], ['Пальне', esc(c.fuel || '')], ['Стан', esc(c.status || '')],
    ['Орієнтовний пробіг', odo == null ? '' : '~' + fmtN(odo) + ' км'], ['Примітка', esc(c.note || '')]
  ]) + (lead ? `<a class="btn small ghost" href="#/carform/${esc(c.id)}">✏️ Редагувати дані</a>` : ''));
  h += card('Свідоцтво про реєстрацію (техпаспорт)', kv([['Серія', esc(c.regSeries || '')], ['Номер', esc(c.regNo || '')]]) +
    `<div class="row gap order">${has ? `<button type="button" class="btn small primary" data-act="carscan" data-id="${esc(c.id)}">⬇ Скан техпаспорта</button>${c.fileName ? `<span class="small ordername">📄 ${esc(c.fileName)}</span>` : ''}` : '<span class="small mute">скан не додано</span>'}
     ${pend ? badge('⏳ відправляється', 'warn') : ''}
     ${lead ? `<label class="btn small ${has ? 'ghost' : 'primary'} upl">${has ? 'Замінити скан' : '⬆ Додати скан'}<input type="file" accept="application/pdf,image/*" data-carup="${esc(c.id)}"></label>` : ''}</div>`);
  h += card('Страховка (поліс ОСЦПВ)', kv([['Номер поліса', esc(c.insNo || '')], ['Дійсна до', c.insTo ? badge(ins.text, ins.cls) : ''], ['Хто оформив', esc(c.insBy || '')]]) || empty('Не внесено'));
  h += card('ОТК (обовʼязковий технічний контроль)', kv([['Номер протоколу / талона', esc(c.otkNo || '')], ['Дійсний до', c.otkTo ? badge(otk.text, otk.cls) : ''], ['Хто провів', esc(c.otkBy || '')]]) || empty('Не внесено'));
  const tos = carEvents(c.id, 'то');
  h += card('Технічне обслуговування', `<p>${badge(esc(to.text), to.cls)}</p>` + (tos.length ? tos.map(e => `<div class="item"><div class="row between"><b>${uaDate(e.date)} · ${num(e.km) ? fmtN(num(e.km)) + ' км' : 'пробіг не вказано'}</b>${lead ? `<a class="small" href="#/carto/${esc(c.id)}/${esc(e.id)}">змінити</a>` : ''}</div>
      ${e.works ? `<span class="small">${esc(e.works)}</span>` : ''}
      <span class="small mute">${[e.where ? 'де: ' + esc(e.where) : '', e.nextDate ? 'наступне — до ' + uaDate(e.nextDate) : '', num(e.nextKm) ? 'на ' + fmtN(num(e.nextKm)) + ' км' : '', e.by ? 'вніс ' + esc(e.by) : ''].filter(Boolean).join(' · ')}</span></div>`).join('') : empty('Записів про ТО ще немає')),
    lead ? `<a class="small" href="#/carto/${esc(c.id)}/new">+ запис про ТО</a>` : '');
  const notes = carEvents(c.id, 'зауваження');
  const open = notes.filter(e => !truthy(e.resolved)), done = notes.filter(e => truthy(e.resolved));
  const noteItem = e => `<div class="item"><div class="row between"><b>${uaDate(e.date)}</b>${truthy(e.resolved) ? badge('✓ усунено' + (e.resolvedAt ? ' ' + uaDate(e.resolvedAt) : ''), 'ok') : badge('не усунено', 'warn')}</div>
    <span>${esc(e.text || '')}</span><span class="small mute">${esc(e.by || '')}${e.resolvedNote ? ' · ' + esc(e.resolvedNote) : ''}</span>
    ${lead ? `<div class="row gap">${truthy(e.resolved) ? '' : `<button type="button" class="btn small primary" data-act="carnotedone" data-id="${esc(e.id)}">✓ Усунено</button>`}<a class="btn small ghost" href="#/carnote/${esc(c.id)}/${esc(e.id)}">Змінити</a></div>` : ''}</div>`;
  h += card('Зауваження та проблеми' + (open.length ? ' · ' + open.length : ''), (open.length ? open.map(noteItem).join('') : empty('Відкритих зауважень немає')) +
    (done.length ? `<details><summary class="small">Усунені · ${done.length}</summary>${done.map(noteItem).join('')}</details>` : ''),
    `<a class="small" href="#/carnote/${esc(c.id)}/new">+ додати зауваження</a>`);
  return page('Автомобіль', h, '#/cars');
};
ACTS.carscan = async d => {
  try {
    toast('Готую файл…');
    const f = await getRowFile('Авто', get('Авто', d.id));
    const r = await saveFile(f.name || 'Техпаспорт.pdf', fileToBlob(f));
    toast(r === 'declined' ? 'Збереження скасовано' : 'Завантажено: ' + (f.name || ''));
  } catch (e) { toast('Не вдалося: ' + e.message); }
};
document.addEventListener('change', async e => {
  const inp = e.target.closest && e.target.closest('input[data-carup]'); if (!inp || !inp.files[0]) return;
  try { const r = await queueRowFile('Авто', inp.dataset.carup, inp.files[0]); toast(r === 'saved' ? 'Скан збережено' : 'Скан у черзі на відправку'); render(); }
  catch (err) { toast('Не вдалося: ' + err.message); }
});

// ───────── форма автомобіля (з документами) ─────────
ROUTES.carform = (id = 'new') => {
  if (!isLead()) return denied();
  const src = id !== 'new' ? get('Авто', id) : null; const d = src || { fuel: 'ДП', status: 'в роботі' };
  const body = fInp('Марка / назва', 'name', d.name, { req: true }) +
    `<div class="grid3">${fInp('Держ. номер', 'plate', d.plate)}${fInp('SAP-номер', 'sapNo', d.sapNo, { mode: 'numeric' })}${fSel('Пальне', 'fuel', FUELS, d.fuel)}</div>
    <fieldset class="f"><legend>Свідоцтво про реєстрацію (техпаспорт)</legend>
      <div class="grid2">${fInp('Серія', 'regSeries', d.regSeries, { ph: 'напр. CXI' })}${fInp('Номер', 'regNo', d.regNo)}</div>
      <label class="f"><span>Скан техпаспорта${src && src.fileName ? ' — замінити файл' : ''}</span><input type="file" name="file" accept="application/pdf,image/*"><small>${src && src.fileName ? '📄 ' + esc(src.fileName) + ' · ' : ''}PDF або фото</small></label></fieldset>
    <fieldset class="f"><legend>Страховка (поліс ОСЦПВ)</legend>
      <div class="grid3">${fInp('Номер поліса', 'insNo', d.insNo)}${fInp('Дійсна до', 'insTo', d.insTo, { type: 'date' })}${fInp('Хто оформив', 'insBy', d.insBy, { ph: 'страхова компанія / працівник' })}</div></fieldset>
    <fieldset class="f"><legend>ОТК (техогляд)</legend>
      <div class="grid3">${fInp('Номер протоколу / талона', 'otkNo', d.otkNo)}${fInp('Дійсний до', 'otkTo', d.otkTo, { type: 'date' })}${fInp('Хто провів', 'otkBy', d.otkBy, { ph: 'суб’єкт перевірки' })}</div></fieldset>
    <fieldset class="f"><legend>Пробіг на початок обліку</legend>
      <div class="grid2">${fNum('Показник одометра, км', 'odoStart', d.odoStart)}${fInp('На дату', 'odoDate', d.odoDate, { type: 'date' })}</div>
      <small class="mute">Потрібно, лише поки немає записів про ТО: далі пробіг рахується від останнього ТО + км зі щоденних звітів.</small></fieldset>
    <fieldset class="f"><legend>Норми витрат палива</legend>
    <div class="grid2">${fNum('Літня норма, л/100 км', 'norm100', d.norm100)}${fNum('Зимова норма, л/100 км', 'norm100W', d.norm100W)}</div>
    <div class="grid2">${fNum('Важкі дорожні умови (літо), л/100 км', 'normHeavy', d.normHeavy)}${fNum('Важкі дорожні умови (зима), л/100 км', 'normHeavyW', d.normHeavyW)}</div>
    ${fNum('Робота автономного обігрівача, л/год', 'heaterLh', d.heaterLh)}
    <small class="mute">Порожня зимова норма — застосовується літня. Порожня норма для важких умов — застосовується звичайна норма сезону.</small></fieldset>
    ${fInp('Стан', 'status', d.status)}` + fArea('Примітка', 'note', d.note, { rows: 2 });
  return page('Автомобіль', form('car', id, body, src ? { del: { t: 'Авто', id, back: '#/cars' } } : {}), src ? '#/car/' + id : '#/cars');
};
FORMS.car = async (d, id, f) => {
  if (!need(d, [['name', 'назва']])) return;
  const inp = f && f.querySelector('input[name=file]'); const file = inp && inp.files[0]; delete d.file;
  const row = await save('Авто', { ...(get('Авто', id) || {}), ...d, id: id !== 'new' ? id : undefined });
  if (file) { try { await queueRowFile('Авто', row.id, file); } catch (e) { toast('Скан не додано: ' + e.message); } }
  UI.dirty = false; savedMsg('Збережено');
  if (DLG.el) dlgDone(); else go('#/car/' + row.id);
};

// ───────── запис про ТО ─────────
ROUTES.carto = (cid, eid = 'new') => {
  if (!isLead()) return denied();
  const c = get('Авто', cid); if (!c) return notFound();
  const src = eid !== 'new' ? get(CAR_EV, eid) : null;
  const odo = carOdo(c);
  const d = src || { date: today(), km: odo || '' };
  const body = `<p class="small"><b>${esc(c.name)} ${esc(c.plate || '')}</b>${odo != null ? ' · орієнтовний пробіг ~' + fmtN(odo) + ' км' : ''}</p>` +
    `<div class="grid2">${fInp('Дата проведення ТО', 'date', d.date, { type: 'date', req: true })}${fNum('Пробіг на момент ТО, км', 'km', d.km)}</div>` +
    fArea('Що зроблено', 'works', d.works, { rows: 2 }) + fInp('Де / хто проводив', 'where', d.where) +
    `<fieldset class="f"><legend>Наступне ТО</legend><div class="grid2">${fInp('Дата', 'nextDate', d.nextDate, { type: 'date' })}${fNum('Пробіг, км', 'nextKm', d.nextKm)}</div><small class="mute">Можна вказати дату, пробіг або обидва — нагадування спрацює за тим, що настане раніше.</small></fieldset>`;
  return page('Технічне обслуговування', form('carto', cid + '|' + eid, body, src ? { del: { t: CAR_EV, id: eid, back: '#/car/' + cid } } : {}), '#/car/' + cid);
};
FORMS.carto = async (d, id) => {
  const [cid, eid] = id.split('|');
  if (!need(d, [['date', 'дата']])) return;
  const src = eid !== 'new' ? get(CAR_EV, eid) : {};
  await save(CAR_EV, { ...src, ...d, carId: cid, kind: 'то', by: src.by || ME.name, id: eid !== 'new' ? eid : undefined });
  UI.dirty = false; savedMsg('Запис про ТО збережено');
  if (DLG.el) dlgDone(); else go('#/car/' + cid);
};

// ───────── зауваження та проблеми ─────────
ROUTES.carnote = (cid, eid = 'new') => {
  if (isVisitor()) return denied();
  const c = get('Авто', cid); if (!c) return notFound();
  const src = eid !== 'new' ? get(CAR_EV, eid) : null;
  if (src && !isLead() && src.byId !== ME.personId) return denied();
  const d = src || { date: today() };
  const body = `<p class="small"><b>${esc(c.name)} ${esc(c.plate || '')}</b></p>` + fInp('Дата', 'date', d.date, { type: 'date', req: true }) +
    fArea('Зауваження / проблема', 'text', d.text, { rows: 3, ph: 'що несправно, що потребує уваги' }) +
    (isLead() && src ? fChk('Усунено', 'resolved', d.resolved) + fInp('Як усунено', 'resolvedNote', d.resolvedNote) : '');
  return page('Зауваження до авто', form('carnote', cid + '|' + eid, body, src && isLead() ? { del: { t: CAR_EV, id: eid, back: '#/car/' + cid } } : {}), '#/car/' + cid);
};
FORMS.carnote = async (d, id) => {
  const [cid, eid] = id.split('|');
  if (!need(d, [['date', 'дата'], ['text', 'зауваження']])) return;
  const src = eid !== 'new' ? get(CAR_EV, eid) : {};
  const row = { ...src, ...d, carId: cid, kind: 'зауваження', by: src.by || ME.name, byId: src.byId || ME.personId, id: eid !== 'new' ? eid : undefined };
  if (truthy(d.resolved) && !truthy(src.resolved)) Object.assign(row, { resolvedAt: today(), resolvedBy: ME.name });
  if (!truthy(d.resolved) && 'resolved' in d) Object.assign(row, { resolvedAt: '', resolvedBy: '' });
  await save(CAR_EV, row);
  UI.dirty = false; savedMsg('Зауваження збережено');
  if (DLG.el) dlgDone(); else go('#/car/' + cid);
};
ACTS.carnotedone = async d => {
  const e = get(CAR_EV, d.id); if (!e) return;
  await save(CAR_EV, { ...e, resolved: true, resolvedAt: today(), resolvedBy: ME.name });
  savedMsg('Позначено як усунене'); render();
};

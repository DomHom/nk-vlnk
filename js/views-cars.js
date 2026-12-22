/* Портал ВЛНК — автомобілі та електрогенератори: документи (у т. ч. копії норм витрат палива, паспорт генератора) (техпаспорт зі сканом, страховка, ОТК/техогляд),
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
/** Аптечка і два вогнегасники: [ключ наявності, ключ терміну придатності, назва]. */
const CAR_SAFE = [['aidHas', 'aidTo', 'Аптечка'], ['ext1Has', 'ext1To', 'Вогнегасник № 1'], ['ext2Has', 'ext2To', 'Вогнегасник № 2']];
/** Стан одного засобу: {cls, text}. */
function carSafeState(c, [h, t]) {
  if (!truthy(c.safeSet)) return { cls: 'mute', text: 'не внесено' };
  if (!truthy(c[h])) return { cls: 'bad', text: 'відсутній' };
  return c[t] ? validity(c[t]) : { cls: 'warn', text: 'термін не вказано' };
}
/** Загальний стан аптечки й вогнегасників для списку. */
function carSafeSum(c) {
  if (!truthy(c.safeSet)) return { cls: 'mute', text: 'аптечка й вогнегасники не внесено' };
  const st = CAR_SAFE.map(x => carSafeState(c, x)), cls = st.some(x => x.cls === 'bad') ? 'bad' : st.some(x => x.cls === 'warn') ? 'warn' : 'ok';
  const have = CAR_SAFE.filter(([h]) => truthy(c[h])).length;
  return { cls, text: cls === 'ok' ? 'аптечка й вогнегасники ✓' : `аптечка/вогнегасники: ${have} з 3${st.some(x => x.cls === 'bad' && x.text !== 'відсутній') ? ', є прострочені' : ''}` };
}
/** Попередження для головної (керівнику). */
function carAlerts() {
  const out = [];
  for (const c of all('Авто')) {
    const n = esc(c.name + (c.plate ? ' ' + c.plate : ''));
    for (const [k, l] of [['insTo', 'Страховка'], ['otkTo', 'ОТК (техогляд)']]) {
      if (!c[k]) continue; const v = validity(c[k]);
      if (v.cls !== 'ok' && daysBetween(today(), c[k]) <= 30) out.push({ cls: v.cls, href: '#/car/' + c.id, text: `${l}: ${n} — ${v.text}` });
    }
    for (const x of CAR_SAFE) { const v = carSafeState(c, x); if (v.cls === 'bad' || (v.cls === 'warn' && c[x[1]] && daysBetween(today(), c[x[1]]) <= 30)) out.push({ cls: v.cls, href: '#/car/' + c.id, text: `${x[2]}: ${n} — ${v.text}` }); }
    const s = carToState(c); if (s.cls === 'bad' || s.cls === 'warn') out.push({ cls: s.cls, href: '#/car/' + c.id, text: `ТО: ${n} — ${esc(s.text)}` });
    const o = carOpenNotes(c.id).length; if (o) out.push({ cls: 'warn', href: '#/car/' + c.id, text: `Зауваження до авто ${n}: ${o}` });
  }
  return out;
}

// ───────── документи в слотах (норма витрат палива, паспорт генератора) ─────────
/** Блок файлу: назва, «Завантажити», для керівника — додати / замінити. */
function slotDocBlock(table, row, slot, label) {
  const [fUrl, fName, fId] = SLOT_F[slot], pend = slotPend(slot, row.id), has = !!(row[fUrl] || row[fId]) || pend;
  const off = String(row[fUrl] || '').startsWith('data:') || DB.cachedFiles.has(row[fId]) || DB.cachedFiles.has('local-' + slot + '-' + row.id);
  return `<div class="item"><b>${label}</b>${row[fName] ? `<span class="small ordername">📄 ${esc(row[fName])}${off ? ' <span class="ok">✓ офлайн</span>' : ''}</span>` : '<span class="small mute">файл не додано</span>'}
    <div class="row gap order">${has && !pend ? `<button type="button" class="btn small primary" data-act="slotdl" data-t="${esc(table)}" data-id="${esc(row.id)}" data-slot="${slot}">⬇ Завантажити</button>` : ''}
    ${pend ? badge('⏳ відправляється', 'warn') : ''}
    ${isLead() ? `<label class="btn small ${has ? 'ghost' : 'primary'} upl">${has ? 'Замінити файл' : '⬆ Додати (PDF / фото)'}<input type="file" accept="application/pdf,image/*" data-slotup="${esc(row.id)}" data-t="${esc(table)}" data-slot="${slot}"></label>` : ''}</div></div>`;
}
ACTS.slotdl = async d => {
  try {
    toast('Готую файл…');
    const f = await getSlotFile(d.t, get(d.t, d.id), d.slot);
    const r = await saveFile(f.name || 'Документ.pdf', fileToBlob(f));
    toast(r === 'declined' ? 'Збереження скасовано' : 'Завантажено: ' + (f.name || ''));
  } catch (e) { toast('Не вдалося: ' + e.message); }
};
document.addEventListener('change', async e => {
  const inp = e.target.closest && e.target.closest('input[data-slotup]'); if (!inp || !inp.files[0]) return;
  try { const r = await queueSlotFile(inp.dataset.t, inp.dataset.slotup, inp.dataset.slot, inp.files[0]); toast(r === 'saved' ? 'Файл збережено' : 'Файл у черзі на відправку'); render(); }
  catch (err) { toast('Не вдалося: ' + err.message); }
});
/** Поле вибору файлу у формі (зберігається після збереження картки). */
const slotInput = (name, label, row, slot) => `<label class="f"><span>${label}${row && row[SLOT_F[slot][1]] ? ' — замінити файл' : ''}</span><input type="file" name="${name}" accept="application/pdf,image/*"><small>${row && row[SLOT_F[slot][1]] ? '📄 ' + esc(row[SLOT_F[slot][1]]) + ' · ' : ''}PDF або фото</small></label>`;
async function formSlotFiles(f, table, id, pairs) {
  for (const [name, slot] of pairs) {
    const inp = f && f.querySelector(`input[name=${name}]`), file = inp && inp.files[0];
    if (file) { try { await queueSlotFile(table, id, slot, file); } catch (e) { toast('Файл не додано: ' + e.message); } }
  }
}
const genTitle = g => [g.brand, g.model].filter(Boolean).join(' ') || g.name || 'Електрогенератор';
const docMark = (row, slot, t) => (row[SLOT_F[slot][2]] || row[SLOT_F[slot][0]] || slotPend(slot, row.id)) ? badge('📄 ' + t, 'ok') : badge(t + ' — немає', 'mute');

// ───────── автомобілі та генератори (усім працівникам) ─────────
ROUTES.cars = () => {
  if (isVisitor()) return denied();
  const lead = isLead(), list = all('Авто'), gens = all('Генератори');
  const nowW = isWinter(today()), nv = v => num(v) ? fmtN3(num(v)) : '—';
  let h = card('Автомобілі · ' + list.length, list.length ? list.map(c => {
    const ins = validity(c.insTo), otk = validity(c.otkTo), to = carToState(c), no = carOpenNotes(c.id).length;
    return `<a class="item" href="#/car/${esc(c.id)}"><div class="row between"><b>${esc(c.name)} ${esc(c.plate || '')}</b>${c.status ? badge(esc(c.status)) : ''}</div>
      <span class="small">${badge('Страховка ' + ins.text, ins.cls)} ${badge('ОТК ' + otk.text, otk.cls)} ${badge(to.text, to.cls)}${no ? ' ' + badge('⚠ зауважень: ' + no, 'warn') : ''} ${(x => badge(x.text, x.cls))(carSafeSum(c))}</span>
      <span class="small mute">${c.year ? esc(c.year) + ' р. в. · ' : ''}${c.sapNo ? 'SAP № ' + esc(c.sapNo) + ' · ' : ''}норма ${nv(nowW && num(c.norm100W) ? c.norm100W : c.norm100)} л/100 км · ${docMark(c, 'act', 'норма витрат')}</span></a>`;
  }).join('') : empty('Автомобілів немає'), lead ? `<a class="small" href="#/carform/new">+ додати</a>` : '');
  h += card('Електрогенератори · ' + gens.length, gens.length ? gens.map(g => {
    const st = genState(g.id, addDays(today(), 1), '', 0);
    return `<a class="item" href="#/gen/${esc(g.id)}"><div class="row between"><b>${esc(genTitle(g))}</b>${g.fuel ? badge(esc(g.fuel)) : ''}</div>
      <span class="small">${[g.year ? esc(g.year) + ' р. в.' : '', g.serialNo || g.invNo ? 'зав. № ' + esc(g.serialNo || g.invNo) : '', g.sapNo ? 'SAP № ' + esc(g.sapNo) : '', 'норма ' + nv(nowW && num(g.normLhW) ? g.normLhW : g.normLh) + ' л/год'].filter(Boolean).join(' · ')}</span>
      <span class="small">${docMark(g, 'pass', 'паспорт')} ${docMark(g, 'act', 'норма витрат')}${st ? ` <span class="mute">· мотогодини ${fmtN(st.moto)} · у баку ${fmtN3(st.bal)} л</span>` : ''}</span>
      <span class="small mute">${g.carId ? 'в авто ' + esc(carName(g.carId)) : 'не закріплений за авто'}</span></a>`;
  }).join('') : empty('Генераторів немає'), lead ? `<a class="small" href="#/genform/new">+ додати</a>` : '');
  if (lead) {
    const w = winterRange();
    h += card('Сезон норм палива', `<p>Зараз діють <b>${nowW ? 'зимові' : 'літні'}</b> норми. Зимовий період: <b>${mdText(w.from)} – ${mdText(w.to)}</b>.</p>
      <p class="small mute">У звітах норма береться на дату звіту. Якщо зимову норму не задано — застосовується літня.</p>
      <form data-form="winter" class="grid2">${fInp('Початок зимового періоду', 'winterFrom', mdText(w.from), { ph: '01.11' })}${fInp('Кінець зимового періоду', 'winterTo', mdText(w.to), { ph: '31.03' })}<button class="btn ghost" type="submit">Зберегти період</button></form>`);
  }
  return page('Автомобілі та генератори', h, '#/menu');
};
ROUTES.fleet = () => { location.replace('#/cars'); return ''; };

// ───────── картка електрогенератора ─────────
ROUTES.gen = id => {
  if (isVisitor()) return denied();
  const g = get('Генератори', id); if (!g) return notFound();
  const lead = isLead(), nv = v => num(v) ? fmtN3(num(v)) + ' л/год' : '';
  const st = genState(g.id, addDays(today(), 1), '', 0);
  let h = card(esc(genTitle(g)), kv([
    ['Марка', esc(g.brand || '')], ['Модель', esc(g.model || (g.brand ? '' : g.name || ''))], ['Заводський №', esc(g.serialNo || g.invNo || '')], ['Рік виготовлення', esc(g.year || '')], ['Номер SAP', esc(g.sapNo || '')],
    ['Пальне', esc(g.fuel || '')], ['Норма витрат (літня)', nv(g.normLh)], ['Норма витрат (зимова)', nv(g.normLhW)],
    ['Закріплений за авто', g.carId ? esc(carName(g.carId)) : ''],
    ['Мотогодини', st ? fmtN(st.moto) + (g.resetDate ? ` <span class="small mute">(відлік після ${uaDate(g.resetDate)})</span>` : '') : ''], ['Пального в баку', st ? fmtN3(st.bal) + ' л' : ''],
    ['Примітка', esc(g.note || '')]
  ]) + (lead ? `<a class="btn small ghost" href="#/genform/${esc(g.id)}">✏️ Редагувати дані</a>` : ''));
  h += card('Документи', slotDocBlock('Генератори', g, 'pass', 'Паспорт генератора') + slotDocBlock('Генератори', g, 'act', 'Норма витрат палива'));
  return page('Електрогенератор', h, '#/cars');
};
// ───────── картка автомобіля ─────────
ROUTES.car = id => {
  if (isVisitor()) return denied();
  const c = get('Авто', id); if (!c) return notFound();
  const lead = isLead();
  const ins = validity(c.insTo), otk = validity(c.otkTo), to = carToState(c), odo = carOdo(c);
  const pend = DB.upTasks.has(c.id), has = !!(c.file || c.fileId) || pend;
  let h = card(esc(c.name) + ' ' + esc(c.plate || ''), kv([
    ['Держ. номер', esc(c.plate || '')], ['Рік виготовлення', esc(c.year || '')], ['SAP-номер', esc(c.sapNo || '')], ['Пальне', esc(c.fuel || '')], ['Стан', esc(c.status || '')],
    ['Орієнтовний пробіг', odo == null ? '' : '~' + fmtN(odo) + ' км'], ['Примітка', esc(c.note || '')]
  ]) + (lead ? `<a class="btn small ghost" href="#/carform/${esc(c.id)}">✏️ Редагувати дані</a>` : ''));
  h += card('Свідоцтво про реєстрацію (техпаспорт)', kv([['Серія', esc(c.regSeries || '')], ['Номер', esc(c.regNo || '')]]) +
    `<div class="row gap order">${has ? `<button type="button" class="btn small primary" data-act="carscan" data-id="${esc(c.id)}">⬇ Скан техпаспорта</button>${c.fileName ? `<span class="small ordername">📄 ${esc(c.fileName)}</span>` : ''}` : '<span class="small mute">скан не додано</span>'}
     ${pend ? badge('⏳ відправляється', 'warn') : ''}
     ${lead ? `<label class="btn small ${has ? 'ghost' : 'primary'} upl">${has ? 'Замінити скан' : '⬆ Додати скан'}<input type="file" accept="application/pdf,image/*" data-carup="${esc(c.id)}"></label>` : ''}</div>`);
  h += card('Страховка (поліс ОСЦПВ)', kv([['Номер поліса', esc(c.insNo || '')], ['Дійсна до', c.insTo ? badge(ins.text, ins.cls) : ''], ['Хто оформив', esc(c.insBy || '')]]) || empty('Не внесено'));
  h += card('ОТК (обовʼязковий технічний контроль)', kv([['Номер протоколу / талона', esc(c.otkNo || '')], ['Дійсний до', c.otkTo ? badge(otk.text, otk.cls) : ''], ['Хто провів', esc(c.otkBy || '')]]) || empty('Не внесено'));
  h += card('Аптечка та вогнегасники', kv(CAR_SAFE.map(x => { const v = carSafeState(c, x); return [x[2], !truthy(c.safeSet) ? badge('не внесено', 'mute') : truthy(c[x[0]]) ? badge('є', 'ok') + ' ' + (c[x[1]] ? badge('придатний ' + v.text, v.cls) : badge(v.text, v.cls)) : badge('відсутній', 'bad')]; })) +
    (lead ? `<a class="btn small ghost" href="#/carform/${esc(c.id)}">✏️ Змінити</a>` : ''));
  const nv = v => num(v) ? fmtN3(num(v)) : '';
  h += card('Норми витрат палива', kv([['Літня, л/100 км', nv(c.norm100)], ['Зимова, л/100 км', nv(c.norm100W)], ['Важкі дорожні умови (літо / зима), л/100 км', [nv(c.normHeavy), nv(c.normHeavyW)].filter(Boolean).join(' / ')], ['Автономний обігрівач, л/год', nv(c.heaterLh)]]) +
    slotDocBlock('Авто', c, 'act', 'Копія норм витрат палива'));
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
    `<div class="grid2">${fInp('Держ. номер', 'plate', d.plate)}${fNum('Рік виготовлення', 'year', d.year, { step: 1, min: 1950, mode: 'numeric', ph: 'напр. 2019' })}</div>
    <div class="grid2">${fInp('SAP-номер', 'sapNo', d.sapNo, { mode: 'numeric' })}${fSel('Пальне', 'fuel', FUELS, d.fuel)}</div>
    <fieldset class="f"><legend>Свідоцтво про реєстрацію (техпаспорт)</legend>
      <div class="grid2">${fInp('Серія', 'regSeries', d.regSeries, { ph: 'напр. CXI' })}${fInp('Номер', 'regNo', d.regNo)}</div>
      <label class="f"><span>Скан техпаспорта${src && src.fileName ? ' — замінити файл' : ''}</span><input type="file" name="file" accept="application/pdf,image/*"><small>${src && src.fileName ? '📄 ' + esc(src.fileName) + ' · ' : ''}PDF або фото</small></label></fieldset>
    <fieldset class="f"><legend>Страховка (поліс ОСЦПВ)</legend>
      <div class="grid3">${fInp('Номер поліса', 'insNo', d.insNo)}${fInp('Дійсна до', 'insTo', d.insTo, { type: 'date' })}${fInp('Хто оформив', 'insBy', d.insBy, { ph: 'страхова компанія / працівник' })}</div></fieldset>
    <fieldset class="f"><legend>ОТК (техогляд)</legend>
      <div class="grid3">${fInp('Номер протоколу / талона', 'otkNo', d.otkNo)}${fInp('Дійсний до', 'otkTo', d.otkTo, { type: 'date' })}${fInp('Хто провів', 'otkBy', d.otkBy, { ph: 'суб’єкт перевірки' })}</div></fieldset>
    <fieldset class="f"><legend>Аптечка та вогнегасники</legend>
      ${CAR_SAFE.map(([h, t, l]) => `<div class="grid2">${fChk(l + ' — є в наявності', h, d[h])}${fInp('Термін придатності — до', t, d[t], { type: 'date' })}</div>`).join('')}
      <small class="mute">Нагадування на головній — за 30 днів до кінця терміну та якщо засіб відсутній.</small></fieldset>
    <fieldset class="f"><legend>Пробіг на початок обліку</legend>
      <div class="grid2">${fNum('Показник одометра, км', 'odoStart', d.odoStart)}${fInp('На дату', 'odoDate', d.odoDate, { type: 'date' })}</div>
      <small class="mute">Потрібно, лише поки немає записів про ТО: далі пробіг рахується від останнього ТО + км зі щоденних звітів.</small></fieldset>
    <fieldset class="f"><legend>Норми витрат палива</legend>
    <div class="grid2">${fNum('Літня норма, л/100 км', 'norm100', d.norm100)}${fNum('Зимова норма, л/100 км', 'norm100W', d.norm100W)}</div>
    <div class="grid2">${fNum('Важкі дорожні умови (літо), л/100 км', 'normHeavy', d.normHeavy)}${fNum('Важкі дорожні умови (зима), л/100 км', 'normHeavyW', d.normHeavyW)}</div>
    ${fNum('Робота автономного обігрівача, л/год', 'heaterLh', d.heaterLh)}
    <small class="mute">Порожня зимова норма — застосовується літня. Порожня норма для важких умов — застосовується звичайна норма сезону.</small>
    ${slotInput('normfile', 'Копія норм витрат палива', src, 'act')}</fieldset>
    ${fInp('Стан', 'status', d.status)}` + fArea('Примітка', 'note', d.note, { rows: 2 });
  return page('Автомобіль', form('car', id, body, src ? { del: { t: 'Авто', id, back: '#/cars' } } : {}), src ? '#/car/' + id : '#/cars');
};
FORMS.car = async (d, id, f) => {
  if (!need(d, [['name', 'назва']])) return;
  const inp = f && f.querySelector('input[name=file]'); const file = inp && inp.files[0]; delete d.file; delete d.normfile;
  const row = await save('Авто', { ...(get('Авто', id) || {}), ...d, safeSet: true, id: id !== 'new' ? id : undefined });
  if (file) { try { await queueRowFile('Авто', row.id, file); } catch (e) { toast('Скан не додано: ' + e.message); } }
  await formSlotFiles(f, 'Авто', row.id, [['normfile', 'act']]);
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

// ───────── форма електрогенератора ─────────
ROUTES.genform = (id = 'new') => {
  if (!isLead()) return denied();
  const src = id !== 'new' ? get('Генератори', id) : null; const d = src || { fuel: 'А-95' };
  const body = `<div class="grid2">${fInp('Марка', 'brand', d.brand, { req: true, ph: 'напр. Honda' })}${fInp('Модель', 'model', d.model != null ? d.model : (d.brand ? '' : d.name), { ph: 'напр. EU22i' })}</div>
    <div class="grid2">${fInp('Заводський №', 'serialNo', d.serialNo || d.invNo)}${fNum('Рік виготовлення', 'year', d.year, { step: 1, min: 1950, mode: 'numeric', ph: 'напр. 2021' })}</div>
    <div class="grid2">${fInp('Номер SAP', 'sapNo', d.sapNo, { mode: 'numeric' })}${fSel('Пальне', 'fuel', FUELS, d.fuel)}</div>
    <fieldset class="f"><legend>Норма витрат палива</legend><div class="grid2">${fNum('Літня норма, л/год', 'normLh', d.normLh)}${fNum('Зимова норма, л/год', 'normLhW', d.normLhW)}</div>
      <small class="mute">Порожня зимова норма — застосовується літня.</small>
      ${slotInput('normfile', 'Копія норми витрат палива', src, 'act')}</fieldset>
    <fieldset class="f"><legend>Паспорт</legend>${slotInput('passfile', 'Копія паспорта генератора', src, 'pass')}</fieldset>
    ${fSel('Закріплений за авто', 'carId', carOpts(), d.carId, { none: '—' })}
    <div class="grid2">${fNum('Мотогодини на початок обліку', 'motoStart', d.motoStart)}${fNum('Залишок пального на початок, л', 'fuelStart', d.fuelStart)}</div>` + fArea('Примітка', 'note', d.note, { rows: 2 });
  return page('Електрогенератор', form('genr', id, body, src ? { del: { t: 'Генератори', id, back: '#/cars' } } : {}) +
    (src ? (st => card('Обнулення лічильників', `<p class="small">Зараз: мотогодини <b>${fmtN(st.moto)}</b>, у баку <b>${fmtN3(st.bal)} л</b>.${src.resetDate ? ` Відлік іде після ${uaDate(src.resetDate)} (з ${fmtN(num(src.resetMoto))} год і ${fmtN3(num(src.resetFuel))} л). <button type="button" class="btn small ghost" data-act="genunreset" data-id="${esc(id)}">Скасувати обнулення</button>` : ''}</p>
      <p class="small mute">Звіти не змінюються: попередні мотогодини й витрата лишаються в звітах і актах палива, а лічильник генератора починається заново — з наступного дня після вказаної дати.</p>` +
      form('genreset', id, `${fInp('Станом на кінець дня', 'resetDate', today(), { type: 'date' })}<div class="grid2">${fNum('Мотогодини після обнулення', 'resetMoto', 0)}${fNum('Залишок пального, л', 'resetFuel', 0)}</div>`, { submit: 'Обнулити' })))(genState(id, addDays(today(), 1), '', 0)) : ''), src ? '#/gen/' + id : '#/cars');
};
FORMS.genr = async (d, id, f) => {
  if (!need(d, [['brand', 'марка']])) return;
  delete d.normfile; delete d.passfile;
  const src = get('Генератори', id) || {};
  const row = await save('Генератори', { ...src, ...d, name: [d.brand, d.model].filter(Boolean).join(' '), id: id !== 'new' ? id : undefined });
  await formSlotFiles(f, 'Генератори', row.id, [['passfile', 'pass'], ['normfile', 'act']]);
  UI.dirty = false; savedMsg('Збережено');
  if (DLG.el) dlgDone(); else go('#/gen/' + row.id);
};

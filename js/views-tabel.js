/* Портал ВЛНК — табелювання працівників: сітка «працівник × день» з кодами й годинами,
   автозаповнення зі щоденних звітів, завдань, відпусток і відсутностей, ручні виправлення,
   затвердження за половину місяця і табель Excel за шаблоном ОРУ («Табель обліку робочого часу»). */
'use strict';

/** Коди табеля (з легенди шаблону). '' — явка, звичайний робочий день. */
const TAB_CODES = [
  ['ПС', 'Пересувний характер робіт'], ['ВВ', 'Вихідні та святкові дні'], ['В', 'Основна щорічна відпустка'], ['Д', 'Щорічна додаткова відпустка'],
  ['ТН', 'Оплачувана тимчасова непрацездатність'], ['НН', 'Неоплачувана тимчасова непрацездатність'], ['ІН', 'Інший невідпрацьований час (держ. обовʼязки, військові збори, відгул…)'],
  ['ВД', 'Відрядження'], ['ВДп', 'Відрядження (з прибутку)'], ['ВДч', 'Чорнобиль відрядження'], ['РВ', 'Години роботи у вихідні та святкові дні'], ['РВД', 'Робота у вихідні, святкові, неробочі дні'],
  ['ПК', 'Підвищення кваліфікації'], ['Н', 'Додаткова відпустка у звʼязку з навчанням'], ['МО', 'Проходження медичного огляду'],
  ['СВ', 'Вихідні (інше)'], ['РС', 'Неповний робочий день (тиждень)'], ['ВЧ', 'Вечірні години'], ['РН', 'Нічні години'], ['НУ', 'Надурочні години'],
  ['Ч', 'Додаткова відпустка (Чорнобиль)'], ['ДІ', 'Додаткова оплачувана відпустка (ЗУ «Про охорону дитинства»)'], ['ВУ', 'Відпустка у звʼязку з усиновленням'], ['ВЗ', 'Відпустка для участі в змаганнях'],
  ['ТВ', 'Творча відпустка'], ['НБ', 'Відпустка без збереження ЗП у звʼязку з навчанням'], ['ДБ', 'Додаткова відпустка без збереження ЗП (обовʼязкова)'], ['НА', 'Відпустка без збереження ЗП за згодою сторін'],
  ['ДО', 'Додаткова відпустка працівникам, які мають дітей'], ['ВП', 'Відпустка у звʼязку з вагітністю та пологами / догляд до 3 років'], ['ДД', 'Відпустка для догляду за дитиною до 6 років'],
  ['П', 'Простої'], ['ПР', 'Прогул'], ['НЗ', 'Неявки з нез’ясованих причин'], ['ІВ', 'Інші види неявок (колективний договір)'], ['І', 'Інші причини неявок'],
  ['НПп', 'Неявка з поважних причин'], ['С', 'Масові невиходи (страйки)'], ['БЗ', 'Відпустка без збереження ЗП (припинення робіт)'], ['НД', 'Неповний робочий день з ініціативи роботодавця'],
  ['НП', 'Тимчасове переведення на інше підприємство'], ['ДЛ', 'Додаткова відпустка для лікування'], ['ДВВ', 'Додаткова відпустка ветеранам війни'], ['ПНМ', 'Пошук нового місця роботи']
];
const TAB_NAME = Object.fromEntries(TAB_CODES);
/** Лікарняні (таблиця «Лікарняні»: personId, from, to, code ТН|НН, note) — запис на день або null. */
const TAB_SICK_T = 'Лікарняні';
const tabSickOf = (pid, d) => all(TAB_SICK_T).find(r => String(r.personId) === String(pid) && r.from && r.from <= d && (r.to || r.from) >= d) || null;
/** Відсутність з картки працівника → код табеля. */
const TAB_ABS = { 'лікарняний': 'ТН', 'ЗСУ': 'ІН', 'навчання': 'Н', 'відпустка': 'В' };
const TAB_CLS = { ПС: 'tc-ps', ВВ: 'tc-off', В: 'tc-vac', Д: 'tc-vac', ТН: 'tc-sick', НН: 'tc-sick', ІН: 'tc-in', Н: 'tc-in', ПК: 'tc-in', ВД: 'tc-ps', ВДп: 'tc-ps' };
const tabNorm = d => { const w = new Date(d + 'T12:00:00').getDay(); return w === 5 ? num(setting('tabNormFri', '7')) || 7 : num(setting('tabNormDay', '8.25')) || 8.25; };
const tabWeekend = d => [0, 6].includes(new Date(d + 'T12:00:00').getDay());
const tabHalfDays = (m, half) => { const all = dateRange(m + '-01', monthEnd(m)); return half === '1' ? all.slice(0, 15) : half === '2' ? all.slice(15) : all; };
const tabRowId = (m, pid) => m + '|' + pid;
const tabOv = (m, pid) => { const r = get('Табель', tabRowId(m, pid)); try { return r && r.ov ? JSON.parse(r.ov) : {}; } catch (e) { return {}; } };
const tabClose = m => { const r = get('Табель', m + '|close'); const p = k => { try { return r && r[k] ? JSON.parse(r[k]) : null; } catch (e) { return null; } }; return { h1: p('h1'), h2: p('h2'), row: r }; };
const tabDayHalf = d => (+d.slice(8) <= 15 ? 'h1' : 'h2');
/** Хто в табелі: працівники (без відповідальних від замовника й прихованих), керівник — першим. */
function tabPeople(m) {
  const end = monthEnd(m);
  return staff(m + '-01').filter(p => !p.hireDate || p.hireDate <= end)
    .sort((a, b) => (a.role === 'керівник' ? 0 : 1) - (b.role === 'керівник' ? 0 : 1) || String(a.pib).localeCompare(String(b.pib), 'uk'));
}

/** Дані місяця для автозаповнення: години зі звітів і дні за планом (завдання бригад). */
function tabMonthData(m) {
  const from = m + '-01', to = monthEnd(m);
  const rep = {};
  personDayShares(reportsIn(from, to, r => !isSummary(r))).forEach(x => {
    const k = x.pid + '|' + x.date; rep[k] = (rep[k] || 0) + num(x.hours);
  });
  const plan = {};
  all('Завдання').filter(t => (t.dateFrom || '') <= to && (t.dateTo || t.dateFrom || '') >= from && !['відмінено', 'відкладено'].includes(t.status)).forEach(t => {
    const mem = brigadeMembers(brigadeOf(m, t.brigade));
    const a = t.dateFrom > from ? t.dateFrom : from, b = (t.dateTo || t.dateFrom) < to ? (t.dateTo || t.dateFrom) : to;
    if (a > b) return;
    dateRange(a, b).forEach(d => mem.forEach(pid => { plan[pid + '|' + d] = t; }));
  });
  return { rep, plan };
}
/** Автоматичне значення дня: {c, h, src, why, warn?}. */
function tabAuto(p, d, md) {
  const k = p.id + '|' + d, we = tabWeekend(d), norm = tabNorm(d);
  if (p.hireDate && d < p.hireDate) return { c: '', h: '', src: 'none', why: 'до дати прийняття на роботу' };
  const abs = p.absence && (!p.absenceFrom || p.absenceFrom <= d) && (!p.absenceTo || p.absenceTo >= d) ? p.absence : '';
  const vac = onVacation(p.id, d);
  const sick = tabSickOf(p.id, d);
  if (sick) return { c: sick.code === 'НН' ? 'НН' : 'ТН', h: we ? 'х' : norm, src: 'sick', why: 'лікарняний ' + uaDate(sick.from) + '–' + uaDate(sick.to || sick.from) + (sick.note ? ' (' + sick.note + ')' : ''), warn: md.rep[k] !== undefined ? 'На лікарняному, але є щоденний звіт' : '' };
  if (md.rep[k] !== undefined) {
    const conflict = abs ? 'у картці: ' + abs : vac ? 'за графіком відпустка' : '';
    return { c: 'ПС', h: Math.round((md.rep[k] || shiftHours(p.schedule)) * 100) / 100, src: 'rep', task: md.plan[k] ? md.plan[k].id : '', why: 'щоденний звіт', warn: conflict ? 'Є звіт, але ' + conflict : '' };
  }
  if (abs && TAB_ABS[abs]) return { c: TAB_ABS[abs], h: we ? 'х' : norm, src: 'abs', why: 'відсутність у картці: ' + abs };
  if (vac) return { c: 'В', h: we ? 'х' : norm, src: 'vac', why: 'відпустка за графіком' };
  if (md.plan[k]) {
    const t = md.plan[k];
    return { c: 'ПС', h: shiftHours(p.schedule), src: 'plan', task: t.id, why: 'за планом: ' + taskLabel(t) + ' (звіту немає)', warn: d < today() ? 'Немає щоденного звіту' : '' };
  }
  if (we) return { c: 'ВВ', h: 'х', src: 'auto', why: 'вихідний' };
  return { c: '', h: norm, src: 'auto', why: 'робочий день' };
}
/** Працівник з «ПС» у місяці (дні вахти — за завданнями бригади й щоденними звітами в межах місяця):
    вахта — безперервний ряд днів «ПС» у межах половини місяця (1–15, 16–кінець); перший і останній день вахти — 8 год, решта днів вахти — 11 год
    (вахта, що переходить через межу місяця, рахується в межах місяця). Інші дні (явка, вихідні) не табелюються.
    Відпустки, лікарняні та інші неявки, ручні виправлення й затверджені дні не змінюються. */
function tabPsRule(row) {
  const days = Object.keys(row).sort();
  if (!days.some(d => row[d] && row[d].c === 'ПС')) return;
  let i = 0;
  while (i < days.length) {
    if (!row[days[i]] || row[days[i]].c !== 'ПС') { i++; continue; }
    // вахта — безперервні дні ПС у межах половини місяця (бригади працюють 1–15 і 16–кінець місяця)
    let j = i; while (j + 1 < days.length && row[days[j + 1]] && row[days[j + 1]].c === 'ПС' && +days[j + 1].slice(8) !== 16) j++;
    for (let k = i; k <= j; k++) {
      const x = row[days[k]];
      if (!x.man && x.src !== 'closed') row[days[k]] = { ...x, h: k === i || k === j ? 8 : 11, why: (x.why || '') + (k === i ? ' · перший день вахти' : k === j ? ' · останній день вахти' : '') };
    }
    i = j + 1;
  }
  days.forEach(d => {
    const x = row[d];
    if (x && !x.man && x.src !== 'closed' && (x.c === '' || x.c === 'ВВ')) row[d] = { c: '', h: '', src: 'auto', why: 'не табелюється — у місяці пересувний характер робіт (ПС)' };
  });
}
/** Сітка місяця: {pid: {date: {c, h, src, why, warn, man}}} (затверджені половини — із затвердженої копії). */
function tabGrid(m, people) {
  const md = tabMonthData(m), cl = tabClose(m), out = {};
  for (const p of people) {
    const ov = tabOv(m, p.id), row = {};
    for (const d of dateRange(m + '-01', monthEnd(m))) {
      const snap = cl[tabDayHalf(d)] && cl[tabDayHalf(d)].snap && cl[tabDayHalf(d)].snap[p.id];
      if (snap && snap[d]) { row[d] = { c: snap[d][0], h: snap[d][1], src: 'closed', why: 'затверджено', man: !!snap[d][2] }; continue; }
      const a = tabAuto(p, d, md), o = ov[d];
      row[d] = o ? { c: o[0], h: o[1], src: 'man', why: 'змінено вручну (автоматично: ' + (a.c || 'явка') + ' ' + a.h + ')', man: true, auto: a } : a;
    }
    tabPsRule(row);
    out[p.id] = row;
  }
  return out;
}
/** Підсумки рядка за період. */
function tabSum(row, days) {
  let wd = 0, wh = 0, ps = 0, abs = 0, sick = 0;
  days.forEach(d => {
    const x = row[d]; if (!x) return;
    const h = num(x.h);
    if ((x.c === '' || x.c === 'ПС') && h > 0) { wd++; wh += h; }
    if (x.c === 'ПС') ps++;
    if ((x.c === 'ТН' || x.c === 'НН') && x.h !== 'х') sick++;
    if (x.c && !['ПС', 'ВВ', 'СВ', 'РВ', 'РВД', 'ВЧ', 'РН', 'НУ', 'РС'].includes(x.c) && x.h !== 'х') abs++;
  });
  return { wd, wh: Math.round(wh * 100) / 100, ps, abs, sick };
}

// ───────── екран «Табель» ─────────
ROUTES.tabel = () => {
  if (isVisitor()) return denied();
  const lead = isLead();
  const m = UI.tabm || ym(today());
  const half = UI.tabh || (+today().slice(8) <= 15 ? '1' : '2');
  const people = lead ? tabPeople(m) : tabPeople(m).filter(p => p.id === ME.personId);
  const grid = tabGrid(m, people), days = tabHalfDays(m, half), cl = tabClose(m);
  let h = `<div class="row between wrap gap">${monthNav('tabm', m)}${seg('tabh', [['1', '1–15'], ['2', '16–' + monthEnd(m).slice(8)], ['all', 'Місяць']], half)}</div>`;
  if (!people.length) return page('Табель', h + empty(lead ? 'Немає працівників' : 'Вашої картки немає в табелі'), '#/staff');
  // стан затвердження
  if (lead) {
    const st = k => cl[k] ? `<span class="ok">✓ затверджено ${esc(fmtDT(cl[k].at).slice(0, 10))}${cl[k].by ? ' · ' + esc(cl[k].by) : ''}</span> <button type="button" class="btn small ghost" data-act="tabopen" data-m="${m}" data-k="${k}">Відкрити для змін</button>`
      : `<span class="mute">не затверджено</span> <button type="button" class="btn small primary" data-act="tabclose" data-m="${m}" data-k="${k}">Затвердити</button>`;
    // чи відрізняється затверджене від розрахунку за поточними правилами
    const md0 = tabMonthData(m), diff = { h1: 0, h2: 0 };
    people.forEach(p => {
      const ov = tabOv(m, p.id), row = {};
      dateRange(m + '-01', monthEnd(m)).forEach(d => { const o = ov[d]; row[d] = o ? { c: o[0], h: o[1], man: true } : tabAuto(p, d, md0); });
      tabPsRule(row);
      Object.entries(row).forEach(([d, x]) => { const k = tabDayHalf(d), sn = cl[k] && cl[k].snap && cl[k].snap[p.id] && cl[k].snap[p.id][d]; if (cl[k] && sn && (String(sn[0] || '') !== String(x.c || '') || String(sn[1] ?? '') !== String(x.h ?? ''))) diff[k]++; });
    });
    const dw = k => diff[k] ? `<div class="small warn">⚠ Затверджене відрізняється від розрахунку за поточними правилами (${diff[k]} дн.). Щоб перерахувати — «Відкрити для змін», перевірте й затвердіть знову.</div>` : '';
    h += card('Затвердження', `<div class="small">1–15: ${st('h1')}</div>${dw('h1')}<div class="small">16–${monthEnd(m).slice(8)}: ${st('h2')}</div>${dw('h2')}
      <p class="small mute">Затверджений період не змінюється від нових звітів і відпусток. Щоб виправити — відкрийте його для змін.</p>`);
  }
  // попередження
  const warns = [];
  people.forEach(p => days.forEach(d => { const x = grid[p.id][d]; if (x && x.warn && x.src !== 'man' && x.src !== 'closed') warns.push(`${esc(shortName(p.pib))}, ${uaDate(d)}: ${esc(x.warn)}`); }));
  if (lead && warns.length) h += card('Перевірте · ' + warns.length, `<ul class="small">${warns.slice(0, 30).map(w => `<li>${w}</li>`).join('')}${warns.length > 30 ? `<li>і ще ${warns.length - 30}…</li>` : ''}</ul>`);
  // сітка
  const head = `<tr><th class="tsticky">ПІБ</th>${days.map(d => `<th class="${tabWeekend(d) ? 'we' : ''}">${+d.slice(8)}<br><small>${['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][new Date(d + 'T12:00:00').getDay()]}</small></th>`).join('')}<th>Дні</th><th>Год</th><th>ПС</th><th>Лік.</th><th>Неявки</th></tr>`;
  const rows = people.map(p => {
    const row = grid[p.id], s = tabSum(row, days);
    return `<tr><th class="tsticky"><a href="#/person/${esc(p.id)}">${esc(shortName(p.pib))}</a><br><small class="mute">${esc(p.tabNo || '')}</small></th>${days.map(d => {
      const x = row[d], cls = ['tc', TAB_CLS[x.c] || (x.c ? 'tc-other' : ''), tabWeekend(d) ? 'we' : '', x.src === 'plan' ? 'tc-plan' : '', x.man ? 'tc-man' : '', x.warn && x.src !== 'man' ? 'tc-warn' : ''].filter(Boolean).join(' ');
      const inner = `<b>${esc(x.c || '·')}</b><span>${esc(String(x.h ?? ''))}</span>`;
      const tip = esc(uaDate(d) + ': ' + (x.c ? x.c + ' — ' + (TAB_NAME[x.c] || '') : 'явка') + ', ' + (x.h ?? '') + ' · ' + x.why + (x.warn ? ' · ⚠ ' + x.warn : ''));
      return `<td class="${cls}" title="${tip}">${lead && !cl[tabDayHalf(d)] ? `<a href="#/tabcell/${m}/${esc(p.id)}/${d.slice(8)}">${inner}</a>` : inner}</td>`;
    }).join('')}<td><b>${s.wd}</b></td><td><b>${s.wh}</b></td><td>${s.ps}</td><td>${s.sick || ''}</td><td>${s.abs}</td></tr>`;
  }).join('');
  h += `<div class="tw tabgrid"><table class="tab"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  h += `<p class="small mute tlegend"><span class="tc tc-ps"><b>ПС</b></span> пересувний (зі звіту) · <span class="tc tc-ps tc-plan"><b>ПС</b></span> за планом, звіту ще немає · <span class="tc"><b>·</b></span> явка в офісі · <span class="tc tc-off"><b>ВВ</b></span> вихідний · <span class="tc tc-vac"><b>В</b></span> відпустка · <span class="tc tc-sick"><b>ТН</b></span> лікарняний · <span class="tc tc-in"><b>ІН</b></span> ЗСУ, інше · <span class="tc tc-man"><b>Р</b></span> змінено вручну${lead ? '. Натисніть на клітинку, щоб змінити код або години.' : ''}</p>`;
  h += tabSickCard(m, people, lead);
  h += card('Як табелюється', `<ul class="small">
    <li><b>Пересувний характер робіт (ПС)</b> — за завданнями бригади й щоденними звітами в межах поточного місяця. Вахта — дні ПС підряд у межах половини місяця (1–15 і 16–кінець).</li>
    <li><b>Перший і останній день вахти — 8 год</b>, усі інші дні вахти — <b>11 год</b>. Вахта з одного дня — 8 год. Вахта, що переходить через межу місяця, рахується в межах місяця.</li>
    <li>Якщо в працівника в місяці є ПС, <b>інші дні не табелюються</b> (порожні клітинки) — крім відпусток, лікарняних та інших неявок.</li>
    <li><b>Лікарняні</b> (ТН — оплачувана, НН — неоплачувана непрацездатність) мають перевагу над завданнями й звітами; вихідні в лікарняному — «х». Лікарняний перериває вахту.</li>
    <li>Без ПС у місяці — звичайний офісний табель: Пн–Чт ${esc(setting('tabNormDay', '8.25'))} год, Пт ${esc(setting('tabNormFri', '7'))} год, вихідні — ВВ.</li>
    <li>Ручні зміни клітинок (позначка <b>Р</b>) і затверджені половини місяця автоматично не перераховуються.</li></ul>`);
  if (lead) h += ohrCard(m);
  if (lead) h += card('Табель Excel', `<p class="small">За шаблоном «Табель обліку робочого часу» ОРУ, період: <b>${half === '1' ? '01–15' : '01–' + monthEnd(m).slice(8)} ${esc(monthName(m))}</b>${half === '1' ? ' (аванс)' : ' — увесь місяць'}. Підсумки в табелі рахуються формулами шаблону.</p>
    <button type="button" class="btn primary" data-act="tabxlsx" data-m="${m}" data-h="${half}">⬇ Завантажити табель Excel</button>
    <details class="small"><summary>Норми годин офісного дня</summary><div class="row gap wrap">${fInp('Пн–Чт, год', 'tabNormDay', setting('tabNormDay', '8.25'), { mode: 'decimal' })}${fInp('Пт, год', 'tabNormFri', setting('tabNormFri', '7'), { mode: 'decimal' })}<button type="button" class="btn small" data-act="tabnorms">Зберегти</button></div></details>`);
  if (lead) {
    const rec = recentEmails();
    h += card('Надіслати на пошту', `<p class="small">Табель — за період <b>${half === '1' ? '01–15' : '01–' + monthEnd(m).slice(8)} ${esc(monthName(m))}</b>; журнал і табель ОХР — за весь місяць. Файли також зберігаються в «Сформовані документи».</p>
      <label class="row gap"><input type="checkbox" id="tabmailT" checked> Табель обліку робочого часу</label>
      <label class="row gap"><input type="checkbox" id="tabmailO" checked> Журнал і табель ОХР (шкідливі умови)</label>
      <label class="f"><span>Email (кілька — через кому)</span><input id="tabmailto" type="text" inputmode="email" autocomplete="off" list="tabmailrec" value="${esc(rec[0] || '')}"></label>
      <datalist id="tabmailrec">${rec.map(e => `<option value="${esc(e)}">`).join('')}</datalist>
      <button type="button" class="btn primary" id="tabmailbtn" data-act="tabmail" data-m="${m}" data-h="${half}">✉ Сформувати й надіслати</button>`);
  }
  return page(lead ? 'Табель' : 'Мій табель', h, '#/staff');
};

// ───────── зміна дня (вікно) ─────────
ROUTES.tabcell = (m, pid, dd) => {
  if (!isLead()) return denied();
  const p = get('Персонал', pid); if (!p) return notFound();
  const d = m + '-' + dd, x = tabGrid(m, [p])[pid][d];
  const a = x.man ? x.auto : x;
  const last = monthEnd(m).slice(8);
  const body = `<p><b>${esc(p.pib)}</b> · ${uaDate(d)} (${['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'][new Date(d + 'T12:00:00').getDay()]})</p>
    <p class="small mute">Автоматично: <b>${esc(a.c || 'явка')}</b> ${esc(String(a.h))} — ${esc(a.why)}${a.warn ? ' · <span class="warn">' + esc(a.warn) + '</span>' : ''}</p>` +
    form('tabcell', `${m}|${pid}|${dd}`,
      fSel('Код', 'c', [['', 'явка — звичайний робочий день'], ...TAB_CODES.map(([k, n]) => [k, k + ' — ' + n])], x.c) +
      fInp('Години', 'h', x.h, { ph: 'число або х', hint: 'х — для вихідних і днів без годин' }) +
      fInp('Застосувати до числа включно', 'to', dd, { type: 'number', min: +dd, hint: `щоб проставити кілька днів підряд (до ${last}); вихідні отримають «х»` }),
      { submit: 'Зберегти' }) +
    (x.man ? `<button type="button" class="btn ghost wide" data-act="tabreset" data-id="${esc(m + '|' + pid + '|' + dd)}">↺ Повернути автоматичне значення</button>` : '');
  return page('Табель: ' + shortName(p.pib), body, '#/tabel');
};
FORMS.tabcell = async (d, id) => {
  const [m, pid, dd] = id.split('|');
  const code = d.c || '';
  let hv = String(d.h || '').trim().replace(',', '.');
  if (hv && hv.toLowerCase() !== 'х' && hv.toLowerCase() !== 'x' && !(num(hv) >= 0 && num(hv) <= 24)) return toast('Години — число від 0 до 24 або «х»');
  const to = Math.min(+monthEnd(m).slice(8), Math.max(+dd, Math.floor(num(d.to) || +dd)));
  const ov = tabOv(m, pid);
  for (let i = +dd; i <= to; i++) {
    const day = m + '-' + z2(i);
    const hx = /^[хx]$/i.test(hv) ? 'х' : hv === '' ? '' : num(hv);
    ov[day] = [code, to > +dd && tabWeekend(day) && code !== 'ПС' && hx !== '' ? 'х' : hx];
  }
  await tabSaveOv(m, pid, ov);
  savedMsg(to > +dd ? `Змінено днів: ${to - +dd + 1}` : 'Збережено');
  dlgDone();
};
ACTS.tabreset = async d => {
  const [m, pid, dd] = d.id.split('|');
  const ov = tabOv(m, pid); delete ov[m + '-' + dd];
  await tabSaveOv(m, pid, ov);
  savedMsg('Повернуто автоматичне значення'); dlgDone();
};
async function tabSaveOv(m, pid, ov) {
  const r = get('Табель', tabRowId(m, pid)) || { id: tabRowId(m, pid), month: m, personId: pid };
  await save('Табель', { ...r, ov: JSON.stringify(ov) });
}
ACTS.tabclose = async d => {
  const { m, k } = d;
  const people = tabPeople(m), grid = tabGrid(m, people);
  const days = dateRange(m + '-01', monthEnd(m)).filter(x => tabDayHalf(x) === k);
  const warn = people.reduce((s, p) => s + days.filter(x => grid[p.id][x].warn && grid[p.id][x].src !== 'man').length, 0);
  if (!await ask(`Затвердити табель за ${k === 'h1' ? '1–15' : '16–' + monthEnd(m).slice(8)} ${monthName(m)}?${warn ? `\n\nУвага: незʼясованих днів — ${warn} (див. «Перевірте»).` : ''}\n\nПісля затвердження нові звіти й відпустки цей період не змінюватимуть.`, 'Затвердити')) return;
  const snap = {};
  people.forEach(p => { snap[p.id] = {}; days.forEach(x => { const c = grid[p.id][x]; snap[p.id][x] = [c.c, c.h, c.man ? 1 : 0]; }); });
  const r = tabClose(m).row || { id: m + '|close', month: m, personId: '' };
  await save('Табель', { ...r, [k]: JSON.stringify({ by: ME.name, at: Date.now(), snap }) });
  savedMsg('Табель затверджено'); render();
};
ACTS.tabopen = async d => {
  if (!await ask('Відкрити затверджений період для змін? Значення знову рахуватимуться автоматично (ручні виправлення збережено).', 'Відкрити')) return;
  const r = tabClose(d.m).row; if (!r) return;
  await save('Табель', { ...r, [d.k]: '' });
  savedMsg('Період відкрито для змін'); render();
};
ACTS.tabnorms = async () => {
  for (const k of ['tabNormDay', 'tabNormFri']) {
    const v = String(($(`input[name=${k}]`) || {}).value || '').replace(',', '.');
    if (!(num(v) > 0 && num(v) <= 24)) return toast('Норма — число годин');
    const cur = all('Налаштування').find(r => r.key === k);
    if (!cur || String(cur.value) !== v) await save('Налаштування', cur ? { ...cur, value: v } : { key: k, value: v });
  }
  savedMsg('Норми збережено'); render();
};

// ───────── Excel за шаблоном ОРУ ─────────
const TAB_TPL = { first: 36, pairs: 30, dayCol: 6 };
/** «Іваненко Іван Іванович» → «ІВАНЕНКО Іван Іванович» (як у шаблоні). */
const tabPib = s => { const w = String(s || '').trim().split(/\s+/); return w.length ? [w[0].toUpperCase(), ...w.slice(1)].join(' ') : ''; };
/** Заповнює аркуш шаблону ОРУ за місяць m (half: '1' — 1–15, інакше весь місяць); аркуш називається «грудень 2026». */
function tabFillSheet(ws, m, half) {
  const people = tabPeople(m), grid = tabGrid(m, people), days = tabHalfDays(m, half === '1' ? '1' : 'all');
  if (people.length > TAB_TPL.pairs) throw new Error(`у шаблоні місце для ${TAB_TPL.pairs} працівників, а їх ${people.length}`);
  ws.name = monthName(m).slice(0, 31);
  ws.getCell('BD5').value = monthName(m);
  ws.getCell('BH5').value = days[0].slice(8);
  ws.getCell('BJ5').value = days[days.length - 1].slice(8);
  people.forEach((p, i) => {
    const row = TAB_TPL.first + 2 * i;
    ws.getCell(row, 1).value = i + 1;
    ws.getCell(row, 2).value = /^\d+$/.test(String(p.tabNo || '')) ? Number(p.tabNo) : (p.tabNo || '');
    ws.getCell(row, 3).value = p.sex || 'ч';
    ws.getCell(row, 4).value = tabPib(p.pib);
    ws.getCell(row, 5).value = p.posada || '';
    days.forEach(dd => {
      const x = grid[p.id][dd], col = TAB_TPL.dayCol + (+dd.slice(8)) - 1;
      ws.getCell(row, col).value = x.c || null;
      ws.getCell(row + 1, col).value = x.h === '' || x.h === undefined ? null : x.h === 'х' ? 'х' : num(x.h);
    });
  });
  // незайняті рядки працівників ховаємо — підсумки, підписи й легенда йдуть одразу під списком (як у табелі ВЛНК)
  for (let i = people.length; i < TAB_TPL.pairs; i++) { ws.getRow(TAB_TPL.first + 2 * i).hidden = true; ws.getRow(TAB_TPL.first + 2 * i + 1).hidden = true; }
  // ExcelJS псує область друку з шаблону ($A1 замість $A$1) — прибираємо її; pageSetUpPr/outlinePr — теж (інакше Excel вважає файл пошкодженим)
  if (ws.pageSetup) delete ws.pageSetup.printArea;
  if (ws.properties) delete ws.properties.outlineProperties;
  for (let c = 66; c <= 72; c++) ws.getColumn(c).hidden = true; // службові стовпці BN…BT
  ws.getColumn(39).hidden = true; // «Надурочно» (AM) — як у табелі ВЛНК
  ws.pageSetup = { ...(ws.pageSetup || {}), orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true };
  return days;
}
async function tabTplWorkbook() {
  const t = await tplBytes('tabel'); // стандартний або власний шаблон з «Шаблони документів»
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(t.buf);
  return wb;
}
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Табель за місяць (half '1' — 1–15) → {name, buf}. */
async function tabBuild(m, half) {
  await loadExcel();
  const wb = await tabTplWorkbook();
  const days = tabFillSheet(wb.worksheets[0], m, half);
  wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
  return { name: `Табель_ВЛНК_${m}_${days[0].slice(8)}-${days[days.length - 1].slice(8)}.xlsx`, buf: await wb.xlsx.writeBuffer() };
}
ACTS.tabxlsx = async d => {
  try {
    toast('Формую табель…');
    const f = await tabBuild(d.m, d.h);
    const res = await saveFile(f.name, new Blob([f.buf], { type: XLSX_TYPE }));
    if (res !== 'declined') toast('Табель збережено: ' + f.name);
  } catch (e) { toast('Не вдалося сформувати табель: ' + (e.message || e)); }
};
/** Надіслати на пошту вибрані документи: табель (за вибраний період) та/або журнал і табель ОХР. */
ACTS.tabmail = async d => {
  const email = normEmails(($('#tabmailto') || {}).value);
  if (!email) return toast('Вкажіть коректний email (кілька адрес — через кому)');
  const wantT = ($('#tabmailT') || {}).checked, wantO = ($('#tabmailO') || {}).checked;
  if (!wantT && !wantO) return toast('Виберіть, що надіслати');
  if (MODE !== 'live') return toast('У демо листи не надсилаються');
  if (!navigator.onLine) return toast('Потрібен інтернет');
  const btn = $('#tabmailbtn'); if (btn) btn.disabled = true;
  try {
    toast('Формую й надсилаю…');
    const built = [];
    if (wantT) built.push(await tabBuild(d.m, d.h));
    if (wantO) built.push(await ohrBuild(d.m));
    const files = [];
    for (const f of built) files.push({ key: await srvPutGen(['Сформовані документи', d.m], f.name, new Uint8Array(f.buf), XLSX_TYPE), name: f.name });
    const subject = [wantT ? 'Табель' : '', wantO ? 'журнал і табель ОХР' : ''].filter(Boolean).join(', ').replace(/^ж/, 'Ж') + ' ВЛНК — ' + monthName(d.m);
    const r = await api({ action: 'mailfiles', email, subject, text: subject + '. Файли — у вкладенні.', files }, 180000).catch(e => ({ ok: false, error: e.message }));
    if (!r.ok) throw new Error(r.error);
    await rememberEmail(email).catch(() => {});
    toast('Надіслано на ' + (r.to || email));
  } catch (e) { toast('Не надіслано: ' + (e.message || e)); }
  finally { if (btn) btn.disabled = false; }
};
// ═════════ ШКІДЛИВІ УМОВИ (ОХР): журнал і табель обліку часу роботи із шкідливими умовами праці ═════════
// Джерело — щоденні звіти, де виконувався радіографічний контроль (RT > 0): працівники бригади, крім водіїв за посадою
// (робоче місце водія не атестоване). Дефектоскопіст, що в звіті вказаний водієм авто, у журнал потрапляє.
// Години — 5,5…6,25 з кроком 0,25, випадково, але стабільно (не змінюються при повторному формуванні; «Інші години» — новий варіант).
const OHR_STEPS = [5.5, 5.75, 6, 6.25];
const ohrSeed = m => setting('ohrSeed:' + m, '1');
function ohrHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const ohrHours = (m, pid, d) => OHR_STEPS[ohrHash(ohrSeed(m) + '|' + pid + '|' + d) % OHR_STEPS.length];
const ohrIsRt = r => !isSummary(r) && !truthy(r.travel) && volRows(r).reduce((s, v) => s + num(v.rt), 0) > 0;
const ohrObj = r => (r.taskId && taskObj(get('Завдання', r.taskId))) || get('Обʼєкти', r.objectId) || {};
const ohrRank = p => String(p.rank || '').trim() || ((String(p.posada || '').match(/(\d)\s*р(\.|озр)/) || [])[1] || '');
/** {people: [{p, objs: [{o, days: [[date, hours]]}]}]} за місяць. */
function ohrData(m) {
  const from = m + '-01', to = monthEnd(m);
  const byP = {}; // pid -> {oid -> {o, days: Map}}
  const seen = new Set();
  reportsIn(from, to, ohrIsRt).sort((a, b) => a.date.localeCompare(b.date)).forEach(r => {
    const o = ohrObj(r), oid = o.id || r.objectId || '—';
    arr(r.workers).filter(w => !ohrNotAttested(w)).forEach(pid => {
      if (seen.has(pid + '|' + r.date)) return; // один запис на людину за день
      seen.add(pid + '|' + r.date);
      const P = byP[pid] = byP[pid] || {};
      const X = P[oid] = P[oid] || { o, days: [] };
      X.days.push([r.date, ohrHours(m, pid, r.date)]);
    });
  });
  const order = tabPeople(m).map(p => p.id);
  const pids = Object.keys(byP).sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  return { people: pids.map(pid => ({ p: get('Персонал', pid) || { id: pid, pib: personName(pid) }, objs: Object.values(byP[pid]).sort((a, b) => a.days[0][0].localeCompare(b.days[0][0])) })) };
}
/** Робоче місце не атестоване на шкідливі умови — посада «водій». */
const ohrNotAttested = pid => /водій/i.test(String((get('Персонал', pid) || {}).posada || ''));
const ohrObjText = o => String(o.name || o.short || '—').trim();

function ohrCard(m) {
  const D = ohrData(m);
  const rows = D.people.map(({ p, objs }) => {
    const days = objs.reduce((s, x) => s + x.days.length, 0), hrs = objs.reduce((s, x) => s + x.days.reduce((a, d) => a + d[1], 0), 0);
    return [esc(shortName(p.pib || '')), days, Math.round(hrs * 100) / 100, objs.map(x => esc(x.o.short || ohrObjText(x.o))).join('<br>')];
  });
  return card('Шкідливі умови праці (ОХР) · ' + esc(monthName(m)),
    `<p class="small mute">Дні, коли працівник був у звіті з радіографічним контролем (RT), крім водіїв за посадою (їхнє робоче місце не атестоване). Години — випадково від 5,5 до 6,25 з кроком 0,25; при повторному формуванні не змінюються.</p>` +
    (rows.length ? table(['Працівник', 'Днів', 'Годин', 'Обʼєкти'], rows, 'first') : empty('За цей місяць звітів з RT немає')) +
    `<div class="row gap wrap"><button type="button" class="btn primary" data-act="ohrxlsx" data-m="${m}"${rows.length ? '' : ' disabled'}>⬇ Журнал і табель ОХР (Excel)</button>
     <button type="button" class="btn ghost" data-act="ohrseed" data-m="${m}"${rows.length ? '' : ' disabled'}>🎲 Інші години</button></div>`);
}
ACTS.ohrseed = async d => {
  if (!await ask('Згенерувати інший випадковий розподіл годин (5,5–6,25 год) за ' + monthName(d.m) + '? Попередній варіант зміниться.', 'Згенерувати')) return;
  const k = 'ohrSeed:' + d.m, cur = all('Налаштування').find(r => r.key === k);
  const v = String(Date.now() % 100000);
  await save('Налаштування', cur ? { ...cur, value: v } : { key: k, value: v });
  savedMsg('Години змінено'); render();
};

/** Журнал і табель ОХР за місяць → {name, buf}. */
async function ohrBuild(m) {
  {
    await loadExcel();
    const D = ohrData(m);
    if (!D.people.length) throw new Error('за цей місяць звітів з RT немає');
    const wb = wbNew();
    const thin = { style: 'thin' }, box = { top: thin, left: thin, bottom: thin, right: thin };
    const st = (c, o = {}) => { c.font = { name: FONT, size: o.size || 9, bold: !!o.bold }; c.alignment = { vertical: 'middle', horizontal: o.h || 'center', wrapText: true, ...(o.rot ? { textRotation: o.rot } : {}) }; if (o.border !== false) c.border = box; };
    const nDays = +monthEnd(m).slice(8);

    // ── ТабельОХР ──
    const t = wb.addWorksheet('ТабельОХР', { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    t.getColumn(1).width = 5; t.getColumn(2).width = 10; t.getColumn(3).width = 17.4; t.getColumn(4).width = 14; t.getColumn(5).width = 6;
    for (let i = 0; i < 31; i++) t.getColumn(6 + i).width = 3.6;
    t.getColumn(37).width = 34.4; t.getColumn(38).width = 11; t.getColumn(39).width = 13;
    const H = [[1, '№№ п-п'], [2, 'Таб. №'], [3, "Прізвище, ім'я, по батькові"], [4, 'Професія, посада'], [5, 'Розряд, оклад'], [37, "Зміст робіт та об'єкт, на якому проводились роботи"], [38, 'Час робіт в шкідливих умовах (особливий характер робіт) (годин)'], [39, 'Кількість днів, в які час роботи в шкід.умовах (особливий характер робіт) становить 50% і більше']];
    H.forEach(([c, v]) => { t.mergeCells(1, c, 3, c); t.getCell(1, c).value = v; for (let r = 1; r <= 3; r++) st(t.getCell(r, c), { bold: true }); });
    t.mergeCells(1, 6, 2, 36); t.getCell(1, 6).value = 'Числа місяця';
    for (let r = 1; r <= 2; r++) for (let c = 6; c <= 36; c++) st(t.getCell(r, c), { bold: true });
    for (let i = 1; i <= 31; i++) { t.getCell(3, 5 + i).value = i; st(t.getCell(3, 5 + i), { bold: true }); }
    t.getRow(1).height = 30; t.getRow(2).height = 30; t.getRow(3).height = 30;
    let r = 4;
    D.people.forEach(({ p, objs }, i) => {
      objs.forEach((x, j) => {
        const row = t.getRow(r);
        if (j === 0) row.getCell(1).value = i + 1;
        row.getCell(2).value = /^\d+$/.test(String(p.tabNo || '')) ? Number(p.tabNo) : (p.tabNo || '');
        row.getCell(3).value = tabPib(p.pib); row.getCell(4).value = p.posada || ''; row.getCell(5).value = ohrRank(p) ? Number(ohrRank(p)) : '';
        x.days.forEach(([dd, h]) => { row.getCell(5 + +dd.slice(8)).value = h; });
        row.getCell(37).value = ohrObjText(x.o);
        row.getCell(38).value = { formula: `SUM(F${r}:AJ${r})` };
        row.getCell(39).value = { formula: `COUNTIF(F${r}:AJ${r},">=4")` };
        for (let c = 1; c <= 39; c++) st(row.getCell(c), { h: c === 3 || c === 4 || c === 37 ? 'left' : 'center' });
        for (let c = 6 + nDays; c <= 36; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
        r++;
      });
    });
    t.views = [{ state: 'frozen', xSplit: 5, ySplit: 3 }];

    // ── ЖурналОХР ──
    const j = wb.addWorksheet('ЖурналОХР', { pageSetup: { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    [6, 11.9, 14.9, 20.3, 25.6, 11, 13].forEach((w, i) => (j.getColumn(i + 1).width = w));
    ['Додаток 2 до наказу ', 'ТОВ ОГТС України', 'від 31.07.2019 р. № 88'].forEach((v, i) => { const c = j.getCell(1 + i, 6); c.value = v; st(c, { size: 10, h: 'left', border: false }); c.alignment = { horizontal: 'left' }; });
    [['Типова форма журналу', 5], ['обліку часу роботи із шкідливими і важкими умовами праці', 6], [setting('ohrUnit', 'випробувальна лабораторія неруйнівного контролю оперативно- ремонтного управління'), 7]].forEach(([v, row]) => {
      j.mergeCells(row, 1, row, 7); const c = j.getCell(row, 1); c.value = v; st(c, { size: 12, bold: row !== 7, border: false });
    });
    j.mergeCells(8, 1, 8, 7); const mc = j.getCell(8, 1); mc.value = 'за ' + monthName(m); st(mc, { size: 11, border: false });
    ['№ з/с', 'Дата ', 'Професія', 'Прізвище, імя по батькові виконавця', 'Зміст робіт та обєкт, на якому проводились роботи', 'Час роботи із шкідливими умовами праці, годин', 'Кількість днів, в які час роботи із шкідливими умовами праці становить 50% і більше']
      .forEach((v, i) => { const c = j.getCell(9, i + 1); c.value = v; st(c, { bold: true, size: 10 }); j.getCell(10, i + 1).value = i + 1; st(j.getCell(10, i + 1), { size: 10 }); });
    j.getRow(9).height = 110;
    let q = 11;
    D.people.forEach(({ p, objs }, i) => {
      objs.forEach(x => {
        const a = q;
        x.days.forEach(([dd, h], k) => {
          const row = j.getRow(q);
          if (k === 0) { row.getCell(1).value = i + 1; row.getCell(3).value = p.posada || ''; row.getCell(4).value = tabPib(p.pib); row.getCell(5).value = ohrObjText(x.o); }
          const dc = row.getCell(2); dc.value = new Date(dd + 'T00:00:00Z'); dc.numFmt = 'dd.mm.yyyy';
          row.getCell(6).value = h;
          row.getCell(7).value = { formula: `IF(F${q}>=4,1,0)` };
          for (let c = 1; c <= 7; c++) st(row.getCell(c), { size: 10, h: c === 3 || c === 4 || c === 5 ? 'left' : 'center' });
          row.getCell(2).numFmt = 'dd.mm.yyyy';
          q++;
        });
        if (q - a > 1) [3, 4, 5].forEach(c => j.mergeCells(a, c, q - 1, c));
        // висота рядків блоку, щоб назва обʼєкта, посада й ПІБ вмістилися повністю
        const lines = Math.max(Math.ceil(ohrObjText(x.o).length / 26), Math.ceil(String(p.posada || '').length / 14), Math.ceil(String(p.pib || '').length / 19), 1);
        const per = Math.max(15, Math.ceil(lines * 13.5 / (q - a)));
        for (let rr = a; rr < q; rr++) j.getRow(rr).height = per;
        const tot = j.getRow(q);
        j.mergeCells(q, 1, q, 5); tot.getCell(1).value = 'ВСЬОГО';
        tot.getCell(6).value = { formula: `SUM(F${a}:F${q - 1})` };
        tot.getCell(7).value = { formula: `SUM(G${a}:G${q - 1})` };
        for (let c = 1; c <= 7; c++) st(tot.getCell(c), { size: 10, bold: true, h: c === 1 ? 'right' : 'center' });
        q += 2;
      });
    });
    const sig = setting('headName', '');
    j.getCell(q + 1, 1).value = (setting('headPosition', 'Начальник ВЛНК')) + '   ________________   ' + sig;
    j.getCell(q + 1, 1).font = { name: FONT, size: 11 };
    j.views = [{ state: 'frozen', ySplit: 10 }];
    [t, j].forEach(ws => { if (ws.properties) delete ws.properties.outlineProperties; });
    wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
    return { name: `ОХР_ВЛНК_${m}.xlsx`, buf: await wb.xlsx.writeBuffer() };
  }
}
ACTS.ohrxlsx = async d => {
  try {
    toast('Формую журнал і табель ОХР…');
    const f = await ohrBuild(d.m);
    const res = await saveFile(f.name, new Blob([f.buf], { type: XLSX_TYPE }));
    if (res !== 'declined') toast('Збережено: ' + f.name);
  } catch (e) { toast('Не вдалося сформувати: ' + (e.message || e)); }
};

// ───────── лікарняні ─────────
function tabSickCard(m, people, lead) {
  const from = m + '-01', to = monthEnd(m), ids = new Set(people.map(p => String(p.id)));
  const list = all(TAB_SICK_T).filter(r => ids.has(String(r.personId)) && r.from <= to && (r.to || r.from) >= from)
    .sort((a, b) => String(a.from).localeCompare(String(b.from)));
  const name = pid => { const p = get('Персонал', pid); return p ? shortName(p.pib) : '—'; };
  const days = r => dateRange(r.from > from ? r.from : from, (r.to || r.from) < to ? (r.to || r.from) : to).length;
  let b = list.length ? `<div class="list">${list.map(r => `<div class="item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;text-align:left"><div><b>${esc(name(r.personId))}</b> · ${esc(r.code || 'ТН')} · ${uaDate(r.from)}–${uaDate(r.to || r.from)}
      <div class="small mute">${days(r)} дн. у цьому місяці${r.note ? ' · ' + esc(r.note) : ''}</div></div>
      ${lead ? `<button type="button" class="btn small ghost" data-act="tabsickdel" data-id="${esc(r.id)}">Видалити</button>` : ''}</div>`).join('')}</div>`
    : '<p class="small mute">У цьому місяці лікарняних немає.</p>';
  if (lead) b += `<details class="small"${list.length ? '' : ' open'}><summary>➕ Додати лікарняний</summary>` + form('tabsick', m,
    `<div class="grid2">${fSel('Працівник', 'personId', people.map(p => [p.id, p.pib]), '', { req: true, none: '— виберіть —' })}${fSel('Вид', 'code', [['ТН', 'ТН — оплачувана непрацездатність'], ['НН', 'НН — неоплачувана непрацездатність']], 'ТН')}</div>
     <div class="grid2">${fInp('З', 'from', from, { type: 'date', req: true })}${fInp('По', 'to', '', { type: 'date', hint: 'якщо ще триває — залиште порожнім і допишіть пізніше' })}</div>
     ${fInp('Примітка', 'note', '', { ph: 'напр. № листка непрацездатності' })}`, { submit: 'Зберегти лікарняний' }) + '</details>';
  return card('Лікарняні', b);
}
FORMS.tabsick = async (d, m) => {
  if (!isLead()) return toast('Лише для керівника');
  if (!d.personId || !d.from) return toast('Виберіть працівника й дату початку');
  if (d.to && d.to < d.from) return toast('Дата «по» раніша за «з»');
  await save(TAB_SICK_T, { personId: d.personId, from: d.from, to: d.to || d.from, code: d.code === 'НН' ? 'НН' : 'ТН', note: String(d.note || '').trim() });
  savedMsg('Лікарняний збережено'); render();
};
ACTS.tabsickdel = async d => {
  if (!await ask('Видалити лікарняний? Дні знову рахуватимуться автоматично.', 'Видалити')) return;
  await remove(TAB_SICK_T, d.id);
  savedMsg('Видалено'); render();
};

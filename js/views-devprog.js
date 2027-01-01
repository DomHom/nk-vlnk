/* НК ВЛНК — Програма розвитку ВЛНК на рік: пункти за напрямами, відмітка виконання (галочка),
   опис виконання (що зроблено, документ, дата), прострочені пункти, звіт у Excel. Таблиця «ПрограмаРозвитку». */
'use strict';

const DP_T = 'ПрограмаРозвитку';
const DP_DIRS = [
  ['Персонал', 'Персонал і структура'],
  ['НД', 'Нормативна база'],
  ['Обладнання', 'Обладнання і метрологія'],
  ['ОП', 'Охорона праці та радіаційна безпека'],
  ['Цифра', 'Цифровізація та нормування']
];
const DP_Q = [['I', 'I квартал'], ['II', 'II квартал'], ['III', 'III квартал'], ['IV', 'IV квартал'], ['Рік', 'протягом року'], ['Щокв.', 'щокварталу']];
const DP_ST = [['не розпочато', 'не розпочато'], ['в роботі', 'в роботі'], ['виконано', 'виконано'], ['скасовано', 'скасовано']];
const dpYear = () => UI.dpy || String(new Date().getFullYear() < 2027 ? 2027 : new Date().getFullYear());
const dpDirName = k => (DP_DIRS.find(x => x[0] === k) || [k, k])[1];
const dpDirNo = k => Math.max(0, DP_DIRS.findIndex(x => x[0] === k)) + 1;
const dpDone = x => x.status === 'виконано';
const dpItems = Y => all(DP_T).filter(x => String(x.year) === String(Y))
  .sort((a, b) => dpDirNo(a.dir) - dpDirNo(b.dir) || num(a.order) - num(b.order) || String(a.title).localeCompare(String(b.title), 'uk'));
/** Кінець кварталу (дата) — для позначки «прострочено». */
function dpDue(x) {
  const q = { I: '03-31', II: '06-30', III: '09-30', IV: '12-31', 'Рік': '12-31' }[x.quarter];
  return q ? x.year + '-' + q : '';
}
const dpLate = x => !dpDone(x) && x.status !== 'скасовано' && dpDue(x) && today() > dpDue(x);
/** Відсоток виконання (скасовані пункти не рахуються). */
function dpPct(list) {
  const l = list.filter(x => x.status !== 'скасовано');
  return l.length ? Math.round(l.filter(dpDone).length / l.length * 100) : 0;
}

// Пункти Програми розвитку ВЛНК ОРУ на 2027 рік: [напрям, квартал, назва, зміст, відповідальний]
const DP_SEED_2027 = [
  ['Персонал', 'I', 'Обґрунтування введення 2 посад інженерів-дефектоскопістів ІІ кат.', 'Подати службову записку начальнику ОРУ та управлінню діагностики: по одному керівнику робіт з числа ІТП на кожну з 4 бригад.', 'Начальник ВЛНК'],
  ['Персонал', 'I', 'Заступник відповідального за РБ, РК і облік ДІВ', 'Призначити наказом одного з інженерів; внести зміни до Настанови з якості при поводженні з ДІВ і переліку осіб категорії «А».', 'Начальник ВЛНК'],
  ['Персонал', 'I', 'Навчання водіїв-дефектоскопістів', 'Навчання, інструктаж і перевірка знань за професією водія (інструкції № 2.6, № 2.8) для дефектоскопістів, які суміщують обовʼязки водія.', 'Начальник ВЛНК'],
  ['Персонал', 'II', 'Прийняття і стажування нових інженерів', 'Після затвердження штатного розпису — прийняти 2 інженерів, стажування 2–15 змін або дублювання не менше 6 змін, закріплення наказом.', 'Начальник ВЛНК'],
  ['Персонал', 'III', 'Сертифікація фахівців з AT', 'Навчання і сертифікація 2 фахівців з акустико-емісійного контролю (поза межами угоди з постачальником обладнання).', 'Начальник ВЛНК'],
  ['Персонал', 'IV', 'Сертифікація нових інженерів на II рівень', 'RT, UT, VT за ДСТУ EN ISO 9712, якщо на момент прийняття сертифікатів немає.', 'Начальник ВЛНК'],
  ['Персонал', 'Рік', 'Продовження і ресертифікація сертифікатів ISO 9712', 'RT, UT, VT, PT — за графіком строків дії сертифікатів.', 'Начальник ВЛНК'],
  ['Персонал', 'Рік', 'План розвитку персоналу 2026–2027', 'Виконання плану навчання (теорія RT — 10/12 год).', 'Начальник ВЛНК'],
  ['НД', 'I', 'Інструкція з ОП № 1.22 — нова редакція', 'Затвердити нову редакцію (строк перегляду минув 27.12.2025), провести позаплановий інструктаж усім дефектоскопістам.', 'Начальник ВЛНК, інженер з ОП'],
  ['НД', 'I', 'Перелік інструкцій з ОП і ПБ для працівників ВЛНК', 'Доповнити інструкціями № 2.1, 2.2, 2.21, 2.31, 2.34 (наказ № 450); вказати номер інструкції для офісних приміщень.', 'Начальник ВЛНК'],
  ['НД', 'I', 'Контрольні рівні радіаційної безпеки', 'Переглянути й погодити з ГУ Держпродспоживслужби в Київській області (діють з 05.02.2024, перегляд раз на 3 роки) — до 05.02.2027.', 'Відповідальний за РБ'],
  ['НД', 'I', 'Положення про ВЛНК ОРУ', 'Затвердити редакцію 2026 року зі змінами щодо нових посад і заміщення.', 'Начальник ВЛНК'],
  ['НД', 'I', 'Методики RT, VT, PT, UT 2026', 'Затвердити, ознайомити персонал, внести до реєстру НД.', 'Начальник ВЛНК'],
  ['НД', 'I', 'Норми витрат реактивів PT (MR Chemie)', 'Підбити підсумки випробувального періоду (грудень 2026 – лютий 2027, зважування балонів), затвердити постійні норми — у березні.', 'Начальник ВЛНК'],
  ['НД', 'I', 'Порядок вхідного контролю зварювальних матеріалів', 'Затвердити разом із формою акта перевірки електродів.', 'Начальник ВЛНК'],
  ['НД', 'II', 'Посадові інструкції нових інженерів', 'Передбачити функції керівника робіт і заступника відповідального за ДІВ.', 'Начальник ВЛНК'],
  ['НД', 'IV', 'Методика AT', 'Розробити за розділом 15 НДТОВ 01-029:2025 після сертифікації фахівців.', 'Начальник ВЛНК'],
  ['НД', 'Щокв.', 'Актуалізація реєстру НД ВЛНК', 'Перевірка строків перегляду документів, внесення нових редакцій.', 'Начальник ВЛНК'],
  ['Обладнання', 'I', 'Інвентаризація ЗВТ і графік повірки на рік', 'Єдиний реєстр ЗВТ на порталі; жодного протоколу чи акта ДДК з простроченими приладами.', 'Інженери-дефектоскопісти'],
  ['Обладнання', 'II', 'Дозиметри-радіометри', 'По одному на кожну бригаду з RT (4 шт.) замість списаного МКС-05 «ТЕРРА».', 'Начальник ВЛНК'],
  ['Обладнання', 'II', 'Індикатори якості зображення (IQI)', 'Дротяні й канавкові за ДСТУ EN ISO 19232 замість канавкового еталона за ГОСТ 7512-82.', 'Начальник ВЛНК'],
  ['Обладнання', 'II', 'Комплекти VT на кожну бригаду', 'УШС-3, ШЦ-І, лупи, дзеркало, ліхтар — замість списаного комплекту ВОК.', 'Начальник ВЛНК'],
  ['Обладнання', 'II', 'Товщиномір покриттів', 'Замість NOVOTEST ТП-1 (UT без зняття ЛФП, п. 10.20 НДТОВ).', 'Начальник ВЛНК'],
  ['Обладнання', 'III', 'Рентгенапарат замість ERESCO 65 MF4', 'Переносний апарат до 300 кВ; зміни до ліцензії Держатомрегулювання та санітарного паспорта.', 'Начальник ВЛНК'],
  ['Обладнання', 'III', 'Оргтехніка замість списаної', 'Ноутбуки для бригад (портал, КАСК), телефони, ДБЖ — за стандартом Товариства.', 'Начальник ВЛНК'],
  ['Обладнання', 'Рік', 'UT з фазованими решітками', 'Оцінити доцільність для заміни частини RT і зниження дозового навантаження.', 'Начальник ВЛНК'],
  ['ОП', 'I', 'Ліцензія Держатомрегулювання і санітарні паспорти', 'Перевірити строки дії, спланувати переоформлення.', 'Відповідальний за РБ'],
  ['ОП', 'I', 'Контроль загазованості в шурфах', 'Газоаналізатори для бригад або домовленість з ЛВУМГ про аналіз повітря їхніми приладами.', 'Начальник ВЛНК'],
  ['ОП', 'II', 'ЗІЗ для нових інженерів', 'За позицією 14 Норм видачі ЗІЗ; індивідуальні дозиметри ТЛД, медогляд.', 'Начальник ВЛНК'],
  ['ОП', 'III', 'Тренування з ліквідації радіаційної аварії', 'За Планом заходів на випадок радіаційної аварії.', 'Відповідальний за РБ'],
  ['ОП', 'Щокв.', 'Інструктаж з РБ, заміри потужності дози, облік доз', 'Щоквартальний інструктаж, заміри на робочих місцях і межі РНЗ, облік доз ТЛД (контрольні рівні 14,0 мЗв/рік; 8,0 мкЗв/год).', 'Відповідальний за РБ'],
  ['ОП', 'Рік', 'Заміри випромінювачів і перевірка захисних пристроїв', 'Не рідше двох разів на рік; щорічна перевірка заземлення рентгенапаратів.', 'Відповідальний за РК'],
  ['ОП', 'Рік', 'Цільові інструктажі перед роботами за нарядом-допуском', 'Перед кожною роботою за нарядом-допуском; фіксація на порталі з фото журналу. Шурфи — лише з двома виходами.', 'Інженери-дефектоскопісти'],
  ['Цифра', 'I', 'Робота всіх бригад на порталі «НК ВЛНК»', 'Завдання, протоколи, витрати матеріалів, видане обладнання, ЗІЗ, проблемні питання з фото, офлайн-режим на трасі.', 'Начальник ВЛНК'],
  ['Цифра', 'I', 'Закриття старих порталів', 'Портал ВЛНК і ВЛНК+ — після перевірки повноти перенесених даних.', 'Начальник ВЛНК'],
  ['Цифра', 'II', 'Норми часу й матеріалів RT у SAP', 'Норми часу RT для Ø57–1420 з мінімальною кількістю експозицій, норми плівки й екранів RCF (Методика RT 2026).', 'Начальник ВЛНК'],
  ['Цифра', 'Рік', 'Звірка витрат матеріалів з нормами', 'Щомісяця: реактиви PT, хімреактиви RT, контактна рідина — за даними порталу і КАСК; відхилення не більше 10 %.', 'Начальник ВЛНК'],
  ['Цифра', 'IV', 'Аналіз виконання програми і програма на наступний рік', 'Звіт про виконання, проєкт програми розвитку на наступний рік.', 'Начальник ВЛНК']
];

// ───────── екран «Програма розвитку» ─────────
ROUTES.devprog = () => {
  if (isVisitor()) return denied();
  const Y = dpYear(), lead = isLead(), f = UI.dpf || 'all';
  const items = dpItems(Y);
  let h = `<div class="row between wrap gap">${seg('dpy', ['2027', '2028'].map(y => [y, y]), Y)}${seg('dpf', [['all', 'Усі'], ['open', 'Невиконані'], ['late', 'Прострочені'], ['done', 'Виконані']], f)}</div>`;
  if (!items.length) {
    h += lead ? card('Програма розвитку ' + Y, `<p>Пунктів програми на ${esc(Y)} рік ще немає.</p>` +
      (DP_SEED_2027.length && Y === '2027' ? `<button type="button" class="btn primary" data-act="dpseed">Заповнити пунктами Програми розвитку 2027 (${DP_SEED_2027.length})</button> ` : '') +
      `<a class="btn ghost" href="#/dpform/new">+ Додати пункт</a>`) : empty('Програму розвитку на цей рік ще не внесено');
    return page('Програма розвитку ' + Y, h, '#/menu');
  }
  const act = items.filter(x => x.status !== 'скасовано');
  h += `<section class="card">${kpis([['пунктів', act.length], ['виконано', act.filter(dpDone).length], ['в роботі', act.filter(x => x.status === 'в роботі').length], ['прострочено', act.filter(dpLate).length]])}${bar(dpPct(items))}<p class="small mute">Виконано ${dpPct(items)} % пунктів програми${items.length - act.length ? ` (скасовані — ${items.length - act.length} — не враховано)` : ''}.</p></section>`;
  if (lead) h += `<div class="row gap wrap"><a class="btn ghost small" href="#/dpform/new">+ Додати пункт</a><button type="button" class="btn ghost small" data-act="dpxlsx">⬇ Звіт про виконання (Excel)</button></div>`;
  const show = x => f === 'all' || (f === 'done' && dpDone(x)) || (f === 'open' && !dpDone(x) && x.status !== 'скасовано') || (f === 'late' && dpLate(x));
  DP_DIRS.forEach(([k, name]) => {
    const all_ = items.filter(x => x.dir === k), list = all_.filter(show);
    if (!list.length) return;
    const pct = dpPct(all_);
    h += card(`${dpDirNo(k)}. ${esc(name)}`, bar(pct) + list.map(x => dpRow(x, lead)).join(''), `<span class="small mute">${all_.filter(dpDone).length}/${all_.filter(x => x.status !== 'скасовано').length} · ${pct} %</span>`);
  });
  const other = items.filter(x => !DP_DIRS.some(d => d[0] === x.dir) && show(x));
  if (other.length) h += card('Інше', other.map(x => dpRow(x, lead)).join(''));
  if (f !== 'all' && !items.some(show)) h += empty('Немає пунктів за цим фільтром');
  return page('Програма розвитку ' + Y, h, '#/menu');
};
function dpRow(x, lead) {
  const done = dpDone(x), canc = x.status === 'скасовано';
  const st = done ? badge('виконано' + (x.doneAt ? ' ' + uaDate(x.doneAt) : ''), 'ok') : canc ? badge('скасовано', 'mute') : dpLate(x) ? badge('прострочено', 'bad') : x.status === 'в роботі' ? badge('в роботі', 'pri') : '';
  const q = (DP_Q.find(z => z[0] === x.quarter) || ['', x.quarter || ''])[1];
  const box = lead
    ? `<button type="button" class="btn icon dpchk${done ? ' on' : ''}" data-act="dptoggle" data-id="${esc(x.id)}" aria-label="${done ? 'Зняти відмітку виконання' : 'Відмітити виконаним'}" title="${done ? 'Зняти відмітку' : 'Відмітити виконаним'}">${done ? '☑' : '☐'}</button>`
    : `<span class="dpchk${done ? ' on' : ''}" aria-hidden="true">${done ? '☑' : '☐'}</span>`;
  return `<div class="item dp${done ? ' dpdone' : ''}${canc ? ' dpcanc' : ''}"><div class="row gap dprow">${box}<div class="dpbody">
    <div class="row between wrap gap"><b>${esc(x.num || '')} ${esc(x.title || '')}</b><span class="row gap">${st}${lead ? `<a class="small" href="#/dpform/${esc(x.id)}" title="Змінити пункт і опис виконання">✏️</a>` : ''}</span></div>
    ${x.content ? `<span class="small">${esc(x.content)}</span>` : ''}
    <span class="small mute">${esc(q)}${x.resp ? ' · ' + esc(x.resp) : ''}</span>
    ${x.result ? `<div class="note ok small"><b>Виконання:</b> ${esc(x.result)}${x.link ? ` · <a href="${esc(x.link)}" target="_blank" rel="noopener">документ</a>` : ''}${x.doneBy ? ` <span class="mute">(${esc(x.doneBy)})</span>` : ''}</div>` : (x.link ? `<a class="small" href="${esc(x.link)}" target="_blank" rel="noopener">документ</a>` : '')}
  </div></div></div>`;
}

// ───────── пункт програми (вікно) ─────────
ROUTES.dpform = id => {
  if (!isLead()) return denied();
  const x = id && id !== 'new' ? get(DP_T, id) : null;
  if (id && id !== 'new' && !x) return notFound();
  const v = x || { year: dpYear(), dir: UI.dpDir || 'Персонал', quarter: 'I', status: 'не розпочато' };
  const st = UI.dpMark === id ? 'виконано' : v.status;
  const body = (UI.dpMark === id ? '<p class="note ok small">Пункт позначено виконаним — опишіть, що зроблено: документ, номер, дата.</p>' : '') +
    `<div class="grid2">${fSel('Напрям', 'dir', DP_DIRS, v.dir)}${fSel('Строк', 'quarter', DP_Q, v.quarter)}</div>` +
    fInp('Пункт програми', 'title', v.title, { req: true }) +
    fArea('Зміст пункту', 'content', v.content, { rows: 2 }) +
    `<div class="grid2">${fInp('Відповідальний', 'resp', v.resp, { list: 'dpresp' })}${fSel('Стан', 'status', DP_ST, st)}</div>` +
    `<datalist id="dpresp">${['Начальник ВЛНК', 'Інженери-дефектоскопісти', 'Відповідальний за РБ', 'Відповідальний за РК', 'Начальник ВЛНК, інженер з ОП', ...staffOpts().map(p => p[1])].map(s => `<option value="${esc(s)}">`).join('')}</datalist>` +
    fArea('Опис виконання', 'result', v.result, { rows: 4, ph: 'Що зроблено: наказ / службова записка № від …, документ затверджено …, придбано …' }) +
    `<div class="grid2">${fInp('Дата виконання', 'doneAt', v.doneAt || (st === 'виконано' ? today() : ''), { type: 'date' })}${fInp('Посилання на документ', 'link', v.link, { type: 'url', ph: 'https://…' })}</div>`;
  return page(x ? 'Пункт програми' : 'Новий пункт програми', form('dpform', id || 'new', body, { submit: 'Зберегти', del: x ? { t: DP_T, id: x.id, back: '#/devprog' } : null }), '#/devprog');
};
FORMS.dpform = async (d, id) => {
  if (!need(d, [['title', 'пункт програми']])) return;
  const x = id && id !== 'new' ? get(DP_T, id) : null;
  const Y = x ? x.year : dpYear();
  const row = { ...(x || {}), ...d, year: Y };
  if (!x) {
    const same = all(DP_T).filter(z => String(z.year) === String(Y) && z.dir === d.dir);
    row.order = same.reduce((m, z) => Math.max(m, num(z.order)), 0) + 1;
    row.num = dpDirNo(d.dir) + '.' + row.order;
  } else if (x.dir !== d.dir) {
    const same = all(DP_T).filter(z => String(z.year) === String(Y) && z.dir === d.dir && z.id !== x.id);
    row.order = same.reduce((m, z) => Math.max(m, num(z.order)), 0) + 1;
    row.num = dpDirNo(d.dir) + '.' + row.order;
  }
  if (row.status === 'виконано') { if (!row.doneAt) row.doneAt = today(); if (!x || !dpDone(x) || !row.doneBy) row.doneBy = meShort(); }
  else { row.doneAt = ''; row.doneBy = ''; }
  await save(DP_T, row);
  UI.dpMark = ''; UI.dirty = false; UI.dpDir = d.dir;
  savedMsg(row.status === 'виконано' ? 'Пункт відмічено виконаним' : 'Пункт збережено');
  if (DLG.el) dlgDone(); else go('#/devprog');
};

// ───────── дії ─────────
ACTS.dptoggle = async d => {
  if (!isLead()) return;
  const x = get(DP_T, d.id); if (!x) return;
  if (dpDone(x)) {
    if (!await ask(`Зняти відмітку виконання з пункту «${x.num || ''} ${x.title}»?${x.result ? ' Опис виконання залишиться.' : ''}`, 'Зняти')) return;
    await save(DP_T, { ...x, status: 'в роботі', doneAt: '', doneBy: '' });
    savedMsg('Відмітку знято'); render(); return;
  }
  await save(DP_T, { ...x, status: 'виконано', doneAt: today(), doneBy: meShort() });
  savedMsg('Пункт відмічено виконаним');
  if (!x.result) { UI.dpMark = x.id; openDlg('route', '#/dpform/' + x.id); } else render();
};
ACTS.dpseed = async () => {
  const Y = dpYear();
  if (dpItems(Y).length) return toast('Пункти на цей рік уже є');
  if (!await ask(`Внести ${DP_SEED_2027.length} пунктів Програми розвитку ВЛНК на ${Y} рік? Їх можна буде змінювати, видаляти й доповнювати.`, 'Внести')) return;
  const ord = {};
  for (const [dir, quarter, title, content, resp] of DP_SEED_2027) {
    ord[dir] = (ord[dir] || 0) + 1;
    await save(DP_T, { year: Y, dir, quarter, title, content, resp, status: 'не розпочато', order: ord[dir], num: dpDirNo(dir) + '.' + ord[dir] });
  }
  savedMsg('Програму внесено'); render();
};
ACTS.dpxlsx = async () => {
  const Y = dpYear(), items = dpItems(Y);
  try {
    await loadExcel();
    const wb = wbNew(), ws = wb.addWorksheet('Програма ' + Y, { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const thin = { style: 'thin' }, box = { top: thin, left: thin, bottom: thin, right: thin };
    ws.addRow([`Виконання Програми розвитку ВЛНК ОРУ на ${Y} рік станом на ${uaDate(today())}`]).font = { name: FONT, size: 13, bold: true };
    ws.addRow([`Виконано ${dpPct(items)} % пунктів (${items.filter(dpDone).length} з ${items.filter(x => x.status !== 'скасовано').length})`]).font = { name: FONT, size: 11 };
    ws.addRow([]);
    const hdr = ws.addRow(['№', 'Пункт програми', 'Зміст', 'Строк', 'Відповідальний', 'Стан', 'Дата виконання', 'Опис виконання']);
    hdr.eachCell(c => { c.font = { name: FONT, size: 10, bold: true }; c.border = box; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
    DP_DIRS.forEach(([k, name]) => {
      const list = items.filter(x => x.dir === k); if (!list.length) return;
      const g = ws.addRow([`${dpDirNo(k)}. ${name}`]); ws.mergeCells(g.number, 1, g.number, 8);
      g.getCell(1).font = { name: FONT, size: 10, bold: true }; g.getCell(1).border = box;
      list.forEach(x => {
        const r = ws.addRow([x.num || '', x.title || '', x.content || '', (DP_Q.find(z => z[0] === x.quarter) || ['', x.quarter || ''])[1], x.resp || '', dpLate(x) ? 'прострочено' : (x.status || ''), x.doneAt ? uaDate(x.doneAt) : '', [x.result, x.link].filter(Boolean).join('\n')]);
        r.eachCell({ includeEmpty: true }, (c, i) => { if (i <= 8) { c.font = { name: FONT, size: 10, color: dpLate(x) && i === 6 ? { argb: 'FFB91C1C' } : undefined }; c.border = box; c.alignment = { vertical: 'top', wrapText: true, horizontal: [1, 4, 6, 7].includes(i) ? 'center' : 'left' }; } });
      });
    });
    [7, 38, 50, 14, 22, 13, 12, 50].forEach((w, i) => ws.getColumn(i + 1).width = w);
    ws.views = [{ state: 'frozen', ySplit: 4 }];
    const buf = await wb.xlsx.writeBuffer();
    const res = await saveFile(`Програма_розвитку_ВЛНК_${Y}_виконання.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    if (res !== 'declined') toast('Звіт збережено');
  } catch (e) { toast('Не вдалося: ' + (e.message || e)); }
};

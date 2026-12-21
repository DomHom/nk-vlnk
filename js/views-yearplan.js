/* Портал ВЛНК — річний план помісячно (2027 і далі): обʼєкти ЛЧ (капремонти, м) і діагностика переходів (обʼєкт),
   імпорт з графіка робіт ОРУ (Excel), розрахунок стиків RT і матеріалів за нормами порталу (плівка, проявник, фіксаж на 1 стик). */
'use strict';

const YP_CATS = [['ЛЧ', 'ЛЧ — капремонти'], ['Перехід', 'Діагностика переходів']];
const YP_STEP = 50; // типово: 1 стик RT на 50 м ремонту (як у плані 2026–2027: ⌈довжина / 50⌉)
const ypYear = () => UI.ypy || '2027';
const ypMonths = Y => MONTHS.map((mn, i) => [Y + '-' + z2(i + 1), mn]);
const ypCat = o => o.planCat || (/^Перехід|^ТД(АД|ЗД|ЗАЛ)/.test(String(o.short || o.name || '')) ? 'Перехід' : 'ЛЧ');
const ypDiam = o => num(String(o.diameter || '').split(/[,;\s]+/)[0]);
/** Обʼєкти з планом на рік (або позначені категорією плану). */
const ypObjects = Y => all('Обʼєкти').filter(o => !truthy(o.deleted) && (num(o['plan' + Y]) || Object.keys(obj(o.monthly)).some(k => k.startsWith(Y + '-') && num(obj(o.monthly)[k])) || (o.planCat && o.planYear === Y)));
/** Помісячний план на рік: заданий у картці / з графіка; якщо є лише річний план (план 2026, м) — розподіл
    за днями завдань бригад на обʼєкті в цьому році, інакше рівномірно від місяця «Початок <рік>» до грудня. */
function ypMon(o, Y) {
  const src = obj(o.monthly), mon = {};
  Object.keys(src).filter(k => k.startsWith(Y + '-') && num(src[k])).forEach(k => { mon[k] = num(src[k]); });
  if (Object.keys(mon).length) return mon;
  const tot = ypCat(o) === 'Перехід' ? (num(o['plan' + Y]) || 1) : num(o['plan' + Y]);
  if (!tot) return mon;
  const ks = ypMonths(Y).map(([k]) => k), w = {};
  all('Завдання').filter(t => t.objectId === o.id && !truthy(t.deleted) && t.dateFrom).forEach(t => {
    let d = String(t.dateFrom).slice(0, 10); const to = String(t.dateTo || t.dateFrom).slice(0, 10);
    for (let i = 0; d <= to && i < 400; i++, d = addDays(d, 1)) if (d.startsWith(Y + '-')) w[ym(d)] = (w[ym(d)] || 0) + 1;
  });
  if (!Object.keys(w).length) { const st = String(o['start' + Y] || '').slice(0, 7); ks.filter(k => !st.startsWith(Y) || k >= st).forEach(k => { w[k] = 1; }); }
  const W = Object.values(w).reduce((a, b) => a + b, 0);
  let acc = 0, prev = 0;
  ks.forEach(k => { if (!w[k]) return; acc += w[k]; const v = Math.round(tot * acc / W) - prev; prev += v; if (v) mon[k] = v; });
  mon._est = 1;
  return mon;
}
/** Стики RT по місяцях: для ЛЧ — ⌈накопичено м / крок⌉ (сума = ⌈план / крок⌉), для переходів — задана кількість у місяці робіт. */
function ypJoints(o, Y) {
  const mon = ypMon(o, Y), res = {};
  if (ypCat(o) === 'Перехід') {
    const per = num(o.rtJointsPlan);
    ypMonths(Y).forEach(([k]) => { res[k] = num(mon[k]) ? per * num(mon[k]) : 0; });
    return res;
  }
  const step = num(o.rtStep) || YP_STEP;
  let cum = 0, prev = 0;
  ypMonths(Y).forEach(([k]) => { cum += num(mon[k]); const j = Math.ceil(cum / step - 1e-9); res[k] = Math.max(0, j - prev); prev = j; });
  if (o.rtJointsPlan !== undefined && o.rtJointsPlan !== '' && o.rtJointsPlan !== null) { // кількість стиків задана (з графіка ОРУ або вручну) — розподіл пропорційно метрам, найбільші залишки
    const want = Math.round(num(o.rtJointsPlan)), ks = ypMonths(Y).map(([k]) => k), w = ks.map(k => num(mon[k])), W = w.reduce((a, b) => a + b, 0);
    ks.forEach(k => { res[k] = 0; });
    if (want && W) {
      const exact = w.map(x => x / W * want), base = exact.map(Math.floor);
      let left = want - base.reduce((a, b) => a + b, 0);
      exact.map((x, i) => [x - base[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0 && w[i]) { base[i]++; left--; } });
      ks.forEach((k, i) => { res[k] = base[i]; });
    }
  }
  return res;
}
/** Матеріали RT на n стиків діаметра d за нормами порталу. */
function ypMat(d, n) {
  const nm = normFor(d);
  return nm ? { film: n * num(nm.film), dev: n * num(nm.dev), fix: n * num(nm.fix), ok: true } : { film: 0, dev: 0, fix: 0, ok: !n };
}

/** Людино-години на 1 стик для обʼєкта: RT (норма rtHours або загальна з налаштувань) + VT-W, якщо метод є в обʼєкті. */
function ypMh(o) {
  const nm = normFor(ypDiam(o)), fb = num(setting('rtNormHours', '0.5'));
  const rt = nm && num(nm.rtHours) ? num(nm.rtHours) : fb;
  const vt = methodsOf(o.methods).includes('VT-W') && nm ? num(nm.vtHours) : 0;
  return rt + vt;
}
/** Потреба (план) по місяцях: {k: {j, film, dev, fix, mh}} і перелік діаметрів без норм. */
function ypNeed(list, Y) {
  const res = {}, noNorm = new Set();
  ypMonths(Y).forEach(([k]) => { res[k] = { j: 0, film: 0, dev: 0, fix: 0, mh: 0 }; });
  list.forEach(o => {
    const J = ypJoints(o, Y), d = ypDiam(o), mh = ypMh(o);
    ypMonths(Y).forEach(([k]) => { if (!J[k]) return; const m = ypMat(d, J[k]); if (!m.ok) noNorm.add(d || '—'); const x = res[k]; x.j += J[k]; x.film += m.film; x.dev += m.dev; x.fix += m.fix; x.mh += J[k] * mh; });
  });
  return { res, noNorm };
}
/** Виконання по місяцях зі щоденних звітів по обʼєктах плану: стики RT, матеріали, люд-год. */
function ypFact(list, Y, f) {
  const ids = new Set(list.map(o => o.id)), res = {}, out = {};
  const pick = f || (r => ids.has(r.objectId));
  ypMonths(Y).forEach(([k]) => {
    const reps = reportsIn(k + '-01', monthEnd(k), pick), q = agg(reps), q2 = agg(reps.filter(r => !ids.has(r.objectId)));
    res[k] = { j: q.rt, film: q.film, dev: q.dev, fix: q.fix, mh: q.manH }; out[k] = { j: q2.rt, mh: q2.manH };
  });
  res._out = out;
  return res;
}
/** Фільтр звітів року під вибрані категорію і ЛВУМГ (усі обʼєкти, зокрема поза планом). */
function ypRepFilter(cat, lv) {
  return r => { const o = get('Обʼєкти', r.objectId); if (!o) return cat === 'all' && !lv; return (cat === 'all' || ypCat(o) === cat) && (!lv || o.lvumg === lv); };
}
function ypNeedCard(list, Y, f) {
  const M = ypMonths(Y), { res: need, noNorm } = ypNeed(list, Y), fact = ypFact(list, Y, f);
  const MET = [['j', 'Стики RT, шт', fmtN], ['film', 'Плівка, дм²', fmtN3], ['dev', 'Проявник, л', fmtN3], ['fix', 'Фіксаж, л', fmtN3], ['mh', 'Людино-години', fmtN]];
  const sumY = (o, k) => M.reduce((s, [m]) => s + o[m][k], 0);
  const cur = ym(today());
  const body = MET.map(([k, label, f]) => {
    const rest = m => Math.max(0, need[m][k] - fact[m][k]);
    const line = (name, g, cls = '') => `<tr class="${cls}"><th class="tsticky">${name}</th>${M.map(([m]) => `<td${m === cur ? ' class="tc-ps"' : ''}>${g(m) ? f(g(m)) : ''}</td>`).join('')}<td><b>${f(g(null))}</b></td></tr>`;
    return `<tr class="grp"><th class="tsticky" colspan="${M.length + 2}">${label}</th></tr>` +
      line('потреба', m => m ? need[m][k] : sumY(need, k)) +
      line('виконано', m => m ? fact[m][k] : sumY(fact, k)) +
      line('залишок', m => m ? rest(m) : Math.max(0, sumY(need, k) - sumY(fact, k)), 'rest');
  }).join('');
  const outJ = M.reduce((s, [m]) => s + fact._out[m].j, 0), outH = M.reduce((s, [m]) => s + fact._out[m].mh, 0);
  const est = list.filter(o => ypMon(o, Y)._est).length;
  return card('Потреба, виконання і залишок · ' + Y,
    `<div class="tw tabgrid"><table class="tab yp ypneed"><thead><tr><th class="tsticky"></th>${M.map(([, mn]) => `<th>${mn.slice(0, 3)}</th>`).join('')}<th>Рік</th></tr></thead><tbody>${body}</tbody></table></div>` +
    `<p class="small mute">Потреба — за планом: стики RT × норми для діаметра (плівка, проявник, фіксаж; людино-години — RT і VT-W на 1 стик). Виконано — зі щоденних звітів за рік (стики RT, витрачені матеріали, відпрацьовані людино-години бригад) — по всіх обʼєктах вибраної категорії і ЛВУМГ${outJ || outH ? `, з них поза річним планом: ${fmtN(outJ)} стиків RT, ${fmtN(outH)} люд-год` : ''}.${est ? ` Для ${est} обʼєктів помісячного плану немає — річний план розподілено за днями завдань бригад (або рівномірно від дати початку), позначено «≈».` : ''} Залишок = потреба − виконано (місяць — за планом цього місяця; рік — від річної потреби).</p>` +
    (typeof stkState === 'function' && ['film', 'dev', 'fix'].some(k => stkState(k).known) ? `<p class="small"><b>На складі зараз:</b> ${[['film', 'плівка', 'дм²'], ['dev', 'проявник', 'л'], ['fix', 'фіксаж', 'л']].map(([k, n, u]) => { const st = stkState(k); return st.known ? `${n} ${fmtN3(st.bal)} ${u}` : ''; }).filter(Boolean).join(' · ')} — <a href="#/stock">склад матеріалів</a></p>` : '') +
    (noNorm.size ? `<div class="note warn">Немає норм матеріалів для діаметрів: ${[...noNorm].map(esc).join(', ')} — додайте їх у «Норми матеріалів».</div>` : ''));
}

// ───────── екран «План року» ─────────
ROUTES.yearplan = () => {
  if (isVisitor()) return denied();
  const Y = ypYear(), lead = isLead();
  const cat = UI.ypc || 'all', lv = UI.ypl || '';
  const objs = ypObjects(Y);
  const lvs = [...new Set(objs.map(o => o.lvumg).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'));
  const list = objs.filter(o => (cat === 'all' || ypCat(o) === cat) && (!lv || o.lvumg === lv))
    .sort((a, b) => ypCat(a).localeCompare(ypCat(b), 'uk') || String(a.lvumg || '').localeCompare(String(b.lvumg || ''), 'uk') || String(a.short).localeCompare(String(b.short), 'uk'));
  const M = ypMonths(Y);
  let h = `<div class="row between wrap gap">${seg('ypy', ['2026', '2027', '2028'].map(y => [y, y]), Y)}${seg('ypc', [['all', 'Усі'], ...YP_CATS.map(([k]) => [k, k === 'ЛЧ' ? 'ЛЧ' : 'Переходи'])], cat)}
    <select data-set="ypl" class="small"><option value="">Усі ЛВУМГ</option>${lvs.map(x => `<option${x === lv ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`;
  if (lead) h += `<div class="row gap wrap"><a class="btn ghost small" href="#/ypimport">⬆ Імпорт з графіка ОРУ (Excel)</a>${MODE === 'live' ? '<button type="button" class="btn ghost small" data-act="sync">⟳ Оновити дані</button>' : ''}<button type="button" class="btn ghost small" data-act="ypxlsx"${list.length ? '' : ' disabled'}>⬇ План і матеріали в Excel</button></div>`;
  if (!list.length && reportsIn(Y + '-01-01', Y + '-12-31', ypRepFilter(cat, lv)).length) return page('План ' + Y, h + ypNeedCard([], Y, ypRepFilter(cat, lv)), '#/plan');
  if (!list.length) return page('План ' + Y, h + empty(lead ? 'Плану на цей рік ще немає. Імпортуйте графік робіт ОРУ або вкажіть помісячний план у картці обʼєкта.' : 'Плану на цей рік ще немає'), '#/plan');
  // підсумки по місяцях
  const tot = {}, totJ = {}, mat = {}, noNorm = new Set();
  M.forEach(([k]) => { tot[k] = { 'ЛЧ': 0, 'Перехід': 0 }; totJ[k] = 0; mat[k] = { film: 0, dev: 0, fix: 0 }; });
  const rows = list.map(o => {
    const mon = ypMon(o, Y), J = ypJoints(o, Y), c = ypCat(o), d = ypDiam(o);
    let sum = 0, js = 0;
    M.forEach(([k]) => { const v = num(mon[k]); sum += v; tot[k][c] += v; totJ[k] += J[k]; js += J[k]; const m = ypMat(d, J[k]); if (!m.ok) noNorm.add(d || '—'); mat[k].film += m.film; mat[k].dev += m.dev; mat[k].fix += m.fix; });
    return { o, mon, J, sum, js, c };
  });
  const head = `<tr><th class="tsticky">Обʼєкт</th><th>Ø</th><th>ЛВУМГ</th>${M.map(([, mn]) => `<th>${mn.slice(0, 3)}</th>`).join('')}<th>Разом</th><th>Стиків RT</th></tr>`;
  const body = rows.map(({ o, mon, J, sum, js, c }) => `<tr><th class="tsticky"><a href="#/object/${esc(o.id)}">${esc(o.short || o.name)}</a>${mon._est ? ' <span class="small mute" title="Помісячного плану немає — розподілено з річного плану">≈</span>' : ''}${lead ? ` <a class="small" href="#/ypobj/${esc(o.id)}" title="Змінити план">✏️</a>` : ''}</th><td>${esc(String(o.diameter || ''))}</td><td class="small">${esc(o.lvumg || '')}</td>${M.map(([k]) => `<td${num(mon[k]) ? ' class="tc-ps"' : ''}>${num(mon[k]) ? fmtN(num(mon[k])) + (J[k] ? `<br><small class="mute">${J[k]} ст.</small>` : '') : ''}</td>`).join('')}<td><b>${fmtN(sum)}</b> ${c === 'Перехід' ? 'об.' : 'м'}</td><td>${js || '—'}</td></tr>`).join('');
  const sumRow = (label, f) => `<tr class="tot"><th class="tsticky">${label}</th><td></td><td></td>${M.map(([k]) => `<td><b>${f(k)}</b></td>`).join('')}<td><b>${f(null)}</b></td><td></td></tr>`;
  const all12 = f => M.reduce((s, [k]) => s + f(k), 0);
  const foot = (cat !== 'Перехід' ? sumRow('ЛЧ, м', k => fmtN(k ? tot[k]['ЛЧ'] : all12(x => tot[x]['ЛЧ'])) || '') : '') +
    (cat !== 'ЛЧ' ? sumRow('Переходи, об.', k => fmtN(k ? tot[k]['Перехід'] : all12(x => tot[x]['Перехід'])) || '') : '') +
    sumRow('Стиків RT', k => fmtN(k ? totJ[k] : all12(x => totJ[x])));
  h += `<div class="tw tabgrid"><table class="tab yp"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>`;
  h += `<p class="small mute">Стики RT — з колонки «Кількість стиків» графіка ОРУ (розподілено по місяцях пропорційно метрам); якщо її немає — для ЛЧ 1 стик на кожні ${YP_STEP} м ремонту (крок можна змінити в плані обʼєкта, напр. 10 або 5 м при заміні труб), рахується наростаючим підсумком — за рік ⌈план / крок⌉. Для переходів — кількість стиків, вказана в плані обʼєкта. Матеріали — за <a href="#/norms">нормами витрат</a> для діаметра (плівка, проявник, фіксаж на 1 стик).</p>`;
  h = h.replace('<div class="tw tabgrid"><table class="tab yp">', ypNeedCard(list, Y, ypRepFilter(cat, lv)) + '<div class="tw tabgrid"><table class="tab yp">');
  return page('План ' + Y, h, '#/plan');
};

// ───────── план обʼєкта (вікно) ─────────
ROUTES.ypobj = id => {
  if (!isLead()) return denied();
  const o = get('Обʼєкти', id); if (!o) return notFound();
  const Y = ypYear(), mon = obj(o.monthly), c = ypCat(o);
  const body = `<p><b>${esc(o.short || '')}</b><br><span class="small mute">${esc(o.name || '')}</span></p>` +
    `<div class="grid2">${fSel('Категорія плану', 'planCat', YP_CATS, c)}${fInp('Діаметр, мм', 'diameter', o.diameter)}</div>` +
    `<fieldset class="f"><legend>План ${Y} по місяцях (${c === 'Перехід' ? 'обʼєктів' : 'метрів'})</legend><div class="grid4">${ypMonths(Y).map(([k, mn]) => fNum(mn, 'm_' + k, mon[k])).join('')}</div></fieldset>` +
    `<fieldset class="f"><legend>Стики RT</legend><div class="grid2">${fNum('Крок: 1 стик на, м', 'rtStep', o.rtStep, { ph: String(YP_STEP), hint: 'для ЛЧ; порожньо — ' + YP_STEP + ' м' })}${fNum(c === 'Перехід' ? 'Стиків RT на обʼєкт' : 'Або всього стиків за рік', 'rtJointsPlan', o.rtJointsPlan, { hint: c === 'Перехід' ? 'порожньо — без RT' : 'якщо відомо з проєкту — замість кроку' })}</div></fieldset>`;
  return page('План обʼєкта', form('ypobj', id, body, { submit: 'Зберегти' }), '#/yearplan');
};
FORMS.ypobj = async (d, id) => {
  const o = get('Обʼєкти', id); if (!o) return;
  const Y = ypYear(), mon = { ...obj(o.monthly) };
  let sum = 0, first = '';
  ypMonths(Y).forEach(([k]) => { const v = num(d['m_' + k]); if (v) { mon[k] = v; sum += v; if (!first) first = k + '-01'; } else delete mon[k]; delete d['m_' + k]; });
  const row = { ...o, ...d, monthly: JSON.stringify(mon), ['plan' + Y]: sum || '', planYear: Y };
  if (first && !o['start' + Y]) row['start' + Y] = first;
  Object.assign(row, ypMatPlan(row, Y));
  await save('Обʼєкти', row);
  UI.dirty = false; savedMsg('План збережено');
  if (DLG.el) dlgDone(); else go('#/yearplan');
};
/** План матеріалів обʼєкта на рік (для картки обʼєкта «Матеріали: план / використано»). */
function ypMatPlan(o, Y) {
  const J = ypJoints(o, Y), n = Object.values(J).reduce((a, b) => a + b, 0), m = ypMat(ypDiam(o), n);
  const r3 = x => Math.round(x * 1000) / 1000;
  return m.ok && n ? { filmPlan: r3(m.film), devPlan: r3(m.dev), fixPlan: r3(m.fix), rtJointsYear: n } : { rtJointsYear: n };
}

// ───────── імпорт з графіка робіт ОРУ ─────────
const ypNorm = s => String(s || '').toLowerCase().replace(/[^0-9a-zа-яієїґ]+/g, '');
const ypCell = v => v && typeof v === 'object' ? (v.result !== undefined ? v.result : v.richText ? v.richText.map(t => t.text).join('') : v.text !== undefined ? v.text : '') : v;
ROUTES.ypimport = () => {
  if (!isLead()) return denied();
  const P = UI.ypPreview;
  let h = card('Файл графіка', `<p class="small">Завантажте «Графік робіт ОРУ 2027» (аркуш «План ОРУ 2027»). Портал візьме рядки <b>ЛЧ</b> і <b>Диагност переходів</b>: коротку назву, повну назву, діаметр, ЛВУМГ, ТОРО, підзамовлення, ICP, довжину, факт до 2027 і план по місяцях.</p>
    <label class="btn primary upl">⬆ Вибрати файл Excel<input type="file" accept=".xlsx" data-ypfile="1"></label>
    <p class="small mute">Наявні обʼєкти знаходяться за ICP, підзамовленням ТОРО, короткою або повною назвою й оновлюються (інші поля картки — статус, відповідальний, координати — не змінюються). Нові — створюються.</p>`);
  if (P) {
    const n = P.rows.filter(x => !x.match).length, u = P.rows.filter(x => x.match && x.changed).length, s = P.rows.length - n - u;
    h += card(`Перевірка: ${esc(P.file)}`, `<p>Рядків: <b>${P.rows.length}</b> · нових обʼєктів: <b>${n}</b> · оновиться: <b>${u}</b> · без змін: <b>${s}</b></p>` +
      table(['', 'Коротка назва', 'Ø', 'ЛВУМГ', 'План, ' + P.year, 'Стиків', 'Знайдено на порталі'], P.rows.map(x => [x.match ? (x.changed ? badge('оновити', 'warn') : badge('без змін')) : badge('новий', 'ok'), esc(x.short), esc(String(x.diameter || '')), esc(x.lvumg || ''), fmtN(x.sum) + (x.cat === 'Перехід' ? ' об.' : ' м'), x.joints === '' ? '—' : fmtN(x.joints), x.match ? esc(x.match.short || '') + (x.how ? ` <span class="small mute">(${x.how})</span>` : '') : '—'])) +
      (P.orphans && P.orphans.length ? `<p class="small">На порталі є обʼєкти плану ${P.year}, яких немає у файлі: <b>${P.orphans.length}</b> (${P.orphans.slice(0, 8).map(o => esc(o.short)).join(', ')}${P.orphans.length > 8 ? '…' : ''}) — їхній план на ${P.year} буде очищено.</p>` : '') +
      (P.warn.length ? `<div class="note warn small">${P.warn.slice(0, 20).map(esc).join('<br>')}</div>` : '') +
      `<div class="row gap"><button type="button" class="btn primary" data-act="ypapply"${n + u + (P.orphans || []).length ? '' : ' disabled'}>Перенести на портал</button><button type="button" class="btn ghost" data-act="ypcancel">Скасувати</button></div>`);
  }
  const J = all('ІмпортиПлану').filter(x => !truthy(x.deleted)).sort((a, b) => num(b.at) - num(a.at));
  h += card('Попередні імпорти', (J.length ? J.slice(0, 10).map(x => `<div class="item"><div class="row between"><b>${esc(x.file)}</b>${truthy(x.undone) ? badge('скасовано', 'mute') : `<button type="button" class="btn small ghost" data-act="ypundo" data-id="${esc(x.id)}">↶ Скасувати імпорт</button>`}</div><span class="small mute">${esc(fmtDT(x.at))} · ${esc(x.by || '')} · обʼєктів: ${esc(String(x.count || ''))} · план ${esc(x.year || '')}</span></div>`).join('') : empty('Імпортів ще не було')) +
    (ypObjects(ypYear()).some(o => o.planCat) ? `<p class="small mute">Якщо план вносили імпортом до появи журналу (версії до 1.9.42), його можна прибрати повністю:</p><button type="button" class="btn small ghost" data-act="ypclear" data-y="${esc(ypYear())}">Очистити план ${esc(ypYear())} з графіка ОРУ</button>` : ''));
  return page('Імпорт плану ОРУ', h, '#/yearplan');
};
document.addEventListener('change', async e => {
  const inp = e.target.closest && e.target.closest('input[data-ypfile]'); if (!inp || !inp.files[0]) return;
  try { toast('Читаю файл…'); UI.ypPreview = await ypParse(inp.files[0]); render(); }
  catch (err) { toast('Не вдалося прочитати: ' + (err.message || err)); }
});
async function ypParse(file) {
  await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets.find(w => /План/i.test(w.name)) || wb.worksheets[0];
  // заголовки — у рядку, де є «Назва обєкту»
  let hr = 0; const H = {};
  for (let r = 1; r <= 10 && !hr; r++) ws.getRow(r).eachCell((c, i) => { const t = String(ypCell(c.value) || '').replace(/\s+/g, ' ').trim(); if (/^Назва об/.test(t)) hr = r; });
  if (!hr) throw new Error('не знайдено рядок заголовків («Назва обєкту»)');
  ws.getRow(hr).eachCell((c, i) => { H[String(ypCell(c.value) || '').replace(/\s+/g, ' ').trim().toLowerCase()] = i; });
  const col = re => { const k = Object.keys(H).find(x => re.test(x)); return k ? H[k] : 0; };
  const C = { cat: col(/^об'?ʼ?єкт$/), short: col(/коротка/), name: col(/^назва об/), d: col(/діаметр/), lv: col(/лвумг/), toro: col(/^торо/), sub: col(/підзамовлення/), icp: col(/^icp/), br: col(/бригада/), unit: col(/одиниці/), len: col(/довжина/), fact: col(/факт попередніх/), note: col(/коментар/), joints: col(/кількість стиків/) };
  const mi = MONTHS.map(mn => col(new RegExp('^' + mn + '$', 'i')));
  if (!C.name || mi.some(x => !x)) throw new Error('не знайдено колонки назви або місяців');
  const yv = Object.values(ws.getRow(hr - 1).values || []).map(ypCell).find(v => /^20\d\d$/.test(String(v))) || '2027';
  const Y = String(yv);
  const objs = all('Обʼєкти').filter(o => !truthy(o.deleted));
  const byIcp = {}, bySub = {}, byShort = {}, byName = {};
  objs.forEach(o => { if (o.icp) byIcp[String(o.icp).trim().toUpperCase()] = o; if (o.soSubOrder) bySub[String(o.soSubOrder).trim()] = o; if (o.short) byShort[ypNorm(o.short)] = o; if (o.name) byName[ypNorm(o.name)] = o; });
  const rows = [], warn = [];
  ws.eachRow((row, r) => {
    if (r <= hr) return;
    const v = i => i ? ypCell(row.getCell(i).value) : '';
    const catRaw = String(v(C.cat) || '').trim();
    const cat = catRaw === 'ЛЧ' ? 'ЛЧ' : /переход/i.test(catRaw) ? 'Перехід' : '';
    if (!cat) return;
    const name = String(v(C.name) || '').replace(/\s+/g, ' ').trim(); if (!name) return;
    const short = String(v(C.short) || '').trim() || name.slice(0, 40);
    const monthly = {}; let sum = 0;
    mi.forEach((ci, i) => { const x = num(v(ci)); if (x) { monthly[Y + '-' + z2(i + 1)] = x; sum += x; } });
    // кількість стиків RT: значення формули з файлу (або перерахунок за формулою, якщо Excel не зберіг результат)
    let joints = '';
    if (C.joints) {
      const raw = row.getCell(C.joints).value;
      const res = ypCell(raw);
      if (res !== '' && res !== null && res !== undefined && !isNaN(num(res))) joints = num(res);
      else if (raw && raw.formula) joints = Math.ceil(sum / (/\*\s*0[.,]1/.test(raw.formula) ? 100 : 10));
    }
    const kind = C.joints ? String(ypCell(row.getCell(C.joints + 1).value) || '').trim() : '';
    const icp = String(v(C.icp) || '').trim(), sub = String(v(C.sub) || '').trim().replace(/\.0$/, ''), toro = String(v(C.toro) || '').trim().replace(/\.0$/, '');
    let match = null, how = '';
    if (icp) { const k = icp.toUpperCase(); match = byIcp[k] || objs.find(o => o.icp && String(o.icp).toUpperCase().startsWith(k)); if (match) how = 'ICP'; }
    if (!match && sub && bySub[sub]) { match = bySub[sub]; how = 'підзамовлення'; }
    if (!match && byShort[ypNorm(short)]) { match = byShort[ypNorm(short)]; how = 'коротка назва'; }
    if (!match && byName[ypNorm(name)]) { match = byName[ypNorm(name)]; how = 'повна назва'; }
    const rec = { cat, short, name, diameter: num(v(C.d)) || v(C.d) || '', lvumg: String(v(C.lv) || '').trim(), soOrder: toro, soSubOrder: sub, icp, oruBrigade: String(v(C.br) || '').split('\n')[0].trim(), length: num(v(C.len)) || '', factBefore: num(v(C.fact)) || '', monthly, sum, row: r, match, how, joints, kind: /^(ІК|МК)$/.test(kind) ? kind : '' };
    if (!sum) warn.push(`Рядок ${r} (${short}): план на ${Y} порожній`);
    if (match) {
      const m = obj(match.monthly);
      rec.changed = ['short', 'name', 'lvumg', 'soOrder', 'soSubOrder', 'icp', 'length'].some(k => rec[k] !== '' && String(rec[k]) !== String(match[k] ?? '')) || String(rec.diameter) !== String(match.diameter ?? '') ||
        String(joints) !== String(match.rtJointsPlan ?? '') || Object.keys({ ...monthly, ...Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith(Y))) }).some(k => num(monthly[k]) !== num(m[k])) || match.planCat !== cat;
    }
    rows.push(rec);
  });
  if (!rows.length) throw new Error('у файлі немає рядків ЛЧ або «Диагност переходів»');
  // один обʼєкт порталу — один рядок файлу
  const used = new Map();
  rows.forEach(x => { if (!x.match) return; if (used.has(x.match.id)) { warn.push(`Рядки ${used.get(x.match.id)} і ${x.row}: обидва знайдено як «${x.match.short}» — другий буде створено окремим обʼєктом`); x.match = null; x.how = ''; } else used.set(x.match.id, x.row); });
  // обʼєкти плану цього року на порталі, яких немає у файлі — план на рік буде очищено
  const hit = new Set(rows.filter(x => x.match).map(x => x.match.id));
  const orphans = ypObjects(Y).filter(o => o.planCat && !hit.has(o.id)).map(o => ({ id: o.id, short: o.short }));
  return { file: file.name, year: Y, rows, warn, orphans };
}
ACTS.ypcancel = () => { UI.ypPreview = null; render(); };
ACTS.ypapply = async () => {
  const P = UI.ypPreview; if (!P) return;
  const todo = P.rows.filter(x => !x.match || x.changed), orph = P.orphans || [];
  if (!await ask(`Перенести на портал ${todo.length} обʼєктів плану ${P.year}?${orph.length ? ` План ${P.year} буде очищено в ${orph.length} обʼєктах, яких немає у файлі.` : ''} Імпорт можна буде скасувати.`, 'Перенести')) return;
  const before = {}, created = [];
  let n = 0;
  for (const x of todo) {
    const cur = x.match ? get('Обʼєкти', x.match.id) || x.match : null;
    if (cur) before[cur.id] = cur;
    const src = cur || { status: 'запланований', methods: x.cat === 'ЛЧ' ? ['RT', 'VT-W'] : [] };
    const mon = { ...obj(src.monthly) };
    Object.keys(mon).filter(k => k.startsWith(P.year + '-')).forEach(k => delete mon[k]);
    Object.assign(mon, x.monthly);
    const first = Object.keys(x.monthly).sort()[0];
    const row = { ...src, short: x.short, name: x.name, lvumg: x.lvumg || src.lvumg || '', planCat: x.cat, planYear: P.year, monthly: JSON.stringify(mon), ['plan' + P.year]: x.sum || '',
      rtJointsPlan: x.joints, rtStep: '', ...(x.kind ? { oruKind: x.kind } : {}),
      ...(x.diameter !== '' ? { diameter: x.diameter } : {}), ...(x.soOrder ? { soOrder: x.soOrder } : {}), ...(x.soSubOrder ? { soSubOrder: x.soSubOrder } : {}), ...(x.icp && !String(src.icp || '').toUpperCase().startsWith(x.icp.toUpperCase()) ? { icp: x.icp } : {}),
      ...(x.length !== '' ? { length: x.length } : {}), ...(x.factBefore !== '' ? { factBefore: x.factBefore } : {}), ...(x.oruBrigade ? { oruBrigade: x.oruBrigade } : {}) };
    if (first && !src['start' + P.year]) row['start' + P.year] = first + '-01';
    Object.assign(row, ypMatPlan(row, P.year));
    const saved = await save('Обʼєкти', row); n++;
    if (!cur) created.push(saved.id);
  }
  for (const o of orph) {
    const cur = get('Обʼєкти', o.id); if (!cur) continue;
    before[cur.id] = cur;
    const mon = { ...obj(cur.monthly) }; Object.keys(mon).filter(k => k.startsWith(P.year + '-')).forEach(k => delete mon[k]);
    await save('Обʼєкти', { ...cur, monthly: JSON.stringify(mon), ['plan' + P.year]: '', rtJointsPlan: '', rtJointsYear: '' });
  }
  // журнал імпорту — для скасування
  await save('ІмпортиПлану', { file: P.file, year: P.year, at: Date.now(), by: ME.name, created: JSON.stringify(created), before: JSON.stringify(before), count: n });
  UI.ypPreview = null; UI.ypy = P.year;
  savedMsg(`Перенесено обʼєктів: ${n}`); go('#/yearplan');
};
/** Скасування імпорту: створені обʼєкти видаляються, змінені — повертаються до стану перед імпортом. */
ACTS.ypundo = async d => {
  const J = get('ІмпортиПлану', d.id); if (!J || truthy(J.undone)) return;
  const created = arr(J.created), before = obj(J.before);
  const later = all('ІмпортиПлану').filter(x => !truthy(x.undone) && num(x.at) > num(J.at));
  if (later.length) return toast('Спершу скасуйте пізніші імпорти (' + later.map(x => x.file).join(', ') + ')');
  if (!await ask(`Скасувати імпорт «${J.file}»? ${created.length} створених обʼєктів буде видалено, ${Object.keys(before).length} змінених — повернуто до стану перед імпортом.`, 'Скасувати імпорт')) return;
  for (const id of created) { const o = get('Обʼєкти', id); if (o) await save('Обʼєкти', { ...o, deleted: true }); }
  for (const [id, row] of Object.entries(before)) await save('Обʼєкти', { ...row, id });
  await save('ІмпортиПлану', { ...J, undone: true, undoneAt: Date.now(), undoneBy: ME.name });
  savedMsg('Імпорт скасовано'); render();
};
/** Обʼєкти, внесені імпортом без журналу (до версії 1.9.42): створені під час імпорту можна прибрати, план року — очистити. */
ACTS.ypclear = async d => {
  const Y = d.y, list = ypObjects(Y).filter(o => o.planCat);
  if (!await ask(`Очистити план ${Y} з графіка ОРУ в ${list.length} обʼєктах? Обʼєкти без звітів, завдань і протоколів, створені імпортом, буде видалено; в інших — очищено лише план ${Y}.`, 'Очистити')) return;
  let del = 0, clr = 0;
  for (const o of list) {
    const used = all('Звіти').some(r => r.objectId === o.id) || all('Завдання').some(t => t.objectId === o.id) || all('Протоколи').some(p => p.objectId === o.id);
    const fromImport = o.status === 'запланований' && !o.contact && !o.lat && !o.site && !o.settlement;
    if (!used && fromImport) { await save('Обʼєкти', { ...o, deleted: true }); del++; continue; }
    const mon = { ...obj(o.monthly) }; Object.keys(mon).filter(k => k.startsWith(Y + '-')).forEach(k => delete mon[k]);
    await save('Обʼєкти', { ...o, monthly: JSON.stringify(mon), ['plan' + Y]: '', planCat: '', planYear: '', rtJointsPlan: '', rtJointsYear: '', rtStep: '' }); clr++;
  }
  savedMsg(`Видалено: ${del}, очищено план: ${clr}`); render();
};

// ───────── Excel: план і матеріали ─────────
ACTS.ypxlsx = async () => {
  const Y = ypYear();
  try {
    await loadExcel();
    const wb = wbNew(), ws = wb.addWorksheet('План ' + Y, { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const M = ypMonths(Y), list = ypObjects(Y).sort((a, b) => ypCat(a).localeCompare(ypCat(b), 'uk') || String(a.lvumg || '').localeCompare(String(b.lvumg || ''), 'uk') || String(a.short).localeCompare(String(b.short), 'uk'));
    const thin = { style: 'thin' }, box = { top: thin, left: thin, bottom: thin, right: thin };
    const hdr = ['Категорія', 'Коротка назва', 'Назва обʼєкта', 'Ø, мм', 'ЛВУМГ', 'ICP', 'Од.', ...M.map(([, mn]) => mn), 'Разом', 'Стиків RT', 'Плівка, дм²', 'Проявник, л', 'Фіксаж, л'];
    ws.addRow(['План робіт ВЛНК на ' + Y + ' рік і потреба в матеріалах RT']).font = { name: FONT, size: 13, bold: true };
    ws.addRow([]);
    const hrw = ws.addRow(hdr);
    hrw.eachCell(c => { c.font = { name: FONT, size: 10, bold: true }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = box; });
    const first = 4;
    list.forEach(o => {
      const mon = ypMon(o, Y), J = ypJoints(o, Y), js = Object.values(J).reduce((a, b) => a + b, 0), m = ypMat(ypDiam(o), js), c = ypCat(o);
      const r = ws.addRow([c === 'ЛЧ' ? 'ЛЧ' : 'Перехід', o.short || '', o.name || '', ypDiam(o) || '', o.lvumg || '', o.icp || '', c === 'ЛЧ' ? 'м' : 'об.', ...M.map(([k]) => num(mon[k]) || null), null, js || null, m.ok ? +m.film.toFixed(3) : null, m.ok ? +m.dev.toFixed(3) : null, m.ok ? +m.fix.toFixed(3) : null]);
      const rn = r.number;
      r.getCell(8 + 12).value = { formula: `SUM(H${rn}:S${rn})` };
      r.eachCell({ includeEmpty: true }, (cl, i) => { if (i <= hdr.length) { cl.font = { name: FONT, size: 10 }; cl.border = box; cl.alignment = { vertical: 'middle', wrapText: i === 3, horizontal: i >= 4 && i !== 5 && i !== 6 ? 'center' : 'left' }; } });
    });
    const last = ws.rowCount;
    const addTot = (label, f) => { const r = ws.addRow([label]); ws.mergeCells(r.number, 1, r.number, 7); f(r); r.eachCell({ includeEmpty: true }, (c, i) => { if (i <= hdr.length) { c.font = { name: FONT, size: 10, bold: true }; c.border = box; c.alignment = { horizontal: i === 1 ? 'right' : 'center' }; } }); };
    const L = i => ws.getColumn(i).letter;
    addTot('ЛЧ, м', r => { for (let i = 8; i <= 20; i++) r.getCell(i).value = { formula: `SUMIF($A$${first}:$A$${last},"ЛЧ",${L(i)}${first}:${L(i)}${last})` }; });
    addTot('Переходи, обʼєктів', r => { for (let i = 8; i <= 20; i++) r.getCell(i).value = { formula: `SUMIF($A$${first}:$A$${last},"Перехід",${L(i)}${first}:${L(i)}${last})` }; });
    addTot('Разом матеріали', r => { for (let i = 21; i <= 25; i++) r.getCell(i).value = { formula: `SUM(${L(i)}${first}:${L(i)}${last})` }; });
    // потреба, виконання і залишок по місяцях
    ws.addRow([]);
    const t2 = ws.addRow(['Потреба в матеріалах і людино-годинах, виконання та залишок по місяцях']); t2.font = { name: FONT, size: 12, bold: true };
    const h2 = ws.addRow(['Показник', '', '', '', '', '', 'Од.', ...M.map(([, mn]) => mn), 'Рік']);
    h2.eachCell(c => { c.font = { name: FONT, size: 10, bold: true }; c.border = box; c.alignment = { horizontal: 'center', wrapText: true }; });
    ws.mergeCells(h2.number, 1, h2.number, 6);
    const { res: need } = ypNeed(list, Y), fact = ypFact(list, Y, ypRepFilter('all', ''));
    [['Стики RT', 'шт', 'j'], ['Плівка рентгенівська', 'дм²', 'film'], ['Проявник', 'л', 'dev'], ['Фіксаж', 'л', 'fix'], ['Людино-години', 'люд-год', 'mh']].forEach(([nm, u, k]) => {
      const rows3 = [];
      [['потреба', need], ['виконано', fact]].forEach(([lab, src]) => {
        const r = ws.addRow([nm + ' — ' + lab, '', '', '', '', '', u, ...M.map(([m]) => +src[m][k].toFixed(3) || 0)]);
        ws.mergeCells(r.number, 1, r.number, 6); r.getCell(20).value = { formula: `SUM(H${r.number}:S${r.number})` }; rows3.push(r.number);
      });
      const r = ws.addRow([nm + ' — залишок', '', '', '', '', '', u]);
      ws.mergeCells(r.number, 1, r.number, 6);
      for (let i = 8; i <= 20; i++) { const L2 = ws.getColumn(i).letter; r.getCell(i).value = { formula: `MAX(0,${L2}${rows3[0]}-${L2}${rows3[1]})` }; }
      [...rows3, r.number].forEach(n => ws.getRow(n).eachCell({ includeEmpty: true }, (c, i) => { if (i <= 20) { c.font = { name: FONT, size: 10, bold: n === r.number }; c.border = box; c.alignment = { horizontal: i === 1 ? 'left' : 'center' }; } }));
    });
    [12, 26, 60, 7, 14, 16, 5].forEach((w, i) => ws.getColumn(i + 1).width = w);
    for (let i = 8; i <= 19; i++) ws.getColumn(i).width = 9;
    [9, 9, 11, 10, 10].forEach((w, i) => ws.getColumn(20 + i).width = w);
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 3 }];
    if (ws.properties) delete ws.properties.outlineProperties;
    wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
    const buf = await wb.xlsx.writeBuffer();
    const res = await saveFile(`План_ВЛНК_${Y}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    if (res !== 'declined') toast('План збережено');
  } catch (e) { toast('Не вдалося: ' + (e.message || e)); }
};

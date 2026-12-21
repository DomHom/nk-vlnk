/* Портал ВЛНК — склад витратних матеріалів: рентгенплівка, реактиви RT (проявник, фіксаж), матеріали для капілярного контролю PT.
   Рух: надходження, списання, інвентаризація (фактичний залишок на дату). Витрата — автоматично зі щоденних звітів (як у звітах: за нормами або фактична).
   Залишок = остання інвентаризація + надходження − списання − витрата за звітами після дати інвентаризації. */
'use strict';

const STK = 'СкладМатеріалів';
const STK_KINDS = [['надходження', 'Надходження'], ['списання', 'Списання / видача'], ['інвентаризація', 'Інвентаризація (фактичний залишок)']];
const stkMat = k => MAT.find(m => m[0] === k);
const stkEvents = k => all(STK).filter(e => !truthy(e.deleted) && (!k || e.mat === k)).sort((a, b) => String(a.date).localeCompare(String(b.date)) || num(a.createdAt) - num(b.createdAt));
const stkMin = k => num(setting('stockMin_' + k, ''));

/** Стан матеріалу на дату: {bal, inv, invDate, inc, out, used, known}. */
function stkState(k, at = today()) {
  const ev = stkEvents(k).filter(e => String(e.date) <= at);
  let inv = null;
  ev.forEach(e => { if (e.kind === 'інвентаризація') inv = e; });
  const from = inv ? inv.date : (ev[0] ? ev[0].date : null);
  const after = ev.filter(e => !inv || String(e.date) > String(inv.date) || (e.date === inv.date && num(e.createdAt) > num(inv.createdAt) && e.kind !== 'інвентаризація'));
  const inc = after.filter(e => e.kind === 'надходження').reduce((s, e) => s + num(e.qty), 0);
  const out = after.filter(e => e.kind === 'списання').reduce((s, e) => s + num(e.qty), 0);
  // витрата за звітами: після дати інвентаризації (у день інвентаризації — уже врахована в залишку), без інвентаризації — від першого надходження включно
  const used = from ? agg(reportsIn(inv ? addDays(from, 1) : from, at))[k] || 0 : 0;
  const bal = (inv ? num(inv.qty) : 0) + inc - out - used;
  return { bal, inv, invDate: inv ? inv.date : '', inc, out, used, from, known: !!ev.length };
}
/** Середня витрата за добу за останні 90 днів (за звітами). */
function stkRate(k) {
  const a = addDays(today(), -89);
  return (agg(reportsIn(a, today()))[k] || 0) / 90;
}
/** Потреба за річним планом (лише RT): до кінця поточного року (залишок по місяцях) і на наступний рік. */
function stkPlanNeed() {
  const res = { cur: {}, next: {} };
  if (typeof ypNeed !== 'function') return res;
  const Y = today().slice(0, 4), NY = String(+Y + 1), cm = ym(today());
  const lc = ypObjects(Y), ln = ypObjects(NY);
  const nc = ypNeed(lc, Y).res, fc = ypFact(lc, Y, () => true), nn = ypNeed(ln, NY).res;
  ['film', 'dev', 'fix'].forEach(k => {
    res.cur[k] = ypMonths(Y).filter(([m]) => m >= cm).reduce((s, [m]) => s + Math.max(0, nc[m][k] - (m === cm ? fc[m][k] : 0)), 0);
    res.next[k] = ypMonths(NY).reduce((s, [m]) => s + nn[m][k], 0);
  });
  return res;
}
/** Попередження для головної: залишок нижче мінімуму або закінчиться менш ніж за 30 днів. */
function stockAlerts() {
  const out = [];
  MAT.forEach(([k, , nm, u]) => {
    const s = stkState(k); if (!s.known) return;
    const mn = stkMin(k), r = stkRate(k), days = r > 0 ? s.bal / r : Infinity;
    if (s.bal <= 0) out.push({ cls: 'bad', href: '#/stock', text: `Склад: ${nm} — закінчився (${fmtN3(s.bal)} ${u})` });
    else if (mn && s.bal < mn) out.push({ cls: 'warn', href: '#/stock', text: `Склад: ${nm} — ${fmtN3(s.bal)} ${u}, нижче мінімуму ${fmtN3(mn)} ${u}` });
    else if (days < 30) out.push({ cls: 'warn', href: '#/stock', text: `Склад: ${nm} — ${fmtN3(s.bal)} ${u}, вистачить ~${Math.floor(days)} дн.` });
  });
  return out;
}

// ───────── екран «Склад матеріалів» ─────────
ROUTES.stock = () => {
  if (isVisitor()) return denied();
  const lead = isLead(), P = stkPlanNeed(), Y = today().slice(0, 4);
  const rows = MAT.map(([k, , nm, u, meth]) => {
    const s = stkState(k), r = stkRate(k), mn = stkMin(k), days = s.known && r > 0 ? Math.max(0, s.bal / r) : null;
    const pc = P.cur[k], pn = P.next[k];
    const cls = !s.known ? 'mute' : s.bal <= 0 ? 'bad' : (mn && s.bal < mn) || (days != null && days < 30) ? 'warn' : 'ok';
    const def = v => v == null ? '—' : s.known && v > s.bal ? `<span class="bad">${fmtN3(v)} <small>(не вистачає ${fmtN3(v - s.bal)})</small></span>` : fmtN3(v);
    return [`<a href="#/stockmat/${k}"><b>${esc(nm)}</b></a>`, esc(u),
      s.known ? `<b class="${cls}">${fmtN3(s.bal)}</b>` : '<span class="mute">не внесено</span>',
      mn ? fmtN3(mn) : '—', r ? fmtN3(r * 30) : '—', days == null ? '—' : days > 999 ? '>999' : Math.floor(days),
      meth === 'rt' ? def(pc) : '—', meth === 'rt' ? def(pn != null ? pn + (pc || 0) : null) : '—'];
  });
  let h = card('Залишки на ' + uaDate(today()), table(['Матеріал', 'Од.', 'Залишок', 'Мінімум', 'Витрата за 30 дн.', 'Вистачить, дн.', 'Потреба до кінця ' + Y, 'Потреба до кінця ' + (+Y + 1)], rows, 'num first') +
    `<p class="small mute">Залишок = остання інвентаризація + надходження − списання − витрата за щоденними звітами після дати інвентаризації (за нормами для діаметра або фактична, якщо її вписали у звіті). Вистачить — за середньою витратою останніх 90 днів. Потреба — з «Плану року» (лише RT: стики × норми), до кінця ${Y} — з урахуванням виконаного в поточному місяці; до кінця ${+Y + 1} — разом із потребою наступного року.</p>`,
    lead ? `<a class="small" href="#/stockmin">мінімуми</a>` : '');
  if (lead) h += `<div class="row gap wrap"><a class="btn primary" href="#/stockev/new/in">+ Надходження</a><a class="btn ghost" href="#/stockev/new/out">− Списання</a><a class="btn ghost" href="#/stockev/new/inv">📋 Інвентаризація</a></div>`;
  const ev = stkEvents().reverse().slice(0, 60);
  h += card('Рух матеріалів', ev.length ? table(['Дата', 'Операція', 'Матеріал', 'Кількість', 'Документ / примітка'], ev.map(e => {
    const m = stkMat(e.mat) || [e.mat, '', e.mat, ''];
    const sign = e.kind === 'надходження' ? '+' : e.kind === 'списання' ? '−' : '=';
    return [lead ? `<a href="#/stockev/${esc(e.id)}">${uaDate(e.date)}</a>` : uaDate(e.date), esc(e.kind), esc(m[2]), `${sign} ${fmtN3(num(e.qty))} ${esc(m[3])}`, esc([e.doc, e.supplier, e.note].filter(Boolean).join(' · '))];
  }), 'first') : empty(lead ? 'Руху ще немає. Почніть з інвентаризації — внесіть фактичні залишки на складі.' : 'Руху ще немає'));
  return page('Склад матеріалів', h, '#/menu');
};

// ───────── картка матеріалу: рух і витрата по місяцях ─────────
ROUTES.stockmat = k => {
  if (isVisitor()) return denied();
  const m = stkMat(k); if (!m) return notFound();
  const [, , nm, u] = m, s = stkState(k);
  let h = card(nm, kv([['Залишок', s.known ? `<b>${fmtN3(s.bal)} ${esc(u)}</b>` : 'не внесено'], ['Остання інвентаризація', s.inv ? uaDate(s.invDate) + ' · ' + fmtN3(num(s.inv.qty)) + ' ' + esc(u) : '—'],
    ['Надійшло після неї', fmtN3(s.inc) + ' ' + esc(u)], ['Списано після неї', fmtN3(s.out) + ' ' + esc(u)], ['Витрачено за звітами', fmtN3(s.used) + ' ' + esc(u) + (s.from ? ' (з ' + uaDate(s.inv ? addDays(s.from, 1) : s.from) + ')' : '')]]));
  const Y = today().slice(0, 4);
  const mr = MONTHS.map((mn, i) => {
    const mk = Y + '-' + z2(i + 1), ev = stkEvents(k).filter(e => ym(e.date) === mk);
    const inc = ev.filter(e => e.kind === 'надходження').reduce((a, e) => a + num(e.qty), 0), out = ev.filter(e => e.kind === 'списання').reduce((a, e) => a + num(e.qty), 0);
    const used = mk <= ym(today()) ? agg(reportsIn(mk + '-01', monthEnd(mk)))[k] || 0 : 0;
    const end = mk <= ym(today()) ? stkState(k, mk === ym(today()) ? today() : monthEnd(mk)) : null;
    return [mn, inc ? fmtN3(inc) : '', out ? fmtN3(out) : '', used ? fmtN3(used) : '', end && end.known ? fmtN3(end.bal) : ''];
  });
  h += card(Y + ' по місяцях, ' + u, table(['Місяць', 'Надійшло', 'Списано', 'Витрата за звітами', 'Залишок на кінець'], mr, 'num first'));
  const ev = stkEvents(k).reverse();
  h += card('Рух', ev.length ? table(['Дата', 'Операція', 'Кількість', 'Документ / примітка'], ev.map(e => [isLead() ? `<a href="#/stockev/${esc(e.id)}">${uaDate(e.date)}</a>` : uaDate(e.date), esc(e.kind), fmtN3(num(e.qty)) + ' ' + esc(u), esc([e.doc, e.supplier, e.note].filter(Boolean).join(' · '))]), 'first') : empty('Руху немає'));
  return page(nm, h, '#/stock');
};

// ───────── запис руху ─────────
ROUTES.stockev = (eid = 'new', kk = 'in') => {
  if (!isLead()) return denied();
  const kind0 = { in: 'надходження', out: 'списання', inv: 'інвентаризація' }[kk] || 'надходження';
  const src = eid !== 'new' ? get(STK, eid) : null;
  if (eid !== 'new' && !src) return notFound();
  const d = src || { date: today(), kind: kind0 || 'надходження', mat: 'film' };
  const body = `<div class="grid2">${fSel('Операція', 'kind', STK_KINDS, d.kind)}${fInp('Дата', 'date', d.date, { type: 'date', req: true })}</div>` +
    `<div class="grid2">${fSel('Матеріал', 'mat', MAT.map(([k, , nm, u]) => [k, nm + ', ' + u]), d.mat)}${fNum('Кількість (плівка — дм², рідини — л)', 'qty', d.qty, { req: true })}</div>` +
    `<fieldset class="f"><legend>Або порахувати з упаковок</legend><div class="grid2">${fNum('Упаковок / аркушів / балонів, шт', 'packs', d.packs)}${fNum('В одній: дм² (плівка) або л', 'per', d.per, { hint: 'напр. аркуш 10×48 см = 4,8 дм²; балон 400 мл = 0,4 л' })}</div><small class="mute">Якщо кількість не вказано — буде шт × вміст.</small></fieldset>` +
    `<div class="grid2">${fInp('Документ (накладна, акт)', 'doc', d.doc)}${fInp('Постачальник / кому видано', 'supplier', d.supplier)}</div>` + fArea('Примітка', 'note', d.note, { rows: 2 }) +
    '<p class="small mute">Інвентаризація — фактичний залишок на кінець дня: попередній рух і витрата за звітами до цієї дати далі не враховуються.</p>';
  return page(src ? 'Запис складу' : 'Новий запис складу', form('stockev', eid, body, src ? { del: { t: STK, id: eid, back: '#/stock' } } : {}), '#/stock');
};
FORMS.stockev = async (d, id) => {
  if (!num(d.qty) && num(d.packs) && num(d.per)) d.qty = String(Math.round(num(d.packs) * num(d.per) * 1000) / 1000);
  if (!need(d, [['date', 'дата']])) return;
  if (d.qty === '' || d.qty == null || (d.kind !== 'інвентаризація' && !num(d.qty))) return toast('Вкажіть кількість');
  const src = id !== 'new' ? get(STK, id) : {};
  await save(STK, { ...src, ...d, by: src.by || ME.name, createdAt: src.createdAt || Date.now(), id: id !== 'new' ? id : undefined });
  UI.dirty = false; savedMsg('Збережено'); go('#/stock');
};

// ───────── мінімальні залишки ─────────
ROUTES.stockmin = () => {
  if (!isLead()) return denied();
  const body = `<div class="grid2">${MAT.map(([k, , nm, u]) => fNum(nm + ', ' + u, 'm_' + k, setting('stockMin_' + k, ''))).join('')}</div><p class="small mute">Коли залишок стане меншим — попередження на головній. Порожньо — без мінімуму (попередження лише якщо вистачить менш ніж на 30 днів).</p>`;
  return page('Мінімальні залишки', form('stockmin', 'x', body, { submit: 'Зберегти' }), '#/stock');
};
FORMS.stockmin = async d => {
  for (const [k] of MAT) if (String(setting('stockMin_' + k, '')) !== String(d['m_' + k] || '')) await saveSetting('stockMin_' + k, d['m_' + k] || '');
  UI.dirty = false; savedMsg('Збережено'); go('#/stock');
};

/* НК ВЛНК — Налаштування → «Імпорт зі старого порталу»: дані й файли зі старого Google-порталу ВЛНК
   (winfirstwin8-beep.github.io/vlnk-portal) переносяться сюди. Лише керівник.
   Переноситься лише те, чого тут немає, або те, що в старому порталі змінено пізніше (за updatedAt),
   тож свіжі дані нового порталу не перезаписуються. Поля, яких старий портал не знає, зберігаються.
   Повторний запуск безпечний: уже перенесені файли пропускаються (сервер пам'ятає їх у filemap). */
'use strict';

const OLDI = { log: [], plan: null, src: null, run: false };
const OLDI_SLOTS = { file: ['file', 'fileName', 'fileId'], pass: ['passFile', 'passFileName', 'passFileId'], order: ['orderFile', 'orderFileName', 'orderFileId'], act: ['actFile', 'actFileName', 'actFileId'] };

function oldiLog(s) { OLDI.log.push(new Date().toLocaleTimeString('uk') + '  ' + s); const el = $('#oldilog'); if (el) { el.textContent = OLDI.log.join('\n'); el.scrollTop = el.scrollHeight; } }

ROUTES.oldimport = () => {
  if (!isLead()) return denied();
  if (MODE !== 'live') return page('Імпорт зі старого порталу', card('Імпорт', '<p class="small mute">Імпорт працює лише в робочому режимі (не в демо).</p>'), '#/settings');
  const gasOk = !!LS.get('gasToken');
  let h = card('Імпорт зі старого порталу ВЛНК', `
    <p class="small">Переносить сюди дані й файли зі старого порталу <b>winfirstwin8-beep.github.io/vlnk-portal</b>: лише записи, яких тут немає, і ті, що в старому порталі змінено пізніше. Свіжіші дані цього порталу не перезаписуються.</p>
    <p class="small mute">Старий портал при цьому не змінюється. Спершу натисніть «Перевірити» — портал покаже, що саме буде перенесено.</p>
    ${gasOk ? '<p class="small"><span class="ok">Вхід у старий портал виконано.</span> <button type="button" class="btn ghost small" data-act="oldiout">Вийти</button></p>' : `
      <p class="small">Увійдіть у старий портал: код прийде на пошту від старого порталу.</p>
      <div class="row gap wrap"><input id="gasemail" type="email" placeholder="ваша адреса в старому порталі" value="${esc(LS.get('gasEmail') || ME.email || '')}">
        <button type="button" class="btn small" data-act="cfgascode">Отримати код</button></div>
      <div class="row gap wrap"><input id="gascode" inputmode="numeric" maxlength="6" placeholder="код з листа"><button type="button" class="btn small primary" data-act="cfgaslogin">Увійти</button></div>`}
    <div class="row gap wrap">
      <button type="button" class="btn small" data-act="oldicheck"${gasOk && !OLDI.run ? '' : ' disabled'}>Перевірити</button>
      <button type="button" class="btn small primary" data-act="oldirun"${gasOk && OLDI.plan && !OLDI.run ? '' : ' disabled'}>Імпортувати</button>
    </div>`);
  if (OLDI.plan) {
    const p = OLDI.plan, tbls = Object.keys(p.byT).sort();
    h += card('Що буде перенесено', tbls.length ? `<table class="tbl"><thead><tr><th>Розділ</th><th>нових</th><th>оновлених</th><th>файлів</th></tr></thead><tbody>${tbls.map(t => `<tr><td>${esc(t)}</td><td>${p.byT[t].add}</td><td>${p.byT[t].upd}</td><td>${p.byT[t].files}</td></tr>`).join('')}</tbody></table>
      <p class="small mute">Без змін (тут те саме або новіше): ${p.same} записів зі старого порталу.</p>` : `<p class="small">Нічого переносити: усе зі старого порталу вже є тут у тому самому або новішому стані (${p.same} записів).</p>`);
  }
  h += card('Журнал', `<pre class="small" id="oldilog" style="white-space:pre-wrap;max-height:320px;overflow:auto">${esc(OLDI.log.join('\n'))}</pre>`);
  return page('Імпорт зі старого порталу', h, '#/settings');
};

ACTS.oldiout = () => { LS.set('gasToken', null); OLDI.plan = null; OLDI.src = null; render(); };

async function oldiFetchAll() {
  const out = {}; let since = 0;
  for (let i = 0; i < 300; i++) {
    const res = await cfGas({ action: 'sync', since, changes: [] }, 300000);
    if (!res.ok) {
      if (res.error === 'AUTH') { LS.set('gasToken', null); throw new Error('Сесія старого порталу завершилась — увійдіть знову'); }
      throw new Error(res.error || 'Старий портал не відповів');
    }
    Object.entries(res.data || {}).forEach(([t, rows]) => { out[t] = (out[t] || []).concat(rows); });
    since = res.serverTime;
    if (!res.more) break;
  }
  return out;
}

const oldiTs = r => Number(r && r.updatedAt) || 0;

/** Рядок для імпорту: поля нового порталу + змінене в старому; файли, що вже є тут, лишаються на місці. */
function oldiMerge(t, o, n) {
  const r = Object.assign({}, n || {}, o, { id: String(o.id) });
  const jobs = [];
  Object.entries(OLDI_SLOTS).forEach(([slot, [fUrl, fName, fId]]) => {
    if (!o[fId]) { if (n && n[fId]) { r[fId] = n[fId]; r[fUrl] = n[fUrl] || ''; r[fName] = n[fName] || ''; } return; }
    if (n && n[fId] && String(n[fName] || '') === String(o[fName] || '')) { r[fId] = n[fId]; r[fUrl] = n[fUrl] || ''; return; }
    jobs.push({ t, id: r.id, slot, fid: String(o[fId]), name: o[fName] || '' });
  });
  if (o.versions) {
    const ov = arr(o.versions), nv = n ? arr(n.versions) : [];
    ov.forEach(v => {
      if (!v || !v.fileId) return;
      const m = nv.find(x => String(x.v) === String(v.v) && String(x.fileName || '') === String(v.fileName || '') && x.fileId);
      if (m) { v.fileId = m.fileId; v.file = m.file || ''; } else jobs.push({ t, id: r.id, slot: 'file', ver: v.v, fid: String(v.fileId), name: v.fileName || '' });
    });
    r.versions = JSON.stringify(ov);
  }
  return { r, jobs };
}

function oldiPlan(src) {
  const plan = { rows: [], jobs: [], byT: {}, same: 0 };
  Object.entries(src).forEach(([t, rows]) => rows.forEach(o => {
    if (!o || o.id == null) return;
    const n = tbl(t).get(String(o.id));
    const add = !n;
    if (!add && !(oldiTs(o) > oldiTs(n))) { plan.same++; return; }
    const { r, jobs } = oldiMerge(t, o, n);
    const live = !truthy(o.deleted);
    plan.rows.push({ t, r });
    if (live) plan.jobs.push(...jobs);
    const b = plan.byT[t] || (plan.byT[t] = { add: 0, upd: 0, files: 0 });
    b[add ? 'add' : 'upd']++; if (live) b.files += jobs.length;
  }));
  return plan;
}

ACTS.oldicheck = async () => {
  if (OLDI.run) return;
  OLDI.run = true; OLDI.plan = null; render();
  try {
    oldiLog('Оновлюю дані цього порталу…');
    await sync(true);
    oldiLog('Читаю всі дані зі старого порталу…');
    OLDI.src = await oldiFetchAll();
    const total = Object.values(OLDI.src).reduce((s, a) => s + a.length, 0);
    OLDI.plan = oldiPlan(OLDI.src);
    oldiLog(`У старому порталі записів: ${total}. До перенесення: ${OLDI.plan.rows.length}, файлів: ${OLDI.plan.jobs.length}.`);
  } catch (e) { oldiLog('Помилка: ' + e.message); toast(e.message); }
  OLDI.run = false; render();
};

ACTS.oldirun = async () => {
  const p = OLDI.plan;
  if (!p || OLDI.run) return;
  if (!p.rows.length) return toast('Нічого переносити');
  if (!await ask(`Перенести ${p.rows.length} записів і ${p.jobs.length} файлів зі старого порталу? Не закривайте сторінку до кінця.`, 'Імпортувати')) return;
  OLDI.run = true; render();
  try {
    for (let i = 0; i < p.rows.length; i += 300) {
      const r = await gsPost({ action: 'import', rows: p.rows.slice(i, i + 300) }, 300000);
      if (!r.ok) throw new Error(r.error || 'Сервер не прийняв рядки');
      oldiLog(`Перенесено записів: ${Math.min(p.rows.length, i + 300)} з ${p.rows.length}${r.bad ? ' (пропущено ' + r.bad + ')' : ''}`);
    }
    let n = 0, bad = 0;
    for (const j of p.jobs) {
      try {
        const g = j.slot === 'order' && !j.ver ? await cfGas({ action: 'getorder', taskId: j.id }, 300000)
          : await cfGas({ action: 'getfile', table: j.t, id: j.id, ...(j.slot !== 'file' ? { slot: j.slot } : {}), ...(j.ver ? { ver: j.ver } : {}) }, 300000);
        if (!g.ok) throw new Error(g.error || 'файл не прочитано');
        const up = await gsPost({ action: 'importfile', t: j.t, id: j.id, slot: j.slot, name: j.name || g.name || '', mime: g.mime || '', src: j.fid, data: g.data, ...(j.ver ? { ver: j.ver } : {}) }, 300000);
        if (!up.ok) throw new Error(up.error);
        n++; if (n % 5 === 0) oldiLog(`Перенесено файлів: ${n} з ${p.jobs.length}`);
      } catch (e) { bad++; oldiLog(`Файл не перенесено (${j.t}, ${j.name || j.id}): ${e.message}`); }
    }
    oldiLog(`Готово. Записів: ${p.rows.length}, файлів: ${n}${bad ? ', з помилками: ' + bad + ' — натисніть «Перевірити» і «Імпортувати» ще раз' : ''}.`);
    OLDI.plan = null;
    await IDB.putMany('meta', [['since', 0]]);
    await sync(true);
  } catch (e) { oldiLog('Помилка: ' + e.message); toast(e.message); }
  OLDI.run = false; render();
};

/* Портал ВЛНК+ — Налаштування → «Перенесення в НК ВЛНК»: усі дані й файли з Cloudflare
   переносяться на новий портал «НК ВЛНК» (Google Apps Script на vlnkogts@gmail.com). Лише керівник.
   Повторний запуск безпечний: уже перенесені файли пропускаються, рядки перезаписуються останнім станом ВЛНК+. */
'use strict';

const MIG = { log: [], run: false };
const MIG_SLOTS = { file: ['fileName', 'fileId'], pass: ['passFileName', 'passFileId'], order: ['orderFileName', 'orderFileId'], act: ['actFileName', 'actFileId'] };
const MIG_GEN = ['Звіти для замовника', 'Списання ПММ', 'Вимоги на матеріали', 'Шаблони документів', 'Документи за шаблонами', 'Сформовані документи'];

ROUTES.migrate = () => {
  if (!isLead()) return denied();
  if (MODE !== 'live' || !isCf() || (typeof isGs === 'function' && isGs())) return page('Перенесення', card('Перенесення', '<p class="small mute">Перенесення запускається на порталі ВЛНК+ (Cloudflare).</p>'), '#/settings');
  let h = card('Перенесення в «НК ВЛНК»', `<p class="small">Копіює на новий портал <b>усі</b> дані (рядки всіх розділів, разом з видаленими) і всі файли: накази, протоколи з версіями, документи, сертифікати, паспорти й свідоцтва обладнання, техпаспорти авто, шаблони й сформовані документи.</p>
    <p class="small mute">ВЛНК+ при цьому не змінюється. Повторний запуск безпечний: вже перенесені файли пропускаються, рядки оновлюються до останнього стану ВЛНК+.
    Запускайте не з корпоративної мережі (вона блокує workers.dev). Не закривайте сторінку до кінця.</p>` +
    form('migrun', '', `${fInp('Адреса сервера НК ВЛНК (…/exec)', 'url', LS.get('migUrl') || '', { ph: 'https://script.google.com/macros/s/…/exec' })}
      ${fInp('Ключ перенесення (з журналу функції setup)', 'key', '', { type: 'password', ph: '32 символи' })}`, { submit: MIG.run ? 'Триває…' : 'Перенести дані й файли' }));
  if (MIG.log.length) h += card('Хід перенесення', `<div class="small" style="white-space:pre-wrap;font-family:monospace;max-height:50vh;overflow:auto">${esc(MIG.log.join('\n'))}</div>`);
  return page('Перенесення в НК ВЛНК', h, '#/settings');
};

function migLog(s) { MIG.log.push(new Date().toLocaleTimeString('uk') + '  ' + s); if (location.hash === '#/migrate') render(); }
async function migCall(url, body, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!j.ok && i < tries && /Помилка сервера|Service|timed out|ліміт/i.test(j.error || '')) throw new Error(j.error);
      return j;
    } catch (e) { if (i >= tries) return { ok: false, error: e.message }; await new Promise(r => setTimeout(r, 3000 * i)); }
  }
}
/** Усі рядки сервера ВЛНК+ (сторінками), без змін у локальній базі. */
async function migReadAll() {
  const rows = []; let since = 0;
  for (;;) {
    const r = await cfPost({ action: 'sync', since, changes: [] }, 120000);
    if (!r.ok) throw new Error(r.error || 'читання даних');
    Object.entries(r.data || {}).forEach(([t, list]) => list.forEach(x => rows.push({ t, r: x })));
    if (!r.more || r.serverTime <= since) break;
    since = r.serverTime;
  }
  return rows;
}
function migFiles(rows) {
  const slot = [], gen = new Map();
  rows.forEach(({ t, r }) => {
    Object.entries(MIG_SLOTS).forEach(([s, [fName, fId]]) => { if (r[fId] && !/^[\w-]{20,}$/.test(String(r[fId]))) slot.push({ t, id: r.id, slot: s, src: String(r[fId]), name: r[fName] || '' }); });
    arr(r.versions).forEach(v => { if (v && v.fileId) slot.push({ t, id: r.id, slot: 'file', ver: v.v, src: String(v.fileId), name: v.fileName || '' }); });
    const keys = arr(r.files).map(f => f && f.key).concat([r.fileKey]).filter(Boolean).map(String);
    keys.forEach(k => { if (MIG_GEN.some(d => k.startsWith(d + '/'))) gen.set(k, k); });
  });
  return { slot, gen: [...gen.keys()] };
}
function migChunks(rows, maxChars = 3e6, maxRows = 800) {
  const out = []; let cur = [], size = 0;
  rows.forEach(x => { const n = JSON.stringify(x).length; if (cur.length && (size + n > maxChars || cur.length >= maxRows)) { out.push(cur); cur = []; size = 0; } cur.push(x); size += n; });
  if (cur.length) out.push(cur);
  return out;
}
FORMS.migrun = async d => {
  if (MIG.run) return;
  const url = String(d.url || '').trim(), key = String(d.key || '').trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return toast('Вкажіть адресу …/exec');
  if (!key) return toast('Вкажіть ключ перенесення');
  if (!navigator.onLine) return toast('Потрібен інтернет');
  LS.set('migUrl', url);
  MIG.run = true; MIG.log = [];
  const M = (op, extra) => migCall(url, { action: 'migrate', key, op, ...extra });
  try {
    const st = await M('stat');
    if (!st.ok) throw new Error(st.error || 'сервер НК ВЛНК не відповідає');
    migLog('Сервер НК ВЛНК на звʼязку.');
    migLog('Читаю дані ВЛНК+…');
    const rows = await migReadAll();
    migLog(`Рядків: ${rows.length}.`);
    const send = async label => {
      const ch = migChunks(rows); let saved = 0;
      for (let i = 0; i < ch.length; i++) { const r = await M('rows', { rows: ch[i] }); if (!r.ok) throw new Error(r.error); saved += r.saved; migLog(`${label}: ${saved} з ${rows.length}`); }
    };
    await send('Рядки');
    const { slot, gen } = migFiles(rows);
    const have = new Set(((await M('have')).src) || []);
    const todo = slot.filter(x => !have.has(x.src)), todoGen = gen.filter(k => !have.has(k));
    migLog(`Файлів: ${slot.length + gen.length} (уже перенесено ${slot.length + gen.length - todo.length - todoGen.length}).`);
    let n = 0, bad = 0; const total = todo.length + todoGen.length, done = new Set();
    for (const x of todo) {
      n++;
      if (done.has(x.src)) continue;
      const g = await cfGetFile(x.t, x.id, x.slot, x.ver);
      if (!g.ok) { bad++; migLog(`✗ ${n}/${total} ${x.name || x.src}: ${g.error}`); continue; }
      const r = await M('file', { t: x.t, id: String(x.id), slot: x.slot, ver: x.ver || '', src: x.src, name: x.name || g.name, mime: g.mime, data: g.data });
      if (!r.ok) { bad++; migLog(`✗ ${n}/${total} ${x.name || x.src}: ${r.error}`); continue; }
      done.add(x.src); migLog(`✓ ${n}/${total} ${x.name || g.name}`);
    }
    for (const k of todoGen) {
      n++;
      try {
        const g = await cfKeyFetch(k);
        const r = await M('genfile', { src: k, mime: g.mime || '', data: bytesToB64(g.buf) });
        if (!r.ok) throw new Error(r.error);
        migLog(`✓ ${n}/${total} ${k.split('/').pop()}`);
      } catch (e) { bad++; migLog(`✗ ${n}/${total} ${k}: ${e.message}`); }
    }
    migLog('Оновлюю посилання на файли в рядках…');
    await send('Посилання');
    const fin = await M('stat');
    const cnt = {}; rows.forEach(x => { cnt[x.t] = (cnt[x.t] || 0) + 1; });
    const diff = Object.keys(cnt).filter(t => (fin.rows || {})[t] !== cnt[t]);
    migLog(diff.length ? '⚠ Розбіжність кількості рядків: ' + diff.map(t => `${t}: ВЛНК+ ${cnt[t]}, НК ВЛНК ${(fin.rows || {})[t] || 0}`).join('; ') : '✓ Кількість рядків у всіх розділах збігається.');
    migLog(bad ? `Готово з помилками: не перенесено файлів — ${bad}. Запустіть ще раз — перенесуться лише відсутні.` : `Готово. Файлів на НК ВЛНК: ${fin.files}.`);
  } catch (e) { migLog('Перервано: ' + e.message + '. Запустіть ще раз — вже перенесене не дублюється.'); }
  MIG.run = false; render();
};

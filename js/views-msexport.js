/* НК ВЛНК — перенесення на Microsoft 365 (SharePoint) без підключення застосунку через ІТ.
   Формує пакет для сайту SharePoint «ВЛНК»:
   1) по одному файлу Excel на кожну таблицю порталу (таблиця Excel → «Створити список → З Excel» у SharePoint);
   2) усі файли порталу (накази, протоколи з версіями, НД, сертифікати, обладнання, авто) у тих самих теках,
      що й на сервері, — для завантаження в бібліотеку «Документи» сайту;
   3) повну резервну копію даних (JSON) для подальшого автоматичного імпорту. */
'use strict';

const MSX_SLOTS = { file: ['file', 'fileName', 'fileId'], pass: ['passFile', 'passFileName', 'passFileId'], order: ['orderFile', 'orderFileName', 'orderFileId'], act: ['actFile', 'actFileName', 'actFileId'] };
const MSX_LIB = '2 Файли для бібліотеки/';
const MSX_MAXCELL = 32000; // Excel: не більше 32 767 символів у клітинці

/** Повні дані з сервера порталу (без видалених рядків). У демо — локальні дані. */
async function msxData() {
  if (MODE !== 'live' || !isSrv()) {
    const out = {};
    Object.keys(DB.data).forEach(t => { const rows = all(t); if (rows.length) out[t] = rows.map(r => ({ ...r })); });
    return out;
  }
  const res = await srvApi({ action: 'sync', since: 0, changes: [] }, 300000);
  if (!res.ok) throw new Error(res.error === 'AUTH' ? 'Сесія завершилась — увійдіть знову' : res.error || 'Сервер не відповів');
  const out = {};
  Object.entries(res.data || {}).forEach(([t, rows]) => {
    const m = new Map();
    rows.forEach(r => m.set(String(r.id), r)); // останній запис рядка — чинний
    const ok = [...m.values()].filter(r => !truthy(r.deleted));
    if (ok.length) out[t] = ok;
  });
  return out;
}

/** Файли рядка: [{slot, ver, key, name}] — key = шлях у сховищі (тека/назва). */
function msxFilesOf(t, r) {
  const fs = [];
  Object.entries(MSX_SLOTS).forEach(([slot, [fUrl, fName, fId]]) => {
    if (r[fId]) fs.push({ slot, key: String(r[fId]), name: r[fName] || String(r[fId]).split('/').pop() });
    else if (String(r[fUrl] || '').startsWith('data:')) fs.push({ slot, inline: r[fUrl], key: zName(t) + '/' + zName(r[fName] || r.id), name: r[fName] || r.id });
  });
  if (t === 'Протоколи') arr(r.versions).forEach(v => { if (v.fileId) fs.push({ slot: 'file', ver: v.v, key: String(v.fileId), name: v.fileName || String(v.fileId).split('/').pop() }); });
  return fs;
}
const msxPath = key => String(key).split('/').map(zName).join('/');

/** Значення клітинки: дати як дати (SharePoint розпізнає тип стовпця), масиви/обʼєкти — JSON. */
function msxCell(k, v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number' && /At$/.test(k) && v > 1e12) return new Date(v);
  if (typeof v === 'boolean') return v ? 'так' : 'ні';
  if (typeof v === 'object') v = JSON.stringify(v);
  const s = String(v);
  if (s.startsWith('data:')) return '(вбудований файл — див. бібліотеку)';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  if (typeof v === 'number') return v;
  return s.length > MSX_MAXCELL ? s.slice(0, MSX_MAXCELL) + '…' : s;
}

/** Один файл Excel з однією таблицею — так його приймає SharePoint «Список з Excel». */
async function msxWorkbook(t, rows, data) {
  const keys = [];
  const add = k => { if (!keys.includes(k)) keys.push(k); };
  add('id');
  rows.forEach(r => Object.keys(r).forEach(k => { if (k !== 'token' && k !== 'deleted') add(k); }));
  const name = (tt, id) => { const x = (data[tt] || []).find(o => String(o.id) === String(id)); return x ? (x.short || x.name || x.pib || x.title || '') : ''; };
  const extra = [];
  if (keys.includes('objectId')) extra.push(['Обʼєкт (назва)', r => name('Обʼєкти', r.objectId)]);
  if (keys.includes('personId')) extra.push(['Працівник (ПІБ)', r => name('Персонал', r.personId)]);
  if (keys.includes('carId')) extra.push(['Авто (назва)', r => name('Авто', r.carId)]);
  const hasFiles = rows.some(r => msxFilesOf(t, r).length);
  if (hasFiles) extra.push(['Файл у бібліотеці', r => msxFilesOf(t, r).filter(f => !f.ver).map(f => msxPath(f.key)).join('; ')]);

  const wb = new ExcelJS.Workbook(); wb.creator = CFG.appName || 'НК ВЛНК'; wb.created = new Date();
  const sheet = String(t).replace(/[[\]:*?/\\]/g, '_').slice(0, 31);
  const ws = wb.addWorksheet(sheet);
  const cols = keys.concat(extra.map(e => e[0]));
  ws.addTable({
    name: 'T_' + spSlug(t).replace(/[^A-Za-z0-9_]/g, '_'),
    ref: 'A1',
    headerRow: true,
    style: { theme: 'TableStyleMedium2', showRowStripes: true },
    columns: cols.map(c => ({ name: c, filterButton: true })),
    rows: rows.map(r => keys.map(k => msxCell(k, r[k])).concat(extra.map(e => e[1](r) || null)))
  });
  ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(10, String(cols[i]).length + 2)); });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  cols.forEach((c, i) => {
    const isDate = rows.some(r => msxCell(c, r[c]) instanceof Date);
    if (isDate) ws.getColumn(i + 1).numFmt = /At$/.test(c) ? 'dd.mm.yyyy hh:mm' : 'dd.mm.yyyy';
  });
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

function msxGuide(stat) {
  return [
    'ПЕРЕНЕСЕННЯ ПОРТАЛУ «' + (CFG.appName || 'НК ВЛНК') + '» НА MICROSOFT 365 (SHAREPOINT)',
    'Сформовано: ' + new Date().toLocaleString('uk-UA') + (ME ? ' — ' + (ME.name || ME.email) : ''),
    'Сайт SharePoint: ' + ((CFG.m365 || {}).site || 'https://cloudtsoua.sharepoint.com/teams/vlnk'),
    '',
    'ЩО В АРХІВІ',
    '1 Списки (Excel) — по одному файлу на кожну таблицю порталу (' + stat.lists + ' шт., рядків: ' + stat.rows + ').',
    '2 Файли для бібліотеки — усі файли порталу в теках «Накази», «Протоколи НК», «Інструкції та НД», «Сертифікати НК», «Обладнання», «Авто» (' + stat.files + ' шт.).',
    '3 Резервна копія — vlnk-data.json: усі дані порталу одним файлом (для автоматичного імпорту в майбутньому).',
    '',
    'КРОК 1. СПИСКИ',
    'На сайті ВЛНК: «+ Створити» → «Список» → «З Excel» → «Завантажити файл» → виберіть файл з теки «1 Списки (Excel)».',
    'SharePoint покаже стовпці таблиці: перевірте типи (дати — «Дата й час», числа — «Число») і натисніть «Створити».',
    'Назва списку — як у назві файлу (наприклад, «01 Персонал»). Повторіть для кожного файлу; почніть з довідників:',
    'Персонал, Авто, Обʼєкти, Бригади, далі Завдання, Звіти, Протоколи та інші.',
    'Стовпець id — ідентифікатор рядка порталу, не видаляйте його: за ним повʼязані списки (objectId, personId, carId тощо).',
    'Для зручності додано стовпці з назвами: «Обʼєкт (назва)», «Працівник (ПІБ)», «Авто (назва)».',
    '',
    'КРОК 2. ФАЙЛИ',
    'Відкрийте бібліотеку «Документи» сайту → «Передати» → «Папка» → виберіть по черзі теки з «2 Файли для бібліотеки».',
    'Або синхронізуйте бібліотеку з OneDrive на компʼютері й перетягніть теки в неї.',
    'Стовпець «Файл у бібліотеці» у списках показує, де лежить файл рядка (тека/назва).',
    '',
    'ЗАУВАЖЕННЯ',
    '• Портал «' + (CFG.appName || 'НК ВЛНК') + '» продовжує працювати; цей архів — знімок даних на момент формування. Перед остаточним переходом сформуйте його ще раз.',
    '• Довгі тексти, довші за 32 000 символів, у Excel обрізано — повні дані є у vlnk-data.json.',
    stat.skipped.length ? '• Порожні таблиці (списки не створено): ' + stat.skipped.join(', ') + '.' : null,
    stat.bad ? '• Не вдалося завантажити файлів: ' + stat.bad + ' — див. «Помилки.txt».' : null
  ].filter(s => s !== null).join('\r\n');
}

// ───────── екран (керівник) ─────────
ROUTES.msexport = () => {
  if (!isLead()) return denied();
  const d = UI.draft.msexport || { lists: true, files: true, json: true };
  const tabs = Object.keys(DB.data).filter(t => all(t).length);
  const nRows = tabs.reduce((s, t) => s + all(t).length, 0);
  const nFiles = tabs.reduce((s, t) => s + all(t).reduce((x, r) => x + msxFilesOf(t, r).length, 0), 0);
  let h = card('Перенесення на Microsoft 365', `
    <p class="small">Пакет для сайту SharePoint «ВЛНК» — без підключення застосунку через ІТ-службу: списки створюються з файлів Excel, файли завантажуються в бібліотеку сайту.</p>
    ${kv([['Таблиць з даними', '<b>' + tabs.length + '</b>'], ['Рядків', '<b>' + nRows + '</b>'], ['Файлів (з версіями протоколів)', '<b>' + nFiles + '</b>'], ['Сайт SharePoint', `<code class="small">${esc((CFG.m365 || {}).site || '—')}</code>`]])}
    <p class="small mute">Числа — за даними на цьому пристрої; під час формування дані беруться з сервера.</p>`);
  h += card('Що вивантажити', form('msexport', '',
    fChk('Списки — по файлу Excel на кожну таблицю', 'lists', d.lists) +
    fChk('Файли для бібліотеки «Документи» (у теках)', 'files', d.files) +
    fChk('Резервна копія всіх даних (JSON)', 'json', d.json) +
    `<p class="small mute">Буде завантажено один ZIP-файл з інструкцією «ЯК ПЕРЕНЕСТИ.txt». З файлами архів може бути великим і формуватися кілька хвилин — краще робити це на компʼютері, не закривайте сторінку.</p>` +
    `<pre class="small" id="msxlog" style="white-space:pre-wrap;max-height:260px;overflow:auto"></pre>`,
    { submit: '⬇ Сформувати пакет для Microsoft 365' }));
  return page('Перенесення на Microsoft 365', h, '#/settings');
};

FORMS.msexport = async d => {
  d.lists = !!d.lists; d.files = !!d.files; d.json = !!d.json; UI.draft.msexport = d;
  if (!d.lists && !d.files && !d.json) return toast('Виберіть, що вивантажити');
  if (MODE === 'live' && !navigator.onLine) return toast('Потрібен інтернет');
  const el = $('#msxlog'); const log = t => { if (el) { el.textContent += t + '\n'; el.scrollTop = el.scrollHeight; } };
  if (el) el.textContent = '';
  try {
    log('Читаю всі дані з сервера…');
    const data = await msxData();
    const tables = Object.keys(data).sort((a, b) => {
      const order = Object.keys(SP_LISTS); const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b, 'uk');
    });
    const zip = [], stat = { lists: 0, rows: 0, files: 0, bad: 0, skipped: Object.keys(SP_LISTS).filter(t => !data[t]) };
    const errs = [];
    if (d.lists) {
      await loadExcel();
      for (let i = 0; i < tables.length; i++) {
        const t = tables[i];
        zip.push({ name: '1 Списки (Excel)/' + String(i + 1).padStart(2, '0') + ' ' + zName(t) + '.xlsx', data: await msxWorkbook(t, data[t], data) });
        stat.lists++; stat.rows += data[t].length;
      }
      log(`Списків Excel: ${stat.lists}, рядків: ${stat.rows}`);
    }
    if (d.files) {
      const jobs = [];
      tables.forEach(t => data[t].forEach(r => msxFilesOf(t, r).forEach(f => jobs.push({ t, r, f }))));
      const seen = new Set();
      log(`Файлів до завантаження: ${jobs.length}`);
      for (const j of jobs) {
        const path = MSX_LIB + msxPath(j.f.key);
        if (seen.has(path)) continue;
        try {
          let bytes;
          if (j.f.inline) bytes = b64ToBytes(j.f.inline.split(',')[1] || '');
          else {
            const hit = !j.f.ver ? await IDB.get('files', j.f.key) : null;
            if (hit) bytes = b64ToBytes(hit.data);
            else if (MODE === 'live' && isSrv()) { const g = await srvGetFile(j.t, j.r.id, j.f.slot, j.f.ver); if (!g.ok) throw new Error(g.error); bytes = new Uint8Array(g.bytes); }
            else throw new Error('файл недоступний у демо');
          }
          zip.push({ name: path, data: bytes }); seen.add(path); stat.files++;
          if (stat.files % 10 === 0) log('Завантажено файлів: ' + stat.files);
        } catch (e) { stat.bad++; errs.push(`${j.t} · ${j.r.number || j.r.title || j.r.name || j.r.id} · ${j.f.name}: ${e.message}`); }
      }
      log(`Файлів: ${stat.files}${stat.bad ? ', не вдалося: ' + stat.bad : ''}`);
    }
    if (d.json) {
      const json = JSON.stringify({ app: CFG.appName || 'НК ВЛНК', ver: VER, exportedAt: new Date().toISOString(), lists: Object.fromEntries(tables.map(t => [t, 'vlnk_' + spSlug(t)])), data }, null, 1);
      zip.push({ name: '3 Резервна копія/vlnk-data.json', data: new TextEncoder().encode(json) });
    }
    if (errs.length) zip.push({ name: 'Помилки.txt', data: new TextEncoder().encode('\ufeff' + errs.join('\r\n')) });
    zip.unshift({ name: 'ЯК ПЕРЕНЕСТИ.txt', data: new TextEncoder().encode('\ufeff' + msxGuide(stat)) });
    const blob = zipBlob(zip);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (CFG.appName || 'НК ВЛНК') + ' для Microsoft 365 ' + today() + '.zip';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    log(`Готово: ${(blob.size / 1048576).toFixed(1)} МБ.`);
    toast('Пакет для Microsoft 365 сформовано');
  } catch (e) { log('Помилка: ' + e.message); toast('Не вдалося: ' + e.message); }
};

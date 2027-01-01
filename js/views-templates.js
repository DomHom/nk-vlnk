/* НК ВЛНК — шаблони документів і формування документів у браузері.
   • «Шаблони документів» (Налаштування): стандартні шаблони табелів для замовника, списання ПММ і вимог на матеріали,
     а також власні шаблони актів і протоколів. Кожен шаблон можна завантажити, змінити в Word/Excel і завантажити назад.
   • Поля в шаблоні: {{назва}} — значення; {{#список.поле}} у рядку таблиці — рядок повторюється для кожного елемента списку.
   • Кнопки «Табеля для замовника», «Списання ПММ», «Списання матеріалів» формують файли тут, у браузері:
     файли завантажуються на пристрій і зберігаються в порталі (картка обʼєкта → посилання на файли). */
'use strict';

const TPL_T = 'ШаблониДокументів';
const TPL_GEN_T = 'ДокументиЗаШаблонами';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const mimeOfExt = e => e === 'docx' ? DOCX_MIME : XLSX_MIME;

/** Стандартні шаблони (файли в templates/ на сервері порталу). */
const TPL_STD = [
  { code: 'tabel', group: 'Табель робочого часу', title: 'Табель обліку робочого часу (форма ОРУ)', ext: 'xlsx', gen: '#/tabel',
    fields: 'Заповнюється з розділу «Табель» (кнопка Excel): BD5 — місяць, BH5/BJ5 — період; працівники з рядка 36, по 2 рядки на людину (коди, години), до 30 осіб; дні 1–31 — стовпці F…AJ. Пересувний характер робіт (ПС) — за завданнями в межах місяця: перший і останній день вахти — 8 год, решта днів вахти — 11 год; інші дні в такого працівника не табелюються (крім відпусток, лікарняних та інших неявок). У власному шаблоні зберігайте ці комірки.' },
  { code: 'cust_report', group: 'Табеля для замовника', title: 'Звіт про виконання завдання з пересувним характером робіт', ext: 'xlsx',
    fields: 'year, orderNo, orderDate, from, to, customer, objectShort, objectName, payTotal; список w: n, tabNo, pib, posada, rank, from, to, days, pay, bonus' },
  { code: 'cust_tabel', group: 'Табеля для замовника', title: 'Табель перебування працівників', ext: 'xlsx',
    fields: 'objectName, month, from, to, soOrder, soSubOrder, customerSign, h29, h30, h31; список w: n, tabNo, pib, posadaFull, d1…d31 (години: 1, 15, 16 і останнє число місяця — 8, решта — 11), days, hours' },
  { code: 'cust_mach', group: 'Табеля для замовника', title: 'Реєстр машин і механізмів', ext: 'xlsx',
    fields: 'objectName, month, from, to, soOrder, soSubOrder, customerSign, h29, h30, h31; список cars: n, kind, name, plate, sapNo, d1…d31 (Н — на обʼєкті, П — перебазування), total (машино-години)' },
  { code: 'pmm_act', group: 'Списання ПММ', title: 'Акт на списання ПММ', ext: 'docx',
    fields: 'docNo, docDateWords, genName, invNo (SAP), serialNo (зав. №), objectName, soOrder, soSubOrder, from, to, fuel (ДП / А-95), fuelFull, usedText, usedWords, mvo, leader' },
  { code: 'pmm_sheet', group: 'Списання ПММ', title: 'Відомість використання ПММ електростанції', ext: 'xlsx',
    fields: 'year, docNo, docDateWords, genName, invNo (SAP), serialNo (зав. №, у стандартній відомості не виводиться), norm, normOrderNo, normOrderDate (наказ про норму витрат з картки електростанції), orderNo, orderDate, fuel (ДП / А-95), fuelFull (дизельне паливо / бензин А-95), hoursTotal, start, used, refuel, end, customerResp (відповідальний від замовника), mvo, leader; списки ref (заправка): n, date, liters, oil, person; use (витрати): n, date, place, hours, liters, oil, person' },
  { code: 'shift_sz', group: 'СЗ і відомість на проживання', title: 'Службова записка на пересувний характер робіт', ext: 'xlsx',
    fields: 'chiefTo (кому, давальний відмінок), objectsText, fromLong, toLong («01 грудня 2026 року»), from, to, weekends, car, base (база, «с. Юрівка»), baseFull, distText (від бази), distObjText (до обʼєкта), travelText — для першого обʼєкта вахти, contacts (відповідальні за ОП і табель), agreeBuh, agreeEcon (погодження), leader, memoNo, memoDate, orderNo, orderDate; список w: n, tabNo, pib, posada, from, to' },
  { code: 'shift_lodg', group: 'СЗ і відомість на проживання', title: 'Відомість на проживання', ext: 'xlsx',
    fields: 'orderNo, orderDate, memoNo, memoDate, objectsText, from, to, nights, nightsWord, price, total, leader (склав), agreeBuh (перевірив); список w: n, pib, posada, tabNo, period, nights, price, sum' },
  { code: 'mat_film', group: 'Списання матеріалів', title: 'Вимога на рентгенплівку', ext: 'docx',
    fields: 'docDateWords, recipient, recipientPos, recipientName, recipientGen, objectName, film, icpToro' },
  { code: 'mat_chem', group: 'Списання матеріалів', title: 'Вимога на реактиви (проявник, фіксаж)', ext: 'docx',
    fields: 'docDateWords, recipient, recipientPos, recipientName, recipientGen, objectName, dev, fix, icpToro' }
];
const TPL_KINDS = ['Акт', 'Протокол', 'Інше'];
/** Поля для власних шаблонів (актів, протоколів) — з вибраного завдання. */
const TPL_COMMON_FIELDS = 'today, todayWords, year, objectName, objectShort, customer, customerSign, contact, contactPos, soOrder, soSubOrder, icp, from, to, period, brigade, leader, methods, workType, diameters, requestNo, orderNo, orderDate, car, lab, headPosition, headName; список w: n, pib, short, posada, tabNo';

// ───────── бібліотеки ─────────
const ZIP_URLS = ['js/lib/jszip.min.js']; // власна копія в порталі, без сторонніх CDN
function loadZip() {
  if (window.JSZip) return Promise.resolve();
  return ZIP_URLS.reduce((p, url) => p.catch(() => new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = url; s.onload = () => window.JSZip ? res() : rej(); s.onerror = rej; document.head.appendChild(s);
  })), Promise.reject()).catch(() => { throw new Error('Бібліотека для Word ще не завантажена. Відкрийте цей розділ один раз з інтернетом.'); });
}

// ───────── дрібниці ─────────
const tplDot = s => s ? uaDate(s) : '__.__.____';
const tplComma = (v, d = 2) => { const x = Math.round(num(v) * 10 ** d) / 10 ** d; return (Math.abs(x) < 1e-9 ? 0 : x).toString().replace('.', ','); };
const tplComma1 = v => { const s = tplComma(v, 2); return /,/.test(s) ? s : s + ',0'; };
const UA_ONES_M = ['', 'один', 'два', 'три', 'чотири', 'пʼять', 'шість', 'сім', 'вісім', 'девʼять'];
const UA_ONES_F = ['', 'одна', 'дві', 'три', 'чотири', 'пʼять', 'шість', 'сім', 'вісім', 'девʼять'];
const UA_TEENS = ['десять', 'одинадцять', 'дванадцять', 'тринадцять', 'чотирнадцять', 'пʼятнадцять', 'шістнадцять', 'сімнадцять', 'вісімнадцять', 'девʼятнадцять'];
const UA_TENS = ['', '', 'двадцять', 'тридцять', 'сорок', 'пʼятдесят', 'шістдесят', 'сімдесят', 'вісімдесят', 'девʼяносто'];
const UA_HUND = ['', 'сто', 'двісті', 'триста', 'чотириста', 'пʼятсот', 'шістсот', 'сімсот', 'вісімсот', 'девʼятсот'];
function uaWords3(n, fem) {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, o = n % 10, w = [UA_HUND[h]];
  if (t === 1) w.push(UA_TEENS[o]); else { w.push(UA_TENS[t]); w.push((fem ? UA_ONES_F : UA_ONES_M)[o]); }
  return w.filter(Boolean).join(' ');
}
const uaForm = (n, a, b, c) => { const t = n % 100, o = n % 10; return t > 10 && t < 20 ? c : o === 1 ? a : o >= 2 && o <= 4 ? b : c; };
function uaNumWords(n, fem) {
  n = Math.floor(Math.abs(n));
  if (!n) return 'нуль';
  const th = Math.floor(n / 1000), r = n % 1000, w = [];
  if (th) w.push(uaWords3(th, true), uaForm(th, 'тисяча', 'тисячі', 'тисяч'));
  if (r) w.push(uaWords3(r, fem));
  return w.join(' ');
}
/** 15 → «пʼятнадцять літрів»; 7,5 → «сім цілих пʼять десятих літра». */
function litersWords(v) {
  const x = Math.round(num(v) * 100) / 100, i = Math.floor(x), fr = Math.round((x - i) * 100);
  if (!fr) return uaNumWords(i) + ' ' + uaForm(i, 'літр', 'літри', 'літрів');
  const tenths = fr % 10 === 0, f = tenths ? fr / 10 : fr;
  return uaNumWords(i, true) + ' ' + uaForm(i, 'ціла', 'цілих', 'цілих') + ' ' + uaNumWords(f, true) + ' ' + (tenths ? uaForm(f, 'десята', 'десятих', 'десятих') : uaForm(f, 'сота', 'сотих', 'сотих')) + ' літра';
}

// ───────── заповнення шаблону ─────────
const PH = /\{\{\s*(#?)([\p{L}\p{N}_]+)(?:\.([\p{L}\p{N}_]+))?\s*\}\}/gu;
function phValue(data, list, item, key, field) {
  let v;
  if (list) v = item && field !== undefined ? item[field] : (item ? item[key] : undefined);
  else v = field !== undefined ? (data[key] || {})[field] : data[key];
  return v === undefined || v === null ? '' : v;
}
/** Текст з полями → текст (для списку — значення елемента item). */
function phText(s, data, item) {
  return String(s).replace(PH, (m, hash, key, field) => {
    if (hash) return item ? String(phValue(data, true, item, key, field)) : '';
    return String(phValue(data, false, null, key, field));
  });
}
/** Якщо весь текст — одне поле, повертає саме значення (число лишається числом). */
function phSingle(s, data, item) {
  const m = String(s).trim().match(/^\{\{\s*(#?)([\p{L}\p{N}_]+)(?:\.([\p{L}\p{N}_]+))?\s*\}\}$/u);
  if (!m) return undefined;
  if (m[1] && !item) return null;
  const v = m[1] ? phValue(data, true, item, m[2], m[3]) : phValue(data, false, null, m[2], m[3]);
  return v === '' ? null : v;
}
const cellText = v => v && typeof v === 'object' && v.richText ? v.richText.map(x => x.text).join('') : v;
const listsIn = s => { const out = new Set(); String(s).replace(PH, (m, h, k) => { if (h) out.add(k); return m; }); return out; };

/** Вставити рядки в аркуш ExcelJS, зсунувши обʼєднані клітинки нижче. */
function xlInsertRows(ws, at, count, styleRow) {
  const merges = (ws.model.merges || []).slice();
  const below = merges.filter(r => { const m = r.match(/^[A-Z]+(\d+):[A-Z]+(\d+)$/); return m && +m[1] >= at; });
  below.forEach(r => { try { ws.unMergeCells(r); } catch (e) { /* немає */ } });
  // висота й прихованість рядків нижче — ExcelJS при вставці їх не зсуває
  const props = []; for (let k = at; k <= ws.rowCount; k++) { const rw = ws.getRow(k); props.push([k, rw.height, rw.hidden]); }
  ws.spliceRows(at, 0, ...Array.from({ length: count }, () => []));
  props.slice().reverse().forEach(([k, h, hid]) => { const rw = ws.getRow(k + count); rw.height = h; rw.hidden = !!hid; });
  const src = ws.getRow(styleRow);
  for (let i = 0; i < count; i++) {
    const row = ws.getRow(at + i); row.height = src.height;
    src.eachCell({ includeEmpty: true }, (c, col) => { row.getCell(col).style = JSON.parse(JSON.stringify(c.style || {})); });
  }
  below.forEach(r => {
    const m = r.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    try { ws.mergeCells(`${m[1]}${+m[2] + count}:${m[3]}${+m[4] + count}`); } catch (e) { /* перетин */ }
  });
}
async function fillXlsx(buf, data) {
  await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  for (const ws of wb.worksheets) {
    let added = 0; // скільки рядків вставлено — на стільки подовжується область друку
    // 1) рядки-списки: рядок з {{#список.поле}} повторюється; порожні рядки під ним використовуються, бракує — вставляються
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r), cells = [];
      row.eachCell({ includeEmpty: false }, (c, col) => { const v = cellText(c.value); if (typeof v === 'string' && v.includes('{{')) cells.push({ col, v }); });
      const lists = new Set(); cells.forEach(c => listsIn(c.v).forEach(l => lists.add(l)));
      if (!lists.size) continue;
      // повторюються лише клітинки зі списком (інші тексти в цьому рядку, напр. шапка поруч, не чіпаються)
      const tcells = cells.filter(c => listsIn(c.v).size).map(c => ({ col: c.col, v: c.v, style: row.getCell(c.col).style }));
      const cols = tcells.map(c => c.col);
      const n = Math.max(1, ...[...lists].map(l => arr(data[l]).length));
      let free = 0;
      for (let k = r + 1; k <= ws.rowCount && free < n - 1; k++) {
        const rr = ws.getRow(k);
        if (cols.some(c => { const v = rr.getCell(c).value; return v !== null && v !== undefined && v !== ''; })) break;
        free++;
      }
      if (n - 1 > free) { xlInsertRows(ws, r + 1 + free, n - 1 - free, r); added += n - 1 - free; }
      for (let i = 0; i < n; i++) {
        const tr = ws.getRow(r + i);
        tr.hidden = false; // рядок-зразок у шаблоні міг бути прихований — рядки з даними завжди видимі
        tcells.forEach(c => {
          const cell = tr.getCell(c.col);
          if (i > 0) cell.style = JSON.parse(JSON.stringify(c.style || {}));
          const ls = [...listsIn(c.v)], l = ls[0];
          const item = l ? arr(data[l])[i] : null;
          if (l && !item) { cell.value = null; return; }
          const one = phSingle(c.v, data, item);
          cell.value = one !== undefined ? one : phText(c.v, data, item);
        });
      }
      r += n - 1;
    }
    // 2) прості поля
    ws.eachRow({ includeEmpty: false }, row => row.eachCell({ includeEmpty: false }, c => {
      const v = cellText(c.value);
      if (typeof v !== 'string' || !v.includes('{{')) return;
      const one = phSingle(v, data, null);
      c.value = one !== undefined ? one : phText(v, data, null);
    }));
    // відомі вади ExcelJS: область друку з відносними адресами і outlinePr
    // область друку: ExcelJS читає її без «$» і так само пише — Excel такий запис відкидає; робимо абсолютною й подовжуємо на вставлені рядки
    if (ws.pageSetup && ws.pageSetup.printArea) {
      const pa = String(ws.pageSetup.printArea).split('&&')[0].replace(/\$/g, '').match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
      if (pa) ws.pageSetup.printArea = `${pa[1]}$${pa[2]}:${pa[3]}$${Number(pa[4]) + added}`; else delete ws.pageSetup.printArea;
    }
    if (ws.properties) delete ws.properties.outlineProperties;
  }
  wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
/** Поле, розбите Word на кілька фрагментів (w:t), збирається в перший фрагмент. */
function docxJoinRuns(p) {
  const ts = [...p.getElementsByTagNameNS(W_NS, 't')];
  if (!ts.length) return;
  let full = ts.map(t => t.textContent).join('');
  if (!full.includes('{{')) return;
  let guard = 0;
  for (;;) {
    const texts = ts.map(t => t.textContent);
    full = texts.join('');
    // шукаємо поле, що перетинає межу фрагментів
    let found = false, pos = 0;
    const starts = texts.map(t => { const s = pos; pos += t.length; return s; });
    PH.lastIndex = 0;
    const re = /\{\{[^{}]*\}\}|\{\{[^{}]*$/g;
    let m;
    while ((m = re.exec(full))) {
      const a = m.index, b = a + m[0].length;
      const si = starts.findIndex((s, i) => a >= s && a < s + texts[i].length);
      let ei = starts.findIndex((s, i) => b > s && b <= s + texts[i].length);
      if (ei < 0) ei = ts.length - 1;
      if (si >= 0 && ei > si) {
        const head = texts[si].slice(0, a - starts[si]);
        const tail = texts[ei].slice(b - starts[ei]);
        ts[si].textContent = head + full.slice(a, b);
        for (let k = si + 1; k < ei; k++) ts[k].textContent = '';
        ts[ei].textContent = tail;
        found = true; break;
      }
    }
    if (!found || ++guard > 200) break;
  }
  ts.forEach(t => { if (/^\s|\s$/.test(t.textContent)) t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); });
}
function docxFillTexts(node, data, item) {
  [...node.getElementsByTagNameNS(W_NS, 't')].forEach(t => {
    if (!t.textContent.includes('{{')) return;
    t.textContent = phText(t.textContent, data, item).replace(/\s*\n\s*/g, ' ');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
  });
}
async function fillDocx(buf, data) {
  await loadZip();
  const zip = await JSZip.loadAsync(buf);
  const parts = Object.keys(zip.files).filter(n => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n));
  for (const name of parts) {
    const xml = await zip.file(name).async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    [...doc.getElementsByTagNameNS(W_NS, 'p')].forEach(docxJoinRuns);
    // рядки таблиць зі списком
    [...doc.getElementsByTagNameNS(W_NS, 'tr')].forEach(tr => {
      const ls = [...listsIn(tr.textContent)];
      if (!ls.length) return;
      const items = arr(data[ls[0]]);
      items.forEach(it => { const c = tr.cloneNode(true); docxFillTexts(c, data, it); tr.parentNode.insertBefore(c, tr); });
      tr.parentNode.removeChild(tr);
    });
    docxFillTexts(doc, data, null);
    zip.file(name, new XMLSerializer().serializeToString(doc));
  }
  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: DOCX_MIME });
}
async function fillTemplate(buf, ext, data) { return ext === 'docx' ? fillDocx(buf, data) : fillXlsx(buf, data); }

// ───────── де взяти шаблон ─────────
const tplStd = code => TPL_STD.find(s => s.code === code);
/** Власний (завантажений) шаблон для стандартного коду, якщо є. */
const tplOwn = code => all(TPL_T).filter(r => r.code === code && r.fileKey).sort((a, b) => num(b.updatedAt) - num(a.updatedAt))[0] || null;
/** Файл зі сховища порталу (Google Диск) за ключем. */
async function srvKeyFetch(key) {
  const j = await gsPost({ action: 'getfile', key }, 300000);
  if (!j.ok) throw new Error(j.error || 'файл не завантажився');
  return { buf: b64ToBytes(j.data).buffer, name: j.name || key.split('/').pop(), mime: j.mime || '' };
}
async function tplBytes(code) {
  const own = tplOwn(code);
  if (own) {
    const hit = await IDB.get('files', own.fileKey);
    if (hit) return { buf: b64ToBytes(hit.data).buffer, ext: own.ext || tplStd(code).ext, own };
    const f = await srvKeyFetch(own.fileKey);
    try { await IDB.putMany('files', [[own.fileKey, { name: f.name, mime: f.mime, data: bytesToB64(f.buf) }]]); } catch (e) { /* кеш не обовʼязковий */ }
    return { buf: f.buf, ext: own.ext || tplStd(code).ext, own };
  }
  const s = tplStd(code), fn = code + '.' + s.ext;
  // стандартні шаблони — з js/tpl-pack.js (скрипт проходить через корпоративну мережу, файли .xlsx/.docx — не завжди)
  try { await loadTplPack(); } catch (e) { /* спробуємо окремий файл */ }
  if (window.TPL_PACK && window.TPL_PACK[fn]) return { buf: b64ToBytes(window.TPL_PACK[fn]).buffer, ext: s.ext, own: null };
  let r = null;
  try { r = await fetch('templates/' + fn, { cache: 'no-cache' }); } catch (e) { r = null; }
  if (!r || !r.ok) throw new Error('немає стандартного шаблону ' + code + (r ? ' (' + r.status + ')' : ' — мережа не пропускає файл'));
  return { buf: await r.arrayBuffer(), ext: s.ext, own: null };
}
let TPL_PACK_P = null;
function loadTplPack() {
  if (window.TPL_PACK) return Promise.resolve();
  return TPL_PACK_P || (TPL_PACK_P = new Promise((ok, bad) => {
    const sc = document.createElement('script'); sc.src = 'js/tpl-pack.js?v=' + VER;
    sc.onload = () => ok(); sc.onerror = () => { TPL_PACK_P = null; bad(new Error('шаблони не завантажились')); };
    document.head.appendChild(sc);
  }));
}

// ───────── збереження сформованих файлів ─────────
/** Файл у сховище порталу (Google Диск) у теку dir; повертає ключ. */
async function srvPutGen(dir, name, bytes, mime) {
  const j = await gsPost({ action: 'uploadgen', dir: dir.join('/'), name, mime, data: bytesToB64(bytes) }, 300000);
  if (!j.ok) throw new Error(j.error === 'Невідома дія' ? 'оновіть сервер порталу (Google Apps Script)' : j.error);
  return j.key;
}
const genLink = key => '#/gfile/' + encodeURIComponent(key);
/** Після формування: якщо вказано email — файли листом (сервер порталу, поштовий сервіс Brevo). */
async function mailGenerated(saved, email, subject) {
  if (!email || !(MODE === 'live' && isSrv()) || !navigator.onLine) return {};
  const files = saved.filter(f => f.key).map(f => ({ key: f.key, name: f.name }));
  if (!files.length) return {};
  const r = await api({ action: 'mailfiles', email, subject, text: subject + '. Файли — у вкладенні.', files }, 120000).catch(e => ({ ok: false, error: e.message }));
  return r.ok ? { mailed: true, to: r.to } : { mailError: r.error };
}
/** Підсумок для повідомлення після формування документів. */
const genDoneMsg = res => res.mailed ? 'Документи сформовано й надіслано на ' + res.to + ' (копія збережена в порталі)'
  : res.mailError ? 'Документи сформовано й збережено в порталі, але лист не надіслано: ' + res.mailError
  : 'Документи сформовано: файли завантажено на пристрій і збережено в порталі';
/** Завантажити файли на пристрій (кілька — одним ZIP) і зберегти в порталі. */
async function deliverFiles(files, dir, zipName, download = true) {
  const out = [];
  for (const f of files) {
    let key = '';
    if (MODE === 'live' && isSrv()) key = await srvPutGen(dir, f.name, f.bytes, f.mime);
    out.push({ name: f.name, key, url: key ? genLink(key) : '' });
  }
  if (download) {
    const blob = files.length === 1 ? new Blob([files[0].bytes], { type: files[0].mime }) : zipBlob(files.map(f => ({ name: zName(f.name), data: f.bytes })));
    await saveFile(files.length === 1 ? files[0].name : zipName + '.zip', blob);
  }
  return out;
}
const safeFile = s => String(s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
const tplCustomer = o => [o.lvumg, o.contact ? `(${[o.contactPos, o.contact].filter(Boolean).join(' ')})` : ''].filter(Boolean).join(' ');

// ───────── Табеля для замовника ─────────
function monthDays(m) { return Number(monthEnd(m).slice(8)); }
/** Години в табелі перебування: 1, 15, 16 і останнє число місяця — 8 (дні заїзду/виїзду півмісяця), інші — 11. */
const tabHours = d => { const n = Number(d.slice(8)); return [1, 15, 16, monthDays(d.slice(0, 7))].includes(n) ? 8 : 11; };
async function genObjDocsLocal(docs) {
  const o = docs.object || {}, from = docs.from, to = docs.to, m = from.slice(0, 7);
  const all1 = []; for (let d = from; d <= to; d = addDays(d, 1)) all1.push(d);
  const inM = all1.filter(d => d.slice(0, 7) === m);
  const md = monthDays(m), heads = { h29: md >= 29 ? 29 : '', h30: md >= 30 ? 30 : '', h31: md >= 31 ? 31 : '' };
  const travel = d => (docs.travelFirst && d === from) || (docs.travelLast && d === to);
  const base = {
    year: from.slice(0, 4), orderNo: docs.orderNo || '____', orderDate: docs.orderDate ? uaDate(docs.orderDate) : '__.__.______',
    from: uaDate(from), to: uaDate(to), month: monthName(m), customer: tplCustomer(o), customerSign: [o.contactPos, o.contact].filter(Boolean).join(' '),
    objectShort: o.short || '', objectName: o.name || o.short || '', soOrder: o.soOrder || '__________', soSubOrder: o.soSubOrder || '__________', ...heads
  };
  const ws = docs.workers.map((w, i) => {
    const p = get('Персонал', w.id) || {};
    const rank = String(p.rank || '').trim() || ((String(w.posada || '').match(/(\d)\s*р(\.|озр)/) || [])[1] || '');
    const pos = String(w.posada || '').replace(/,?\s*\d\s*розряд.*/, '').trim();
    const tabNo = /^\d+$/.test(String(w.tabNo || '')) ? Number(w.tabNo) : (w.tabNo || '');
    // табель перебування — у годинах: бригада працює півмісяцями (1–15 і 16–кінець), тож 1, 15, 16 і останнє число місяця — 8 год, решта днів — 11 год
    const marks = {}; inM.forEach(d => { marks['d' + Number(d.slice(8))] = tabHours(d); });
    return { n: i + 1, tabNo, pib: tabPibUp(w.pib), posada: pos, rank: rank ? Number(rank) : '', posadaFull: pos + (rank ? ' ' + rank + ' розряд' : ''),
      from: uaDate(from), to: uaDate(to), days: all1.length, pay: docs.rate ? num(docs.rate) * all1.length : '', bonus: '', ...marks, daysM: inM.length };
  });
  const tabelW = ws.map(w => ({ ...w, days: w.daysM, hours: inM.reduce((h, d) => h + tabHours(d), 0) }));
  const car = docs.car;
  const cars = car ? [(() => {
    const c = { n: 1, kind: 'Автомобіль', name: car.name || '', plate: car.plate || '', sapNo: /^\d+$/.test(String(car.sapNo || '')) ? Number(car.sapNo) : (car.sapNo || '') };
    // реєстр машин: дні на обʼєкті — «Н» (в наявності), дні перебазування — «П»; машино-години — у підсумку
    let tot = 0; inM.forEach(d => { if (travel(d)) c['d' + Number(d.slice(8))] = 'П'; else { c['d' + Number(d.slice(8))] = 'Н'; tot += num(docs.hours); } });
    c.total = tot; return c;
  })()] : [];
  const tag = `${o.short || ''} ${uaDate(from)}-${uaDate(to)}`;
  const files = [];
  const mk = async (code, name, data) => { const t = await tplBytes(code); files.push({ name: safeFile(name + ' ' + tag) + '.' + t.ext, bytes: await fillTemplate(t.buf, t.ext, data), mime: mimeOfExt(t.ext) }); };
  await mk('cust_report', 'Звіт про відрядження', { ...base, w: ws, payTotal: docs.rate ? ws.reduce((s, w) => s + num(w.pay), 0) : '' });
  await mk('cust_tabel', 'Табель перебування', { ...base, w: tabelW });
  await mk('cust_mach', 'Табель машин і механізмів', { ...base, cars });
  const saved = await deliverFiles(files, ['Звіти для замовника', m, o.short || 'Без обʼєкта'], 'Табеля для замовника ' + tag, docs.download !== false && !docs.email);
  const ml = await mailGenerated(saved, docs.email, 'Табеля для замовника — ' + (o.short || '') + ' ' + uaDate(from) + '–' + uaDate(to));
  const row = await save('ЗвітиЗамовнику', { taskId: docs.taskId, objectId: o.id, brigade: docs.brigade, dateFrom: from, dateTo: to, workers: JSON.stringify(docs.workers.map(w => w.id)), email: docs.email || '', files: JSON.stringify(saved), authorId: ME.personId || '', sentAt: Date.now() });
  return { ok: true, row, local: true, ...ml };
}
const tabPibUp = s => { const w = String(s || '').trim().split(/\s+/); return w.length ? [w[0].toUpperCase(), ...w.slice(1)].join(' ') : ''; };

// ───────── Списання ПММ ─────────
/** Повна назва пального для документів. */
const FUEL_FULL = { 'ДП': 'дизельне паливо', 'А-95': 'бензин А-95' };
async function genPmmLocal(pmm) {
  const o = pmm.object || {}, m = pmm.from.slice(0, 7), files = [], gensOut = [];
  for (const g of pmm.gens) {
    const refuel = num2(arr(g.refuels).reduce((s, r) => s + num(r.liters), 0)), used = num2(g.used), end = num2(num(g.start) + refuel - used);
    const hours = num2(arr(g.rows).reduce((s, r) => s + num(r.hours), 0));
    const data = {
      year: pmm.docDate.slice(0, 4), docNo: uaDate(pmm.docDate).slice(0, 5), docDateWords: xDateWordsUA(pmm.docDate), genName: g.name || '', invNo: g.invNo || '', serialNo: g.serialNo || '', fuelFull: FUEL_FULL[g.fuel || 'ДП'] || g.fuel || '',
      norm: g.normText || '', normOrderNo: g.normOrderNo || '________', normOrderDate: g.normOrderDate ? uaDate(g.normOrderDate) : '__.__.______', orderNo: pmm.orderNo || '___', orderDate: pmm.orderDate ? uaDate(pmm.orderDate) : '______________', fuel: g.fuel || 'ДП',
      objectName: o.name || o.short || '', objectShort: o.short || '', soOrder: o.soOrder || '__________', soSubOrder: o.soSubOrder || '__________',
      from: uaDate(pmm.from), to: uaDate(pmm.to), usedText: tplComma1(used), usedWords: litersWords(used), mvo: pmm.mvo || '', customerResp: pmm.mvo || '', leader: pmm.leader || '',
      hoursTotal: hours, start: num2(g.start), used, refuel, end: Math.abs(end) < 0.005 ? 0 : end,
      ref: arr(g.refuels).map((r, i) => ({ n: i + 1, date: uaDate(r.date), liters: num2(r.liters), oil: '', person: pmm.leaderShort || '' })),
      use: arr(g.rows).map((r, i) => ({ n: i + 1, date: uaDate(r.date), place: o.short || '', hours: num2(r.hours), liters: num2(r.used), oil: '', person: pmm.leaderShort || '' }))
    };
    const tag = safeFile(`${o.short || ''} ${g.name || ''} ${uaDate(pmm.from)}-${uaDate(pmm.to)}`);
    const a = await tplBytes('pmm_act'); files.push({ name: 'Акт списання ПММ ' + tag + '.' + a.ext, bytes: await fillTemplate(a.buf, a.ext, data), mime: mimeOfExt(a.ext) });
    const s = await tplBytes('pmm_sheet'); files.push({ name: 'Відомість ПММ ' + tag + '.' + s.ext, bytes: await fillTemplate(s.buf, s.ext, data), mime: mimeOfExt(s.ext) });
    gensOut.push({ id: g.id, name: g.name, start: num2(g.start), end: data.end });
  }
  const saved = await deliverFiles(files, ['Списання ПММ', m, o.short || 'Без обʼєкта'], 'Списання ПММ ' + safeFile(`${o.short || ''} ${uaDate(pmm.from)}-${uaDate(pmm.to)}`), pmm.download !== false && !pmm.email);
  const ml = await mailGenerated(saved, pmm.email, 'Списання ПММ — ' + (o.short || '') + ' ' + uaDate(pmm.from) + '–' + uaDate(pmm.to));
  const row = await save('СписанняПММ', { taskId: pmm.taskId, objectId: o.id, dateFrom: pmm.from, dateTo: pmm.to, gens: JSON.stringify(gensOut), email: pmm.email || '', files: JSON.stringify(saved), authorId: ME.personId || '', sentAt: Date.now() });
  return { ok: true, row, local: true, ...ml };
}

// ───────── Списання матеріалів ─────────
async function genMatLocal(mat) {
  const o = mat.object || {}, m = mat.from.slice(0, 7);
  const nm = String(mat.recipient || ''), pos = nm && mat.recipientSign ? String(mat.recipientSign).replace(/\s{2,}.*$/, '').trim() : '';
  const name = pos && nm.startsWith(pos) ? nm.slice(pos.length).trim() : nm;
  const data = {
    docDateWords: xDateWordsUA(mat.docDate), recipient: nm, recipientPos: pos, recipientName: name, recipientGen: mat.recipientGen || '',
    objectName: o.name || o.short || '', objectShort: o.short || '', film: tplComma(mat.film, 3), dev: tplComma(mat.dev, 3), fix: tplComma(mat.fix, 3),
    icpToro: o.icp || o.soSubOrder || '', from: uaDate(mat.from), to: uaDate(mat.to)
  };
  const tag = safeFile(`${o.short || ''} ${uaDate(mat.from)}-${uaDate(mat.to)}`), files = [];
  const f = await tplBytes('mat_film'); files.push({ name: 'Вимога рентгенплівка ' + tag + '.' + f.ext, bytes: await fillTemplate(f.buf, f.ext, data), mime: mimeOfExt(f.ext) });
  if (num(mat.dev) > 0 || num(mat.fix) > 0) { const c = await tplBytes('mat_chem'); files.push({ name: 'Вимога реактиви ' + tag + '.' + c.ext, bytes: await fillTemplate(c.buf, c.ext, data), mime: mimeOfExt(c.ext) }); }
  const saved = await deliverFiles(files, ['Вимоги на матеріали', m, o.short || 'Без обʼєкта'], 'Вимоги на матеріали ' + tag, mat.download !== false && !mat.email);
  const ml = await mailGenerated(saved, mat.email, 'Вимоги на матеріали — ' + (o.short || '') + ' ' + uaDate(mat.from) + '–' + uaDate(mat.to));
  const row = await save('ВимогиМатеріалів', { taskId: mat.taskId, objectId: o.id, dateFrom: mat.from, dateTo: mat.to, film: mat.film, dev: mat.dev, fix: mat.fix, email: mat.email || '', files: JSON.stringify(saved), authorId: ME.personId || '', sentAt: Date.now() });
  return { ok: true, row, local: true, ...ml };
}

// ───────── СЗ на пересувний характер робіт і відомість на проживання ─────────
const UA_MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
/** Вихідні дні періоду текстом: «5; 6; 12 грудня 2026 року, 2 січня 2027 року.» */
function weekendsText(from, to) {
  const g = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dow = new Date(d + 'T12:00:00').getDay(); if (dow !== 0 && dow !== 6) continue;
    const k = d.slice(0, 7); let x = g.find(y => y.k === k); if (!x) g.push(x = { k, days: [] }); x.days.push(Number(d.slice(8)));
  }
  return g.length ? g.map(x => x.days.map(n => String(n).padStart(2, '0')).join('; ') + ' ' + UA_MONTHS_GEN[Number(x.k.slice(5)) - 1] + ' ' + x.k.slice(0, 4) + ' року').join(', ') : 'немає';
}
async function genShiftLocal(sh) {
  const from = sh.from, to = sh.to, m = from.slice(0, 7), nights = Math.max(1, daysBetween(from, to)), price = num(sh.price);
  const objs = arr(sh.objects), lead = staff().find(p => p.role === 'керівник');
  const uniq = xs => [...new Set(xs.filter(Boolean))];
  const join = xs => uniq(xs).join('; ');
  // відстані й час у дорозі — лише для одного обʼєкта: першого обʼєкта вахти, для якого вони вказані
  const o1 = objs.find(o => o.distBase || o.distObj || o.travelTime) || objs[0] || {};
  const dLong = d => d.slice(8) + ' ' + UA_MONTHS_GEN[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4) + ' року';
  const base = {
    chiefTo: setting('chiefTo', 'Олександру НАУМОВУ'), chiefName: setting('chiefName', 'Олександр НАУМОВ'),
    agreeBuh: setting('agreeBuh', 'Людмила ПОГРЕБНА'), agreeEcon: setting('agreeEcon', 'Тетяна ДУБІНА'),
    fromLong: dLong(from), toLong: dLong(to), car: sh.car || '____________________', baseFull: setting('baseFull', 'с. Юрівка Фастівський район Київська область'),
    distObjText: (sh.distObj || o1.distObj) ? (sh.distObj || o1.distObj) + ' км' : '____ км',
    memoNo: sh.memoNo || '7500СЛ-' + from.slice(2, 4) + '-______', memoDate: sh.memoDate ? uaDate(sh.memoDate) : '__.__.____',
    orderNo: sh.orderNo || '________', orderDate: sh.orderDate ? uaDate(sh.orderDate) : '__.__.____',
    requestText: sh.request ? ' згідно заявки на проведення НК № ' + sh.request : '', requestText2: sh.request ? ' Заявка на проведення НК № ' + sh.request + '.' : '',
    objectsText: join(objs.map(o => o.name || o.short)), from: uaDate(from), to: uaDate(to), weekends: weekendsText(from, to),
    carText: sh.car ? 'службовим автомобілем ' + sh.car : '____________________', base: sh.base || setting('baseName', 'с. Юрівка'),
    distText: (sh.distBase || o1.distBase) ? (sh.distBase || o1.distBase) + ' км' : '____ км',
    travelText: sh.travelTime || o1.travelTime || '____',
    contacts: uniq(objs.map(o => [o.contactPos, o.contact].filter(Boolean).join(' '))).join(' та ') || '____________________',
    leader: lead ? nameSur(lead.pib) : '', nights, nightsWord: plural(nights, 'доба', 'доби', 'діб'), price
  };
  const tabNo = v => /^\d+$/.test(String(v || '')) ? Number(v) : (v || '');
  const w = arr(sh.workers).map((x, i) => ({
    n: i + 1, tabNo: tabNo(x.tabNo), pib: tabPibUp(x.pib), posada: (x.posada || '') + (x.driver && sh.car ? ', ' + sh.car : ''),
    from: uaDate(from), to: uaDate(to), period: uaDate(from) + '-' + uaDate(to), nights, price, sum: price * nights
  }));
  const tag = `Б${sh.brigade} ${uaDate(from)}-${uaDate(to)}`;
  const files = [];
  const mk = async (code, name, data) => { const t = await tplBytes(code); files.push({ name: safeFile(name + ' ' + tag) + '.' + t.ext, bytes: await fillTemplate(t.buf, t.ext, data), mime: mimeOfExt(t.ext) }); };
  await mk('shift_sz', 'СЗ пересувний', { ...base, w });
  await mk('shift_lodg', 'Відомість проживання', { ...base, w: w.map(x => ({ ...x, posada: x.posada.replace(/, .*$/, '') })), total: w.reduce((s, x) => s + x.sum, 0) });
  const saved = await deliverFiles(files, ['Сформовані документи', m], 'СЗ і відомість ' + tag, sh.download !== false && !sh.email);
  const ml = await mailGenerated(saved, sh.email, 'СЗ на пересувний і відомість на проживання — ' + brName(sh.brigade) + ' ' + uaDate(from) + '–' + uaDate(to));
  const byName = n => (saved.find(f => f.name.startsWith(n)) || {}).url || '';
  const row = await save('ДокументиВахт', { brigade: sh.brigade, dateFrom: from, dateTo: to, taskIds: JSON.stringify(sh.taskIds || []), workers: JSON.stringify(arr(sh.workers).map(x => x.id)), price, email: sh.email || '',
    szUrl: byName('СЗ'), vidUrl: byName('Відомість'), files: JSON.stringify(saved), authorId: ME.personId || '', sentAt: Date.now() });
  return { ok: true, row, local: true, ...ml };
}

/** Виклик із srvApi: документи формуються в браузері за шаблонами, а сервер лише зберігає файли й надсилає листи. */
async function genLocal(action, body) {
  try {
    if (action === 'genobjdocs') return await genObjDocsLocal(body.docs);
    if (action === 'genpmm') return await genPmmLocal(body.pmm);
    if (action === 'genmat') return await genMatLocal(body.mat);
    if (action === 'genshift') return await genShiftLocal(body.shift);
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
  return { ok: false, error: 'Невідома дія' };
}
/** Документи формуються в браузері: email не обовʼязковий (без нього файли лише завантажуються). */
const docsLocal = () => typeof isSrv === 'function' && isSrv();
/** Пояснення під кнопкою формування: де будуть файли. */
const docsWhere = (folder, from) => docsLocal()
  ? `«⬇ Сформувати й завантажити» — файли завантажаться на цей пристрій; «✉ Сформувати й надіслати» — файли прийдуть листом на вказаний email. В обох випадках копія зберігається в порталі (тека «${esc(folder)} / ${esc(String(from).slice(0, 7))}»), посилання зʼявляться тут. Шаблони можна змінити: <a href="#/templates">Налаштування → Шаблони документів</a>.`
  : `Файли збережуться на Google Диску в папці «${esc(folder)} / ${esc(String(from).slice(0, 7))}» і прийдуть листом на вказаний email.`;

// ───────── відкрити збережений файл ─────────
/** «⬇ Сформувати й завантажити»: та сама форма, але без листа — лише файли на пристрій. */
ACTS.docdl = (d, el) => {
  const f = el.closest('form'); if (!f) return;
  const m = f.querySelector('input[name="_mode"]'); if (m) m.value = 'download';
  f.requestSubmit(); // дані форми зчитуються одразу під час submit
  if (m) m.value = 'mail'; // звичайна кнопка «Надіслати» знову надсилає листом
};
ROUTES.gfile = key => {
  key = decodeURIComponent(key || '');
  setTimeout(() => ACTS.gfiledl({ k: key }), 0);
  return page('Файл', card(esc(key.split('/').pop()), `<p class="small">Файл завантажується на пристрій…</p><button type="button" class="btn small" data-act="gfiledl" data-k="${esc(key)}">⬇ Завантажити ще раз</button>`), '#/home');
};
ACTS.gfiledl = async d => {
  try {
    if (!navigator.onLine) { const hit = await IDB.get('files', d.k); if (!hit) return toast('Потрібен інтернет'); return saveFile(hit.name, new Blob([b64ToBytes(hit.data)], { type: hit.mime })); }
    const f = await srvKeyFetch(d.k);
    await saveFile(f.name, new Blob([f.buf], { type: f.mime }));
  } catch (e) { toast('Не вдалося: ' + e.message); }
};

// ───────── екран «Шаблони документів» ─────────
ROUTES.templates = () => {
  if (!isLead()) return denied();
  const groups = [...new Set(TPL_STD.map(s => s.group))];
  let h = `<div class="note">Документи формуються за цими шаблонами. Щоб змінити шаблон: <b>⬇ Завантажити</b> → змініть файл у Word або Excel (тексти, підписи, посади, оформлення) → <b>⬆ Замінити</b>. Поля в подвійних фігурних дужках, напр. <code>{{objectName}}</code>, портал заповнює сам — не видаляйте їх. Рядок таблиці з <code>{{#w.pib}}</code> повторюється для кожного працівника.</div>`;
  groups.forEach(g => {
    h += card(g, TPL_STD.filter(s => s.group === g).map(s => {
      const own = tplOwn(s.code);
      return `<div class="item"><b>${esc(s.title)}</b> <span class="small mute">· ${s.ext}</span>
        <div class="small ${own ? 'ok' : 'mute'}">${own ? `Власний шаблон: ${esc(own.fileName || '')} · ${esc(fmtDT(own.updatedAt))}` : 'Стандартний шаблон'}</div>
        <details class="small mute"><summary>Поля</summary>${esc(s.fields)}</details>
        <div class="row gap wrap">
          ${s.gen ? `<a class="btn small primary" href="${s.gen}">📄 Сформувати</a>` : ''}
          <button type="button" class="btn small ghost" data-act="tpldl" data-code="${s.code}">⬇ Завантажити</button>
          <label class="btn small primary upl">⬆ Замінити<input type="file" accept=".${s.ext}" data-tplup="${s.code}"></label>
          ${own ? `<button type="button" class="btn small ghost" data-act="tplreset" data-code="${s.code}">↺ Повернути стандартний</button>` : ''}
        </div></div>`;
    }).join(''));
  });
  const custom = all(TPL_T).filter(r => !r.code && r.fileKey).sort((a, b) => String(a.kind).localeCompare(String(b.kind), 'uk') || String(a.title).localeCompare(String(b.title), 'uk'));
  h += card('Акти, протоколи та інші документи', (custom.length ? custom.map(r => `<div class="item"><b>${esc(r.title)}</b> <span class="small mute">· ${esc(r.kind || '')} · ${esc(r.ext || '')}</span>
      ${r.note ? `<div class="small">${esc(r.note)}</div>` : ''}<div class="small mute">${esc(r.fileName || '')} · ${esc(fmtDT(r.updatedAt))}</div>
      <div class="row gap wrap">
        <a class="btn small primary" href="#/tplgen/${esc(r.id)}">📄 Сформувати</a>
        <button type="button" class="btn small ghost" data-act="tpldlown" data-id="${esc(r.id)}">⬇ Завантажити</button>
        <label class="btn small ghost upl">⬆ Замінити<input type="file" accept=".docx,.xlsx" data-tplupown="${esc(r.id)}"></label>
        <button type="button" class="btn small ghost" data-act="tpldel" data-id="${esc(r.id)}">Видалити</button>
      </div></div>`).join('') : '<p class="small mute">Власних шаблонів ще немає.</p>') +
    `<details class="small mute"><summary>Поля для власних шаблонів</summary>${esc(TPL_COMMON_FIELDS)}</details>` +
    form('tpladd', '', `<div class="grid2">${fInp('Назва шаблону', 'title', '', { req: true, ph: 'напр. Акт виконаних робіт з НК' })}${fSel('Вид', 'kind', TPL_KINDS, 'Акт')}</div>` +
      fInp('Примітка', 'note', '', { ph: 'для чого цей шаблон' }) +
      `<label class="f"><span>Файл шаблону (Word .docx або Excel .xlsx) *</span><input type="file" name="file" accept=".docx,.xlsx"></label>`, { submit: '⬆ Додати шаблон' }));
  return page('Шаблони документів', h, '#/settings');
};
async function tplReadInput(inp) {
  const f = inp.files && inp.files[0];
  if (!f) throw new Error('виберіть файл');
  const ext = (f.name.match(/\.(docx|xlsx)$/i) || [])[1];
  if (!ext) throw new Error('потрібен файл .docx або .xlsx');
  if (f.size > 15 * 1024 * 1024) throw new Error('файл завеликий (понад 15 МБ)');
  return { name: f.name, ext: ext.toLowerCase(), bytes: new Uint8Array(await f.arrayBuffer()) };
}
async function tplStore(f, row) {
  if (MODE !== 'live' || !isSrv()) throw new Error('шаблони зберігаються лише на робочому порталі');
  if (!navigator.onLine) throw new Error('потрібен інтернет');
  // перевірка: файл має відкриватися
  if (f.ext === 'xlsx') { await loadExcel(); await new ExcelJS.Workbook().xlsx.load(f.bytes.buffer); } else { await loadZip(); const z = await JSZip.loadAsync(f.bytes); if (!z.file('word/document.xml')) throw new Error('це не документ Word (.docx)'); }
  const key = await srvPutGen(['Шаблони документів'], f.name, f.bytes, mimeOfExt(f.ext));
  return save(TPL_T, { ...row, fileKey: key, fileName: f.name, ext: f.ext, by: ME.name || ME.email });
}
document.addEventListener('change', async e => {
  const std = e.target.closest && e.target.closest('input[data-tplup]');
  const own = e.target.closest && e.target.closest('input[data-tplupown]');
  if (!std && !own) return;
  try {
    const f = await tplReadInput(e.target);
    if (std) {
      const s = tplStd(std.dataset.tplup);
      if (f.ext !== s.ext) throw new Error(`для цього шаблону потрібен файл .${s.ext}`);
      await tplStore(f, { ...(tplOwn(s.code) || {}), code: s.code, title: s.title, kind: s.group });
    } else {
      const r = get(TPL_T, own.dataset.tplupown); if (!r) throw new Error('шаблон не знайдено');
      await tplStore(f, r);
    }
    toast('Шаблон збережено'); render();
  } catch (err) { toast('Не вдалося: ' + err.message); }
  e.target.value = '';
});
FORMS.tpladd = async d => {
  if (!need(d, [['title', 'назва']])) return;
  try {
    const f = await tplReadInput(document.querySelector('form[data-form="tpladd"] input[type=file]'));
    await tplStore(f, { code: '', title: d.title, kind: d.kind || 'Акт', note: d.note || '' });
    UI.dirty = false; toast('Шаблон додано'); render();
  } catch (e) { toast('Не вдалося: ' + e.message); }
};
ACTS.tpldl = async d => {
  try { const t = await tplBytes(d.code), s = tplStd(d.code); await saveFile((t.own ? t.own.fileName : 'Шаблон — ' + s.title + '.' + s.ext), new Blob([t.buf], { type: mimeOfExt(t.ext) })); }
  catch (e) { toast('Не вдалося: ' + e.message); }
};
ACTS.tpldlown = async d => { const r = get(TPL_T, d.id); if (r) ACTS.gfiledl({ k: r.fileKey }); };
ACTS.tplreset = async d => {
  if (!await ask('Повернути стандартний шаблон? Ваш шаблон перестане використовуватись (файл лишиться в сховищі).', 'Повернути')) return;
  for (const r of all(TPL_T).filter(x => x.code === d.code)) await remove(TPL_T, r.id);
  toast('Використовується стандартний шаблон'); render();
};
ACTS.tpldel = async d => {
  const r = get(TPL_T, d.id); if (!r) return;
  if (!await ask(`Видалити шаблон «${r.title}»?`, 'Видалити')) return;
  await remove(TPL_T, r.id); render();
};

// ───────── формування документа за власним шаблоном ─────────
function tplTaskData(t) {
  const o = taskObj(t) || {}, from = t.dateFrom, to = t.dateTo || t.dateFrom;
  const b = brigadeOf(t.month || ym(from), t.brigade) || {};
  const ids = brigadeMembers(b);
  const so = splitOrder(periodOrder(t));
  const car = b.carId ? get('Авто', b.carId) : null;
  const resp = objResp(o) || {};
  const contactPos = o.contactPos || resp.posada || '';
  return {
    today: uaDate(today()), todayWords: xDateWordsUA(today()), year: today().slice(0, 4),
    objectName: o.name || o.short || '', objectShort: o.short || '', customer: tplCustomer({ ...o, lvumg: lvumgFull(o.lvumg), contactPos }), customerSign: [contactPos, o.contact].filter(Boolean).join(' '),
    contact: o.contact || '', contactPos, soOrder: o.soOrder || '', soSubOrder: o.soSubOrder || '', icp: o.icp || '',
    from: uaDate(from), to: uaDate(to), period: `з ${uaDate(from)} по ${uaDate(to)}`, brigade: brName(t.brigade),
    leader: b.leaderId ? nameSur(personName(b.leaderId)) : '', methods: arr(t.methods).join(', ') || String(t.methods || ''), workType: t.workType || '',
    diameters: arr(t.diameters).join(', ') || String(t.diameters || ''), requestNo: t.requestNo || '', orderNo: so.no || '', orderDate: so.date ? uaDate(so.date) : '',
    car: car ? [car.name, car.plate].filter(Boolean).join(' ') : '', lab: setting('labName', 'ВЛНК'), headPosition: setting('headPosition', 'Начальник ВЛНК'), headName: setting('headName', ''),
    w: ids.map((id, i) => { const p = get('Персонал', id) || {}; return { n: i + 1, pib: p.pib || '', short: shortName(p.pib || ''), posada: p.posada || '', tabNo: p.tabNo || '' }; })
  };
}
ROUTES.tplgen = id => {
  if (!isLead()) return denied();
  const r = get(TPL_T, id); if (!r) return notFound();
  const tasks = all('Завдання').slice().sort((a, b) => String(b.dateFrom).localeCompare(String(a.dateFrom))).slice(0, 300);
  const opts = tasks.map(t => [t.id, `${uaDate(t.dateFrom)} – ${uaDate(t.dateTo || t.dateFrom)} · ${(taskObj(t) || {}).short || '—'} · ${brName(t.brigade)}`]);
  const made = all(TPL_GEN_T).filter(x => x.tplId === id).sort((a, b) => num(b.sentAt) - num(a.sentAt)).slice(0, 20);
  let h = card(`${esc(r.kind || '')}: ${esc(r.title)}`, form('tplgen', id,
    fSel('Завдання (обʼєкт і період)', 'taskId', opts, (UI.draft.tplgen || {}).taskId || (opts[0] || [])[0]) +
    '<p class="small mute">Поля шаблону заповнюються даними обʼєкта, завдання і бригади. Файл завантажиться на пристрій і збережеться в порталі.</p>', { submit: '📄 Сформувати' }));
  if (made.length) h += card('Сформовані раніше', made.map(x => `<div class="item">${esc(fmtDT(x.sentAt))} · ${esc(objShort(x.objectId))} · <a href="${esc(genLink(x.fileKey))}">${esc(x.fileName)}</a></div>`).join(''));
  return page('Документ за шаблоном', h, '#/templates');
};
FORMS.tplgen = async (d, id) => {
  const r = get(TPL_T, id), t = get('Завдання', d.taskId);
  if (!r || !t) return toast('Виберіть завдання');
  UI.draft.tplgen = { taskId: d.taskId };
  try {
    toast('Формую документ…');
    const hit = await IDB.get('files', r.fileKey);
    const buf = hit ? b64ToBytes(hit.data).buffer : (await srvKeyFetch(r.fileKey)).buf;
    const data = tplTaskData(t), o = taskObj(t) || {};
    const bytes = await fillTemplate(buf, r.ext, data);
    const name = safeFile(`${r.title} ${o.short || ''} ${uaDate(t.dateFrom)}`) + '.' + r.ext;
    const [f] = await deliverFiles([{ name, bytes, mime: mimeOfExt(r.ext) }], ['Документи за шаблонами', o.short || 'Без обʼєкта'], name);
    await save(TPL_GEN_T, { tplId: id, title: r.title, kind: r.kind, taskId: t.id, objectId: o.id, fileKey: f.key, fileName: name, authorId: ME.personId || '', sentAt: Date.now() });
    toast('Документ сформовано: ' + name); render();
  } catch (e) { toast('Не вдалося: ' + e.message); }
};

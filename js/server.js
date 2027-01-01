/* НК ВЛНК — звʼязок із сервером порталу: Google Apps Script на vlnkogts@gmail.com (адреса …/exec — gsApi у config.js).
   Вхід: працівники — через Google (Gmail) або кодом на пошту, відповідальні від замовника — через Microsoft 365 (@tsoua.com).
   Також: архів протоколів одним ZIP. */
'use strict';

/** Логіка сервера НК ВЛНК (права, файли, пошта, push). У config.js — backend: 'gs' (стара назва 'cf' теж приймається). */
const isSrv = () => ['gs', 'cf'].includes(LS.get('backend') || CFG.backend || 'gas');
const isGs = () => isSrv() && !!CFG.gsApi;
async function gsPost(body, timeoutMs = 120000) {
  if (!CFG.gsApi) return { ok: false, error: 'Не вказано адресу сервера (gsApi у config.js)' };
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    // text/plain — «простий» запит без попередньої перевірки CORS (так Apps Script приймає запити з github.io)
    const r = await fetch(CFG.gsApi, { method: 'POST', redirect: 'follow', signal: ctl.signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, token: LS.get('token') || '' }) });
    return await r.json().catch(() => ({ ok: false, error: 'Сервер повернув помилку ' + r.status }));
  } finally { clearTimeout(tm); }
}
/** Адреса порталу (для повернення після входу Google / Microsoft). */
const appBase = () => location.origin + location.pathname.replace(/[^/]*$/, '');
const rand64 = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** Налаштування входу з сервера (Client ID Google і Microsoft, вхід кодом). */
async function srvConfig(force) {
  const c = LS.json('cfCfg');
  if (c && !force && navigator.onLine === false) return c;
  try {
    const j = await gsPost({ action: 'config' }, 30000);
    if (j.ok) { LS.set('cfCfg', JSON.stringify(j)); return j; }
  } catch (e) { /* офлайн — беремо збережене */ }
  return c || {};
}

// ───────── вхід ─────────
async function googleLogin() {
  const c = await srvConfig(true);
  if (!c.googleClientId) throw new Error('Вхід через Google ще не налаштовано на сервері (GOOGLE_CLIENT_ID)');
  const st = { prov: 'google', state: rand64(16), nonce: rand64(16), hash: location.hash || '', at: Date.now() };
  LS.set('cfAuth', JSON.stringify(st));
  const q = new URLSearchParams({ client_id: c.googleClientId, redirect_uri: appBase(), response_type: 'id_token', scope: 'openid email profile', nonce: st.nonce, state: st.state, prompt: 'select_account' });
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
}
const msBase = c => 'https://login.microsoftonline.com/' + encodeURIComponent(c.msTenant) + '/oauth2/v2.0';
async function msLogin() {
  const c = await srvConfig(true);
  if (!c.msTenant || !c.msClientId) throw new Error('Вхід через Microsoft ще не налаштовано на сервері');
  const v = rand64(48);
  const ch = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  const st = { prov: 'microsoft', state: rand64(16), nonce: rand64(16), v, hash: location.hash || '', at: Date.now() };
  LS.set('cfAuth', JSON.stringify(st));
  const q = new URLSearchParams({ client_id: c.msClientId, response_type: 'code', redirect_uri: appBase(), response_mode: 'query', scope: 'openid profile email User.Read', state: st.state, nonce: st.nonce, code_challenge: ch, code_challenge_method: 'S256', prompt: 'select_account' });
  location.assign(msBase(c) + '/authorize?' + q);
}
/** Повернення зі сторінки входу Google / Microsoft. Повертає дані для doLogin або null. */
async function loginRedirect() {
  const hq = new URLSearchParams(location.hash.replace(/^#/, ''));
  const qq = new URLSearchParams(location.search);
  const isG = hq.has('id_token') || (hq.has('error') && hq.has('state'));
  const isM = qq.has('code') || (qq.has('error') && qq.has('state'));
  if (!isG && !isM) return null;
  const st = LS.json('cfAuth') || {};
  LS.set('cfAuth', null);
  history.replaceState(null, '', location.pathname + (st.hash && !/id_token|state=/.test(st.hash) ? st.hash : ''));
  const p = isG ? hq : qq;
  if (p.get('error')) throw new Error(p.get('error_description') || (p.get('error') === 'access_denied' ? 'вхід скасовано' : p.get('error')));
  if (!st.state || p.get('state') !== st.state || Date.now() - st.at > 15 * 60e3) throw new Error('вхід не підтверджено (застарілий запит) — спробуйте ще раз');
  if (isG) return { provider: 'google', idToken: p.get('id_token'), nonce: st.nonce };
  const c = await srvConfig();
  const r = await fetch(msBase(c) + '/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.msClientId, grant_type: 'authorization_code', code: p.get('code'), redirect_uri: appBase(), code_verifier: st.v, scope: 'openid profile email User.Read' })
  });
  const j = await r.json().catch(() => ({}));
  if (j.access_token) return { provider: 'microsoft', accessToken: j.access_token, nonce: st.nonce };
  if (!j.id_token) throw new Error(j.error_description ? String(j.error_description).split('\r')[0] : 'Microsoft не підтвердив вхід');
  return { provider: 'microsoft', idToken: j.id_token, nonce: st.nonce };
}

function srvShowLogin(reauth) {
  const L = $('#login');
  L.innerHTML = `<div class="login">
    <img class="login-logo" src="icons/logo.png" alt="НК ВЛНК">
    <h1>${esc(APP_NAME)}</h1>
    <p class="mute">Контроль завдань лабораторії неруйнівного контролю</p>
    ${reauth ? '<p class="warn">Сесія завершилась. Увійдіть знову — незбережені дані залишаться в черзі.</p>' : ''}
    <button class="btn primary wide" id="glogin">Увійти через Google</button>
    <p class="small mute">Для працівників ВЛНК — ваша адреса Gmail.</p>
    <div id="msbox"><button class="btn wide" id="mslogin">Увійти через Microsoft</button>
    <p class="small mute">Для відповідальних від замовника — корпоративна адреса @tsoua.com.</p></div>
    <div id="codebox" hidden><button class="btn wide" id="codelogin">Увійти за кодом на пошту</button>
    <p class="small mute">Для відповідальних від замовника — код прийде на корпоративну адресу.</p>
    <p class="small mute" style="margin-top:14px"><a href="privacy.html" target="_blank" rel="noopener">Політика конфіденційності</a></p>
    <div id="codeform" hidden class="stack"><input id="codeemail" type="email" inputmode="email" autocomplete="email" placeholder="name@tsoua.com">
      <button class="btn small" id="codesend">Отримати код</button>
      <input id="codenum" inputmode="numeric" maxlength="6" placeholder="код з листа" hidden><button class="btn small primary" id="codeok" hidden>Увійти</button></div></div>
    ${reauth ? '' : '<button class="btn ghost wide" id="demo">Переглянути демо без підключення</button>'}
    <p class="mute small">Увійти можуть лише люди, чию адресу керівник вказав у картці на порталі. Версія ${VER} · працює без інтернету після першого входу</p>
  </div>`;
  const go = fn => () => { if (!navigator.onLine) return toast('Для входу потрібен інтернет'); fn().catch(e => toast(e.message)); };
  $('#glogin').onclick = go(googleLogin);
  $('#mslogin').onclick = go(msLogin);
  srvConfig().then(c => {
    if (!c.msClientId) { const b = $('#msbox'); if (b) b.hidden = true; }
    if (c.codeLogin) { const b = $('#codebox'); if (b) b.hidden = false; }
  });
  const cl = $('#codelogin'); if (cl) cl.onclick = () => { $('#codeform').hidden = false; cl.hidden = true; $('#codeemail').focus(); };
  const cs = $('#codesend'); if (cs) cs.onclick = go(async () => {
    const email = String($('#codeemail').value || '').trim().toLowerCase();
    if (!/@/.test(email)) return toast('Вкажіть адресу');
    const r = await gsPost({ action: 'requestcode', email }, 60000);
    toast(r.ok ? (r.msg || 'Код надіслано') : r.error);
    if (r.ok) { $('#codenum').hidden = false; $('#codeok').hidden = false; $('#codenum').focus(); }
  });
  const co = $('#codeok'); if (co) co.onclick = go(async () => doLogin({ action: 'verifycode', email: String($('#codeemail').value || '').trim().toLowerCase(), code: $('#codenum').value }));
  const dm = $('#demo'); if (dm) dm.onclick = startDemo;
}

// ───────── запити до сервера ─────────
const srvPost = (body, timeoutMs = 90000) => gsPost(body, Math.max(timeoutMs, 120000));
const SRV_UP = ['upload', 'uploadproto', 'uploaddoc', 'uploadcert', 'uploadcalib', 'uploadpass', 'uploadeqphoto'];
const srvPut = (params, bytes, mime) => gsPost({ ...params, mime: mime || params.mime || '', data: bytesToB64(bytes) }, 300000);
/** Файл із сервера як {name, mime, data(base64), bytes, fileId}. */
async function srvGetFile(t, id, slot, ver) {
  const j = await gsPost({ action: 'getfile', table: t, id, slot: slot || 'file', ...(ver ? { ver } : {}) }, 300000);
  if (!j.ok) return j;
  return { ok: true, bytes: b64ToBytes(j.data).buffer, data: j.data, name: j.name || 'Файл', mime: j.mime || 'application/octet-stream', fileId: j.fileId || '' };
}

/** Усі дії сервера. Синхронізація читається сторінками. */
async function srvApi(body, timeoutMs) {
  const a = body.action;
  try {
    if (a === 'sync') {
      let res = await srvPost(body, timeoutMs);
      if (!res.ok) return res;
      const out = { ...res, data: res.data || {} };
      for (let i = 0; res.more && i < 200; i++) {
        res = await srvPost({ action: 'sync', since: res.serverTime, changes: [] }, timeoutMs);
        if (!res.ok) return res;
        Object.entries(res.data || {}).forEach(([t, rows]) => { out.data[t] = (out.data[t] || []).concat(rows); });
        out.serverTime = res.serverTime;
      }
      out.more = false;
      return out;
    }
    if (SRV_UP.includes(a)) {
      const bytes = b64ToBytes(body.data || '');
      return await srvPut({ action: a, id: a === 'upload' ? body.taskId : body.id, ...(a === 'upload' ? { taskId: body.taskId } : {}), name: body.name || '', mime: body.mime || '', ...(body.by ? { by: body.by } : {}) }, bytes, body.mime);
    }
    if (a === 'getfile') { const f = await srvGetFile(body.table, body.id, body.slot, body.ver); delete f.bytes; return f; }
    if (a === 'getorder') { const f = await srvGetFile('Завдання', body.taskId, 'order'); delete f.bytes; return f; }
    if ((a === 'genobjdocs' || a === 'genpmm' || a === 'genmat' || a === 'genshift') && typeof genLocal === 'function') return await genLocal(a, body); // формування документів у браузері за шаблонами
    return await srvPost(body, timeoutMs);
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'Час очікування вичерпано' : String(e.message || e) };
  }
}

// ───────── ZIP (без стиснення: PDF і фото вже стиснені) ─────────
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipBlob(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(h.buffer, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((s, x) => s + x.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}
const zName = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || '_';
const csvCell = v => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';

// ───────── архів протоколів (керівник) ─────────
ROUTES.archive = () => {
  if (!isLead()) return denied();
  const d = UI.draft.archive || { from: today().slice(0, 4) + '-01-01', to: today(), obj: '', vers: false };
  const ps = archiveRows(d);
  const objs = [...new Set(all('Протоколи').map(p => p.objectId).filter(Boolean))].map(id => get('Обʼєкти', id)).filter(Boolean).sort((a, b) => String(a.short || a.name).localeCompare(String(b.short || b.name), 'uk'));
  let h = card('Що вивантажити', form('archive', '',
    `<div class="row gap wrap">${fInp('З дати', 'from', d.from, { type: 'date' })}${fInp('По дату', 'to', d.to, { type: 'date' })}</div>` +
    `<label class="f"><span>Обʼєкт</span><select name="obj"><option value="">Усі обʼєкти</option>${objs.map(o => `<option value="${esc(o.id)}"${d.obj === o.id ? ' selected' : ''}>${esc(o.short || o.name)}</option>`).join('')}</select></label>` +
    fChk('Разом із попередніми версіями протоколів', 'vers', d.vers) +
    `<p class="small">Протоколів з файлами за вибраний період: <b>${ps.length}</b>${d.vers ? `, разом з версіями файлів: <b>${ps.reduce((s, p) => s + 1 + arr(p.versions).filter(v => v.fileId).length, 0)}</b>` : ''}.</p>` +
    `<p class="small mute">Буде завантажено один ZIP-файл: теки «обʼєкт / рік», у них протоколи PDF, і таблиця-опис «Опис протоколів.csv» (відкривається в Excel). Великий архів формується кілька хвилин — не закривайте сторінку.</p>` +
    `<pre class="small" id="arclog" style="white-space:pre-wrap;max-height:200px;overflow:auto"></pre>`,
    { submit: '⬇ Завантажити архів' }));
  return page('Архів протоколів', h, '#/settings');
};
function archiveRows(d) {
  return all('Протоколи').filter(p => (p.fileId || String(p.file || '').startsWith('data:')) && (!d.obj || p.objectId === d.obj) &&
    (!d.from || String(p.date || '') >= d.from) && (!d.to || String(p.date || '') <= d.to))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.number || '').localeCompare(String(b.number || ''), 'uk', { numeric: true }));
}
FORMS.archive = async d => {
  d.vers = !!d.vers; UI.draft.archive = d;
  const ps = archiveRows(d);
  if (!ps.length) return toast('За цей період протоколів з файлами немає');
  if (MODE !== 'demo' && !navigator.onLine) return toast('Потрібен інтернет');
  const el = $('#arclog'); const log = t => { if (el) { el.textContent += t + '\n'; el.scrollTop = el.scrollHeight; } };
  const files = [], used = new Set(), rows = [['Дата', 'Номер', 'Метод', 'Обʼєкт', 'Версія', 'Файл в архіві', 'Примітка', 'Вніс']];
  const uniq = n => { let x = n, i = 2; while (used.has(x)) x = n.replace(/(\.[^./]+)?$/, m => ' (' + (i++) + ')' + m); used.add(x); return x; };
  const fetchOne = async (p, ver) => {
    if (!ver && String(p.file || '').startsWith('data:')) return { name: p.fileName, data: b64ToBytes(p.file.split(',')[1]) };
    const hit = !ver && p.fileId ? await IDB.get('files', p.fileId) : null;
    if (hit) return { name: hit.name, data: b64ToBytes(hit.data) };
    if (isSrv() && MODE === 'live') { const f = await srvGetFile('Протоколи', p.id, 'file', ver); if (!f.ok) throw new Error(f.error); return { name: f.name, data: new Uint8Array(f.bytes) }; }
    const res = await api({ action: 'getfile', table: 'Протоколи', id: p.id, ...(ver ? { ver } : {}) }, 120000);
    if (!res.ok) throw new Error(res.error);
    return { name: res.name, data: b64ToBytes(res.data) };
  };
  let n = 0, bad = 0;
  for (const p of ps) {
    const o = get('Обʼєкти', p.objectId) || {};
    const dir = zName(o.short || o.name || 'Без обʼєкта') + '/' + (String(p.date || '').slice(0, 4) || 'без дати') + '/';
    const vers = d.vers ? arr(p.versions).filter(v => v.fileId) : [];
    for (const v of [...vers.map(x => x.v), null]) {
      try {
        const f = await fetchOne(p, v);
        const base = zName((p.number ? '№ ' + p.number + ' — ' : '') + (p.method || 'НК') + ' — ' + (p.date || '')) + (v ? ' — версія ' + v : '');
        const ext = (String(f.name || '').match(/\.[A-Za-z0-9]{2,5}$/) || ['.pdf'])[0];
        const name = uniq(dir + base + ext);
        files.push({ name, data: f.data });
        rows.push([uaDate(p.date), p.number || '', p.method || '', o.short || o.name || '', v ? 'версія ' + v : 'чинна', name, p.note || '', p.enteredBy || p.updatedBy || '']);
        n++;
        if (n % 10 === 0) log('Завантажено файлів: ' + n);
      } catch (e) { bad++; log('Не вдалося: ' + (p.number || p.id) + (v ? ' (версія ' + v + ')' : '') + ' — ' + e.message); }
    }
  }
  const csv = '\ufeff' + rows.map(r => r.map(csvCell).join(';')).join('\r\n');
  files.push({ name: 'Опис протоколів.csv', data: new TextEncoder().encode(csv) });
  const blob = zipBlob(files);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Архів протоколів ВЛНК ' + (d.from || '') + ' – ' + (d.to || '') + '.zip';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  log(`Готово: файлів ${n}${bad ? ', не вдалося ' + bad : ''}, розмір ${(blob.size / 1048576).toFixed(1)} МБ.`);
  toast('Архів сформовано: ' + n + ' файлів');
};

/* НК ВЛНК — Налаштування → «Пошта»: листи з порталу через поштовий сервіс Brevo (керівник).
   Ключ API зберігається лише на сервері порталу (Google Apps Script) і назад у портал не повертається. */
'use strict';

ROUTES.mailcfg = () => {
  if (!isLead()) return denied();
  if (MODE !== 'live') return page('Пошта', card('Пошта', '<p class="small mute">У демо-режимі листи не надсилаються.</p>'), '#/settings');
  const c = UI.mailcfg;
  if (!c) { setTimeout(() => ACTS.mailcfgload(), 0); return page('Пошта', card('Пошта', '<p class="small mute">Завантаження налаштувань…</p>'), '#/settings'); }
  const me = (get('Персонал', ME.personId) || {}).email || ME.email;
  let h = card('Стан', kv([
    ['Листи з порталу', c.configured ? '<span class="ok">налаштовано</span>' : '<span class="warn">не налаштовано</span>'],
    ['Відправник', c.from ? esc((c.fromName ? c.fromName + ' ' : '') + '<' + c.from + '>') : (c.via ? esc(c.via) : '—')],
    ['Ключ API', c.hasKey ? 'збережено на сервері' : '—']
  ]) + (c.configured ? `<div class="row gap wrap" style="align-items:flex-end"><label class="f" style="flex:1;min-width:220px"><span>Тестовий лист на адресу</span><input id="mailtestto" type="text" inputmode="email" value="${esc(me)}"></label><button type="button" class="btn small ghost" data-act="mailtest">✉ Надіслати тестовий лист</button></div>` : ''));
  h += card('Що надсилається', `<ul class="small">
    <li>«Табеля для замовника», «Списання ПММ», «Списання матеріалів» — на вказаний у формі email (вкладенням);</li>
    <li>повторне надсилання вже сформованих документів;</li>
    <li>наказ, протокол НК, документ (НД / інструкція), сертифікат — «собі на пошту»;</li>
    <li>паспорт, свідоцтво про калібрування, акт приймання-передачі обладнання;</li>
    <li>запрошення новій людині (Доступ → «Надіслати запрошення»).</li></ul>
    <p class="small mute">Файли додаються вкладенням і посиланням (діє 7 днів).</p>`);
  h += card('Налаштування Brevo', `<ol class="small">
      <li>Зареєструйтесь на <b>brevo.com</b> (безкоштовний план — до 300 листів на добу).</li>
      <li>Brevo → «Senders, domains & dedicated IPs» → «Senders» → «Add a sender»: вкажіть адресу, з якої йтимуть листи (напр. вашу Gmail), і підтвердіть її кодом з листа.</li>
      <li>Brevo → «SMTP & API» → вкладка «API keys» → «Generate a new API key» → скопіюйте ключ (починається з <code>xkeysib-</code>).</li>
      <li>Вставте ключ і адресу відправника нижче та натисніть «Зберегти», потім — «Надіслати тестовий лист».</li>
    </ol>
    <p class="small mute">Листи з адреси Gmail через сторонній сервіс інколи потрапляють у «Спам» — попросіть отримувачів позначити перший лист як «Не спам». Найнадійніше — власний домен, підтверджений у Brevo.</p>` +
    form('mailcfg', '', `${fInp('Ключ API Brevo', 'key', '', { ph: c.hasKey ? 'збережено — залиште порожнім, щоб не змінювати' : 'xkeysib-…', type: 'password' })}
      <div class="grid2">${fInp('Адреса відправника (підтверджена в Brevo)', 'from', c.from || '', { ph: 'name@gmail.com' })}${fInp('Імʼя відправника', 'fromName', c.fromName || '', { ph: 'НК ВЛНК' })}</div>`, { submit: 'Зберегти' }) +
    (c.fromEnv ? '<p class="small mute">Ключ задано у властивостях скрипта сервера (BREVO_KEY) — він має перевагу над введеним тут.</p>' : ''));
  return page('Пошта', h, '#/settings');
};
ACTS.mailcfgload = async () => {
  const r = await api({ action: 'mailcfg' }, 30000).catch(e => ({ ok: false, error: e.message }));
  if (!r.ok) { toast('Не вдалося: ' + (r.error === 'Невідома дія' ? 'оновіть сервер порталу' : r.error)); UI.mailcfg = { configured: false }; }
  else UI.mailcfg = r;
  render();
};
FORMS.mailcfg = async d => {
  if (!navigator.onLine) return toast('Потрібен інтернет');
  const key = String(d.key || '').trim();
  if (key && !/^xkeysib-[\w-]{20,}$/.test(key)) return toast('Ключ API Brevo має починатися з «xkeysib-»');
  const r = await api({ action: 'mailcfg', set: true, key, from: d.from, fromName: d.fromName }, 30000).catch(e => ({ ok: false, error: e.message }));
  if (!r.ok) return toast('Не вдалося: ' + r.error);
  UI.mailcfg = r; UI.dirty = false; toast(r.configured ? 'Збережено. Надішліть тестовий лист' : 'Збережено'); render();
};
ACTS.mailtest = async () => {
  toast('Надсилаю…');
  const to = String(($('#mailtestto') || {}).value || '').trim();
  if (to && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) return toast('Вкажіть коректний email');
  const r = await api({ action: 'mailtest', email: to }, 60000).catch(e => ({ ok: false, error: e.message }));
  toast(r.ok ? 'Тестовий лист надіслано на ' + r.to : 'Не надіслано: ' + r.error);
};

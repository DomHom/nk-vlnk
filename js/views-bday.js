/* Портал ВЛНК — дні народження працівників: привітання на головній, «Найближчі дні народження»,
   нагадування керівнику за 3 дні, особисте привітання імениннику. Рік і вік не показуються.
   Push-сповіщення о 8:00 надсилає сервер (gs/Code.gs → birthdaysDaily). */
'use strict';

const BDAY_SOON = 14; // днів наперед у картці «Найближчі дні народження»
/** Наступна дата дня народження (YYYY-MM-DD) не раніше дати from; 29.02 у невисокосний рік — 28.02. */
function bdayNext(p, from) {
  const b = String(p.birthDate || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(b)) return '';
  const y0 = +from.slice(0, 4);
  for (const y of [y0, y0 + 1]) {
    let md = b.slice(5);
    if (md === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) md = '02-28';
    const d = y + '-' + md;
    if (d >= from) return d;
  }
  return '';
}
const bdayPeople = () => staff().filter(p => p.birthDate && !truthy(p.hideBirthday));
const bdayDM = d => { const [, m, dd] = d.split('-'); return `${+dd} ${['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'][+m - 1]}`; };
/** [{p, date, days}] — дні народження від сьогодні на n днів уперед. */
function bdayList(n = BDAY_SOON) {
  const t = today(), end = addDays(t, n);
  return bdayPeople().map(p => { const date = bdayNext(p, t); return { p, date, days: date ? daysBetween(t, date) : 999 }; })
    .filter(x => x.date && x.date <= end).sort((a, b) => a.date.localeCompare(b.date) || String(a.p.pib).localeCompare(String(b.p.pib), 'uk'));
}
const bdayName = p => { const w = String(p.pib || '').trim().split(/\s+/); return w.slice(0, 2).join(' ') || p.pib; };

/** Картки для головної сторінки. */
function bdayHome() {
  if (isVisitor()) return '';
  const L = bdayList(), td = L.filter(x => x.days === 0), soon = L.filter(x => x.days > 0);
  let h = '';
  td.forEach(x => {
    h += x.p.id === ME.personId
      ? `<div class="note bday"><div class="bday-ico">🎂</div><div><b>З днем народження, ${esc(bdayName(x.p))}!</b><div class="small">Колектив ВЛНК щиро вітає вас і бажає здоровʼя, щастя й успіхів!</div></div></div>`
      : `<div class="note bday"><div class="bday-ico">🎂</div><div><b>Сьогодні день народження у ${esc(bdayName(x.p))}</b><div class="small">${esc(x.p.posada || '')}${x.p.phone ? ` · <a href="tel:${esc(x.p.phone)}">📞 зателефонувати</a>` : ''} — привітайте колегу!</div></div></div>`;
  });
  // нагадування керівнику: за 3 дні (і ближче)
  if (isLead()) soon.filter(x => x.days <= 3).forEach(x => {
    h += `<div class="note"><b>🎁 Через ${x.days} ${x.days === 1 ? 'день' : 'дні'} (${bdayDM(x.date)}) день народження у ${esc(bdayName(x.p))}</b><div class="small mute">Нагадування керівнику — встигніть організувати привітання.</div></div>`;
  });
  if (soon.length) h += card('🎂 Найближчі дні народження', `<div class="list">${soon.map(x => `<div class="item row between"><span>${esc(shortName(x.p.pib))}</span><span class="small ${x.days <= 3 ? 'warn' : 'mute'}">${bdayDM(x.date)}${x.days === 1 ? ' · завтра' : ' · через ' + x.days + ' дн.'}</span></div>`).join('')}</div>`);
  return h;
}
/** Особисте привітання імениннику — на весь екран, один раз за день. */
function bdaySplash() {
  if (isVisitor() || !ME.personId) return;
  const p = get('Персонал', ME.personId); if (!p || !p.birthDate || bdayNext(p, today()) !== today()) return;
  const k = 'bdaySeen:' + today(); if (LS.get(k)) return; LS.set(k, '1');
  const el = document.createElement('div'); el.className = 'bday-splash';
  const bits = Array.from({ length: 40 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i % 10) * 0.18}s;background:${['#0f766e', '#f59e0b', '#ef4444', '#3b82f6', '#a855f7'][i % 5]}"></i>`).join('');
  el.innerHTML = `<div class="bday-conf">${bits}</div><div class="bday-card"><div style="font-size:56px">🎂</div><h2>З днем народження!</h2><p><b>${esc(bdayName(p))}</b>, колектив ВЛНК щиро вітає вас!</p><p>Бажаємо міцного здоровʼя, щастя, добра, миру та успіхів у роботі.</p><button type="button" class="btn primary">Дякую!</button></div>`;
  el.addEventListener('click', e => { if (e.target.closest('button') || e.target === el) el.remove(); });
  document.body.appendChild(el);
}

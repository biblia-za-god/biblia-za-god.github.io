import { BOOKS, PLAN } from '../data/index.js';
import { NEWS, LATEST, unseen } from '../data/news.js';
import { onlineUrl, onlineEnd, ONLINE_PAGE } from '../data/online.js';
import { state, save, isDone, setDone, onSaveError } from './store.js';
import * as P from './plan.js';
import { loadBook, loadTimes, downloadAll, offlineCount } from './offline.js';
import { sortNames, guessChapters, initAudio, hasAudio, bookAudio, audioStats, getAudio, saveAudio, deleteAudio, Recording } from './audio.js';
import { makeBackup, readBackup } from './backup.js';
import { openZip, guessBookOf } from './archive.js';
import { Player, supported, russianVoices, onVoices } from './speech.js';

const $ = s => document.querySelector(s);
const view = $('#view'), playerBar = $('#player'), sheet = $('#sheet'), root = document.documentElement;
const byId = Object.fromEntries(BOOKS.map(b => [b.id, b]));
const RATES = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const FONT = { min: 18, max: 40, step: 2 };
const tts = new Player(), rec = new Recording();
let player = tts;           // запись, если она есть для главы, иначе голос iPhone
tts.rate = rec.rate = state.settings.rate; tts.voice = state.settings.voice;

let reader = null;          // { book, ch, day } — открытая глава
let playAfterLoad = false;  // продолжить чтение вслух после перехода к главе
let offline = { have: 0, total: BOOKS.length, failed: false };

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  share: svg('<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/>'), plus: svg('<path d="M5 3.500h14a1.500 1.500 0 0 1 1.500 1.500v14a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 19V5A1.500 1.500 0 0 1 5 3.500zM12 8v8M8 12h8"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'), mark: svg('<path d="M7 4h10v16l-5-4-5 4z"/>'), moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.500z"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>'), check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  play: svg('<path class="fill" d="M8 5v14l11-7z"/>'), pause: svg('<path class="fill" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>'),
  back10: '<span class="sec">−10</span>', fwd10: '<span class="sec">+10</span>',
  prevV: svg('<path class="fill" d="M18 6v12l-9-6z"/><path d="M6.5 6v12"/>'), nextV: svg('<path class="fill" d="M6 6v12l9-6z"/><path d="M17.5 6v12"/>'),
};
const chapterTitle = (b, ch) => b.id === 'psa' ? `Псалом ${ch}` : b.chapters === 1 ? b.name : `${b.name} ${ch}`;
const chapterSpoken = (b, ch) => b.id === 'psa' ? `Псалом ${ch}. ` : b.chapters === 1 ? `${b.name}. ` : `${b.name}. Глава ${ch}. `;
const readHref = (id, ch, day) => `#/read/${id}/${ch}${day == null ? '' : '/' + day}`;

let toastTimer;
function toast(text, action) {
  const t = $('#toast');
  t.textContent = text;
  if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = action.run; t.append(b); }
  t.classList.add('show');
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => t.classList.remove('show'), 4000);
}
onSaveError.handler = () => toast('Не удалось сохранить: в Safari включён частный доступ или нет места');

// ---------- Экраны ----------
const today = () => state.start ? P.dayIndex(state.start, P.todayISO()) : null;

// ---------- Знакомство и установка ----------
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(navigator.userAgent);
let installPrompt = null; // Android и компьютер: браузер сам предлагает установку
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; const b = $('#install'); if (b) b.hidden = false; });
let lookInside = false; // человек решил попробовать без установки

function aboutScreen(first) {
  const ios = `<ol class="steps"><li>Нажмите <b>«Поделиться»</b> ${I.share} внизу или вверху экрана. Если значка нет, сначала нажмите «•••».</li>
    <li>Прокрутите список и выберите <b>«На экран “Домой”»</b> ${I.plus}</li><li>Нажмите <b>«Добавить»</b> и откройте приложение с новой иконки.</li></ol>
    <p class="note">Если ссылка открылась внутри Telegram, Instagram или другого приложения, сначала откройте её в Safari или Chrome.</p>`;
  const android = `<button class="btn primary wide" id="install" data-act="install"${installPrompt ? '' : ' hidden'}>Установить</button>
    <ol class="steps"><li>Откройте эту страницу в Chrome.</li><li>Нажмите меню <b>⋮</b> справа вверху.</li><li>Выберите <b>«Установить приложение»</b> или <b>«Добавить на главный экран»</b>.</li></ol>`;
  const part = (title, body, open) => `<details class="card"${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
  view.innerHTML = `<header class="top hero">${first ? '' : `<a class="link" href="#/settings">${I.back}Настройки</a>`}<img src="icons/icon-192.png" alt="" width="84" height="84"><h1>Библия за год</h1>
      <p class="lead">Читайте или слушайте понемногу каждый день. Бесплатно, без рекламы и регистрации.</p></header>
    ${first ? '<div class="stack"><a class="btn primary" href="#how" data-act="how">Поставить на телефон</a><button class="btn" data-act="lookInside">Открыть в браузере</button></div>' : ''}
    <div class="screens"><img src="about/today.jpg" alt="План на сегодня" width="390" height="844"><img src="about/read.jpg" alt="Чтение главы" width="390" height="844"></div>
    <ul class="points"><li>${I.check}<span><b>План на 365 дней.</b> Каждый день несколько глав, прочитанное отмечается.</span></li>
      <li>${I.check}<span><b>Читает живой голос.</b> Стих подсвечивается, есть таймер сна.</span></li>
      <li>${I.check}<span><b>Работает без интернета.</b> Весь текст Синодального перевода сохраняется на телефоне. Для чтеца нужна сеть.</span></li>
      <li>${I.check}<span><b>Крупный шрифт и тёмная тема.</b></span></li>
      <li>${I.check}<span><b>Ничего о вас не собирает.</b> Отметки и закладки остаются на вашем телефоне.</span></li></ul>
    <h2 id="how">Как поставить</h2><p>Магазин приложений не нужен, это займёт полминуты.</p>
    ${part('iPhone и iPad', ios, isIOS || !isAndroid)}${part(isIOS || isAndroid ? 'Android' : 'Android и компьютер', android, !isIOS)}
    ${first ? '<button class="btn wide" data-act="lookInside">Сначала посмотреть в браузере</button><p class="note">Отметки в браузере и в установленном приложении хранятся отдельно, поэтому план лучше начинать уже в приложении.</p>' : '<button class="btn primary wide" data-act="shareApp">Поделиться приложением</button>'}`;
  view.querySelectorAll('.screens img').forEach(i => { i.onerror = () => i.remove(); }); // без сети снимков нет
}
async function shareApp() {
  const url = location.origin + location.pathname, text = 'Библия за год: план на каждый день, можно читать и слушать. Бесплатно и без рекламы.';
  if (navigator.share) return navigator.share({ title: 'Библия за год', text, url }).catch(() => {});
  await navigator.clipboard.writeText(`${text}\n${url}`).then(() => toast('Ссылка скопирована'), () => toast(url));
}

// ---------- Что нового ----------
const newsList = list => list.map(n => `<h3>${P.shortDate(n.id.slice(0, 10))}</h3><ul class="points">${n.items.map(([t, d]) => `<li>${I.check}<span><b>${t}:</b> ${d}</span></li>`).join('')}</ul>`).join('');
function newsScreen() {
  view.innerHTML = `<header class="top"><a class="link" href="#/settings">${I.back}Настройки</a><h1>Что нового</h1></header>${newsList(NEWS)}`;
}
/** Один раз после обновления: подтверждение и список изменений. Новичкам показывать нечего */
function announceUpdate() {
  let clicked = false;
  try { clicked = sessionStorage.updated === '1'; delete sessionStorage.updated; } catch { /* хранилище закрыто */ }
  const old = state.start || state.last, list = old ? unseen(state.seen) : [];
  if (state.seen !== LATEST) { state.seen = LATEST; if (old) save(); }
  if (list.length) {
    sheet.innerHTML = `<h2 tabindex="-1" autofocus>${I.check}Приложение обновлено</h2>${newsList(list)}<button class="btn primary wide">Понятно</button>`;
    sheet.onclick = e => { if (e.target === sheet || e.target.closest('button')) sheet.close(); };
    sheet.showModal();
  } else if (clicked) toast('Приложение обновлено');
}

function startScreen() {
  if (!standalone && !lookInside) return aboutScreen(true);
  const iso = P.todayISO(), jan = `${+iso.slice(0, 4) + 1}-01-01`;
  view.innerHTML = `<header class="top"><h1>Библия за год</h1></header>
    <p class="lead">365 дней: каждый день Ветхий Завет и глава из Нового Завета или псалом. Когда начнём?</p>
    <div class="stack">
      <button class="btn primary" data-act="start" data-date="${iso}">Начать сегодня</button>
      <button class="btn" data-act="start" data-date="${jan}">С 1 января ${jan.slice(0, 4)}</button>
      <label class="row">Другая дата <input type="date" id="startDate" value="${iso}"></label>
    </div>
    <p class="note">Дату можно изменить в настройках.</p>`;
}

function dayScreen(asked) {
  if (!state.start) return startScreen();
  const now = today();
  const day = Math.min(Math.max(asked ?? now, 0), P.DAYS - 1);
  const date = P.addDays(state.start, day);
  const list = P.readings(day);
  const left = list.filter(r => !isDone(r.id, r.ch));
  const total = Object.keys(state.done).length;
  const missed = P.missedBefore(Math.min(now, P.DAYS), isDone);
  const isToday = day === now;
  const title = isToday ? 'Сегодня' : day === now - 1 ? 'Вчера' : day === now + 1 ? 'Завтра' : `День ${day + 1}`;

  let notice = '';
  if (asked == null && now < 0) notice = `<div class="card"><p>План начнётся ${P.longDate(state.start)}, через ${P.plural(-now, 'день', 'дня', 'дней')}. Читать можно уже сейчас.</p></div>`;
  else if (asked == null && total >= 1189) notice = `<div class="card"><p>Вся Библия прочитана. Начать новый круг можно в настройках.</p></div>`;
  else if (asked == null && missed) notice = `<div class="card"><p>${now >= P.DAYS ? 'Год закончился. Осталось' : 'Из прошлых дней осталось'} ${P.plural(missed, 'глава', 'главы', 'глав')}.</p>
      <div class="pair"><a class="btn" href="#/day/${P.firstUnfinished(isDone)}">Догнать</a>
      <button class="btn" data-act="shift">Сдвинуть план</button></div></div>`;

  view.innerHTML = `<header class="top"><p class="eyebrow">${P.longDate(date)}</p><h1>${title}</h1>
      <div class="daynav">${day > 0 ? `<a class="icon" href="#/day/${day - 1}" aria-label="Предыдущий день">${I.back}</a>` : '<span class="icon"></span>'}
      <span>День ${day + 1} из ${P.DAYS}</span>
      ${day < P.DAYS - 1 ? `<a class="icon" href="#/day/${day + 1}" aria-label="Следующий день">${I.next}</a>` : '<span class="icon"></span>'}</div>
      ${isToday || asked == null ? '' : '<a class="link" href="#/today">Вернуться к сегодня</a>'}</header>
    ${notice}
    <ul class="readings">${list.map(r => `<li class="${isDone(r.id, r.ch) ? 'done' : ''}">
      <button class="tick" role="checkbox" aria-checked="${isDone(r.id, r.ch)}" data-act="tick" data-id="${r.id}" data-ch="${r.ch}" aria-label="${chapterTitle(r.book, r.ch)}: прочитано">${I.check}</button>
      <a href="${readHref(r.id, r.ch, day)}">${chapterTitle(r.book, r.ch)}</a></li>`).join('')}</ul>
    ${left.length ? `<div class="pair"><a class="btn primary" href="${readHref(left[0].id, left[0].ch, day)}">Читать</a>
      <button class="btn primary" data-act="listen" data-href="${readHref(left[0].id, left[0].ch, day)}">${I.play}Слушать</button></div>
      <p class="note center">Весь день вслух занимает около ${P.minutes(day, state.settings.rate, state.settings.source === 'audio' ? 9.5 : 14)} мин</p>`
    : `<p class="lead center">День прочитан</p>`}
    <div class="progress"><div class="bar"><i style="width:${total / 1189 * 100}%"></i></div>
      <p>Прочитано ${total} из 1189 глав (${Math.floor(total / 1189 * 100)}%)</p></div>`;
}

function planScreen() {
  if (!state.start) return startScreen();
  const now = today();
  let month = '', html = '';
  PLAN.forEach((_, d) => {
    const iso = P.addDays(state.start, d), m = P.monthName(iso);
    if (m !== month) { html += `${month ? '</ul>' : ''}<h2 class="month">${m}</h2><ul class="days">`; month = m; }
    const done = P.dayDone(d, isDone);
    html += `<li><a href="#/day/${d}" class="${done ? 'done' : ''}${d === now ? ' now' : ''}"${d === now ? ' aria-current="date"' : ''}>
      <span class="date">${P.shortDate(iso)}</span><span class="what">${P.summary(d)}</span>${done ? `<span class="ok">${I.check}<span class="sr">прочитано</span></span>` : ''}</a></li>`;
  });
  view.innerHTML = `<header class="top"><h1>План</h1></header>${html}</ul>`;
  view.querySelector('.now')?.scrollIntoView({ block: 'center' });
}

function booksScreen() {
  const l = state.last;
  const group = t => `<h2>${t === 'ВЗ' ? 'Ветхий Завет' : 'Новый Завет'}</h2><ul class="books">${BOOKS.filter(b => b.testament === t).map(b => {
    let n = 0; for (let c = 1; c <= b.chapters; c++) n += isDone(b.id, c);
    return `<li><a href="#/book/${b.id}"><span>${b.name}</span><small>${n === b.chapters ? 'прочитано' : n ? `${n} / ${b.chapters}` : b.chapters}</small></a></li>`;
  }).join('')}</ul>`;
  view.innerHTML = `<header class="top"><h1>Библия</h1></header>
    ${l && byId[l.id] ? `<a class="btn primary wide" href="${readHref(l.id, l.ch, l.day)}">Продолжить: ${byId[l.id].short} ${l.ch}:${l.i + 1}</a>` : ''}
    <a class="link" href="#/marks">${I.mark}&nbsp;Закладки${Object.keys(state.bookmarks).length ? `: ${Object.keys(state.bookmarks).length}` : ''}</a>
    ${group('ВЗ')}${group('НЗ')}`;
}

// ---------- Закладки ----------
const verseRef = (id, ch, i) => `${byId[id].short} ${ch}:${i + 1}`;
const markKey = (id, ch, i) => `${id}.${ch}.${i + 1}`;
function setMark(id, ch, i, on) {
  if (on) state.bookmarks[markKey(id, ch, i)] = Date.now(); else delete state.bookmarks[markKey(id, ch, i)];
  save();
  if (reader?.book.id === id && reader.ch === ch) view.querySelector(`#text [data-i="${i}"]`)?.classList.toggle('bm', on);
}
async function marksScreen() {
  const list = Object.entries(state.bookmarks).sort((a, b) => b[1] - a[1]).map(([k]) => { const [id, ch, v] = k.split('.'); return { id, ch: +ch, i: v - 1 }; }).filter(m => byId[m.id]);
  view.innerHTML = `<header class="top"><a class="link" href="#/books">${I.back}Все книги</a><h1>Закладки</h1></header>
    ${list.length ? `<ul class="marks">${list.map(m => `<li><button data-act="openMark" data-id="${m.id}" data-ch="${m.ch}" data-i="${m.i}"><b>${verseRef(m.id, m.ch, m.i)}</b><span></span></button>
      <button class="icon" data-act="delMark" data-id="${m.id}" data-ch="${m.ch}" data-i="${m.i}" aria-label="Убрать закладку ${verseRef(m.id, m.ch, m.i)}">${I.close}</button></li>`).join('')}</ul>`
    : '<p>Пока нет. Откройте главу, нажмите на стих и удерживайте палец: появится меню с закладкой.</p>'}`;
  const spans = [...view.querySelectorAll('.marks span')];
  list.forEach((m, n) => loadBook(m.id).then(t => { spans[n].textContent = t[m.ch - 1]?.[m.i] ?? ''; }).catch(() => {}));
}

// Меню стиха: долгое нажатие (на компьютере — правая кнопка)
let held = false, holdTimer;
function verseMenu(p) {
  if (sheet.open) return;
  const { book, ch } = reader, i = +p.dataset.i, on = !!state.bookmarks[markKey(book.id, ch, i)];
  const text = `${player.verses[i]} (${verseRef(book.id, ch, i)})`;
  sheet.innerHTML = `<h2 tabindex="-1" autofocus>${verseRef(book.id, ch, i)}</h2><div class="stack"><button class="btn primary" value="mark">${I.mark}${on ? 'Убрать закладку' : 'Добавить закладку'}</button>
    <button class="btn" value="copy">Скопировать стих</button>${navigator.share ? '<button class="btn" value="share">Поделиться</button>' : ''}<button class="btn" value="">Отмена</button></div>`;
  sheet.onclick = async e => {
    if (held) { held = false; return; } // это палец отпустили после удержания
    const b = e.target.closest('button');
    if (!b && e.target !== sheet) return;
    sheet.close();
    if (b?.value === 'mark') { setMark(book.id, ch, i, !on); toast(on ? 'Закладка убрана' : 'Закладка добавлена'); }
    if (b?.value === 'copy') await navigator.clipboard.writeText(text).then(() => toast('Стих скопирован'), () => toast('Не удалось скопировать'));
    if (b?.value === 'share') await navigator.share({ text }).catch(() => {});
  };
  sheet.showModal();
}
let holdAt = null;
document.addEventListener('pointerdown', e => {
  held = false; clearTimeout(holdTimer);
  const p = e.isPrimary && e.button === 0 && e.target.closest('#text p');
  if (!p) return;
  holdAt = [e.clientX, e.clientY];
  holdTimer = setTimeout(() => { if (reader && p.isConnected) { held = true; verseMenu(p); } }, 500);
});
document.addEventListener('pointermove', e => { if (holdAt && Math.hypot(e.clientX - holdAt[0], e.clientY - holdAt[1]) > 10) clearTimeout(holdTimer); });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => clearTimeout(holdTimer));
addEventListener('scroll', () => clearTimeout(holdTimer), { passive: true });
document.addEventListener('contextmenu', e => { const p = reader && e.target.closest('#text p'); if (p) { e.preventDefault(); clearTimeout(holdTimer); verseMenu(p); } });

// ---------- Резервная копия ----------
async function saveBackup() {
  const date = P.todayISO(), file = new File([makeBackup(state, date)], `Библия за год, копия ${date}.txt`, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); }
    catch (e) { if (e.name !== 'AbortError') toast('Не удалось сохранить копию'); return; }
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  state.backup = date; save();
  if (location.hash.startsWith('#/settings')) { const y = scrollY; settingsScreen(); scrollTo(0, y); }
  toast('Копия сохранена');
}
async function restoreBackup(file) {
  const b = file.size < 5e6 ? readBackup(await file.text().catch(() => '')) : null;
  if (!b) return toast('Это не резервная копия приложения');
  const n = Object.keys(b.done).length, m = Object.keys(b.bookmarks).length;
  if (!confirm(`${b.date ? `Копия от ${P.shortDate(b.date).replace(/\.?$/, '.')}` : 'Копия.'} Прочитано глав: ${n}, закладок: ${m}. Восстановить? Нынешние отметки и закладки останутся, дата начала плана и настройки возьмутся из копии.`)) return;
  Object.assign(state.done, b.done);
  state.bookmarks = { ...b.bookmarks, ...state.bookmarks };
  Object.assign(state.settings, b.settings);
  if (b.start) state.start = b.start;
  if (b.last) state.last = b.last;
  save(); applySettings(); tts.setRate(state.settings.rate); rec.setRate(state.settings.rate);
  settingsScreen(); toast('Копия восстановлена');
}

// ---------- Таймер сна ----------
let sleep = null, sleepTimer; // 'chapter' — до конца главы, число — когда остановиться
const sleepLeft = () => `${Math.max(1, Math.ceil((sleep - Date.now()) / 60000))} мин`;
const sleepOptions = () => (typeof sleep === 'number' ? `<option value="keep" selected>Осталось ${sleepLeft()}</option>` : '') +
  [['', 'Выключен'], ['chapter', 'До конца главы'], [15, '15 минут'], [30, '30 минут'], [45, '45 минут'], [60, '1 час']].map(([v, t]) => `<option value="${v}"${v === (sleep ?? '') ? ' selected' : ''}>${t}</option>`).join('');
function setSleep(v) {
  if (v === 'keep') return;
  clearTimeout(sleepTimer);
  sleep = v === 'chapter' ? v : +v ? Date.now() + v * 60000 : null;
  if (+v) sleepTimer = setTimeout(checkSleep, v * 60000 + 100);
  showSleep();
}
function showSleep() {
  const pill = playerBar.querySelector('.sleep'), sel = $('#sleep');
  if (pill) { pill.hidden = !sleep; pill.lastChild.textContent = sleep === 'chapter' ? 'до конца главы' : sleep ? sleepLeft() : ''; }
  if (sel && sel !== document.activeElement) sel.innerHTML = sleepOptions();
}
/** Экран может быть заблокирован, поэтому время сверяем и по ходу звука, а не только таймером */
function checkSleep() {
  if (typeof sleep !== 'number' || Date.now() < sleep) return false;
  setSleep('');
  if (player.playing) { player.pause(); toast('Таймер сна остановил чтение'); }
  return true;
}

function bookScreen(b) {
  view.innerHTML = `<header class="top"><a class="link" href="#/books">${I.back}Все книги</a><h1>${b.name}</h1></header>
    <div class="grid">${Array.from({ length: b.chapters }, (_, i) => `<a href="${readHref(b.id, i + 1)}" class="${isDone(b.id, i + 1) ? 'done' : ''}${hasAudio(b.id, i + 1) ? ' rec' : ''}" aria-label="${i + 1}${isDone(b.id, i + 1) ? ', прочитано' : ''}${hasAudio(b.id, i + 1) ? ', есть запись' : ''}">${i + 1}</a>`).join('')}</div>
    ${bookAudio(b.id) ? '<h2>Своя запись</h2><div id="upload"></div>' : ''}`;
  if (bookAudio(b.id)) uploadIdle(b);
}
// Ручная загрузка: когда номера глав не видны из названий файлов
function filesScreen(b) {
  view.innerHTML = `<header class="top"><a class="link" href="#/import">${I.back}Загрузить записи</a><h1>${b.name}</h1></header><div id="upload"></div>`;
  uploadIdle(b);
}

// ---------- Загрузка своих записей ----------
const mb = n => n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} ГБ` : `${Math.max(1, Math.round(n / 1e6))} МБ`;
let busy = false;
function uploadIdle(b) {
  const n = bookAudio(b.id);
  $('#upload').innerHTML = `<p>${n ? `Записано глав: ${n} из ${b.chapters}. Они отмечены точкой.` : 'Добавьте MP3 этой книги, по одному файлу на главу. Файлы останутся только на этом устройстве.'}</p>
    <div class="pair"><label class="btn">${n ? 'Добавить ещё' : 'Выбрать файлы'}<input type="file" id="files" class="sr" multiple accept="audio/*,.mp3,.m4a,.aac,.wav" data-id="${b.id}"></label>
    ${n ? `<button class="btn danger" data-act="delBook" data-id="${b.id}">Удалить записи книги</button>` : ''}</div>`;
}
function uploadReview(b, picked) {
  const files = sortNames(picked), guess = guessChapters(files.map(f => f.name), b.chapters);
  const box = $('#upload');
  box.innerHTML = `<p>Проверьте, какой файл к какой главе относится.</p><ul class="map">${files.map((_, i) => `<li><span></span>
      <select aria-label="Глава"><option value="0">пропустить</option>${Array.from({ length: b.chapters }, (_, c) => `<option${guess[i] === c + 1 ? ' selected' : ''}>${c + 1}</option>`).join('')}</select></li>`).join('')}</ul>
    <div class="pair"><button class="btn primary" id="saveFiles">Сохранить</button><button class="btn" id="cancelFiles">Отмена</button></div>`;
  box.querySelectorAll('li span').forEach((el, i) => { el.textContent = files[i].name; });
  $('#cancelFiles').onclick = () => uploadIdle(b);
  $('#saveFiles').onclick = async () => {
    const jobs = [...box.querySelectorAll('select')].map((s, i) => [+s.value, files[i]]).filter(j => j[0]);
    if (!jobs.length) return toast('Укажите главу хотя бы для одного файла');
    if (new Set(jobs.map(j => j[0])).size < jobs.length) return toast('Одна глава выбрана для нескольких файлов');
    box.innerHTML = '<p role="status"></p>';
    busy = true;
    let n = 0;
    try {
      for (const [ch, f] of jobs) { box.firstChild.textContent = `Сохраняю ${n + 1} из ${jobs.length}. Не закрывайте приложение.`; await saveAudio(b.id, ch, f); n++; }
      toast(`Сохранено: ${P.plural(n, 'глава', 'главы', 'глав')}`);
    } catch (e) {
      toast(`Сохранено ${n} из ${jobs.length}. ${e?.name === 'QuotaExceededError' ? 'На устройстве не хватает места' : 'Не удалось записать файл'}`);
    }
    busy = false;
    if (box.isConnected) { if (location.hash === `#/book/${b.id}`) bookScreen(b); else location.hash = `#/book/${b.id}`; }
  };
}

function settingsScreen() {
  const s = state.settings, voices = russianVoices();
  const seg = (name, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button data-act="${name}" data-v="${v}" aria-pressed="${s[name] === v}">${t}</button>`).join('')}</div>`;
  view.innerHTML = `<header class="top"><h1>Настройки</h1></header>
    <section><h2>Текст</h2>
      <div class="row"><span>Размер шрифта</span><span class="stepper"><button data-act="font" data-d="-1" aria-label="Меньше">А−</button><output>${s.font}</output><button data-act="font" data-d="1" aria-label="Больше">А+</button></span></div>
      <p class="sample">В начале сотворил Бог небо и землю.</p>
      <h3>Тема</h3>${seg('theme', [['light', 'Пергамент'], ['dark', 'Тёмная']])}</section>
    <section><h2>Озвучка</h2>
      ${sourceButtons('Чтец')}
      <p class="note">Библию читают Александр Бондаренко и И. Прудовский, запись с сайта <a href="${ONLINE_PAGE}">predanie.ru</a>: нужен интернет, примерно 1 МБ за минуту. Без сети читает голос iPhone.</p>
      ${!supported ? '<p class="note">Этот браузер не поддерживает озвучку.</p>' : `
      <label class="row">Скорость <select id="rate">${RATES.map(r => `<option value="${r}"${r === s.rate ? ' selected' : ''}>${rateText(r)}</option>`).join('')}</select></label>
      ${voices.length ? `<label class="row">Голос <select id="voice"><option value="">Автоматически</option>${voices.map(() => '<option></option>').join('')}</select></label>` : '<p class="note">Русский голос не найден.</p>'}
      <button class="btn" data-act="testVoice">${I.play}Проверить голос</button>
      <p class="note">Голоса загружаются в iPhone: Настройки → Универсальный доступ → Устный контент → Голоса → Русский. Если звука нет, проверьте громкость и беззвучный режим. При блокировке экрана iPhone может остановить чтение.</p>`}</section>
    <section><h2>Резервная копия</h2><p>Отметки, закладки и настройки хранятся только на этом телефоне. Сохраните их в файл, чтобы не потерять при смене телефона или удалении приложения.</p>
      <div class="pair"><button class="btn" data-act="backup">Сохранить</button><label class="btn">Восстановить<input type="file" id="restore" class="sr" accept=".txt,.json,text/plain,application/json"></label></div>
      <p class="note">${state.backup ? `Последняя копия: ${P.shortDate(state.backup).replace(/\.?$/, '.')} ` : ''}Свои записи MP3 в копию не входят.</p></section>
    <section><h2>Свои записи</h2><p>${audioStats().count ? `${P.plural(audioStats().count, 'глава', 'главы', 'глав')}, ${mb(audioStats().bytes)}.` : 'Пока нет.'}</p>
      <p class="note">Нужны, только если хотите слушать чтеца без интернета: скачайте главы на телефон и добавьте сюда.</p>
      <a class="btn" href="#/import">Загрузить записи</a>
      ${audioStats().count ? '<button class="btn danger" data-act="delAudio">Удалить все записи</button>' : ''}</section>
    <section><h2>План</h2>
      <label class="row">Первый день <input type="date" id="startDate" value="${state.start ?? ''}"></label>
      <button class="btn danger" data-act="reset">Сбросить отметки о прочтении</button></section>
    <section><h2>Работа без интернета</h2><p id="offline"></p>
      <button class="btn" data-act="download" id="dl" hidden>Докачать</button></section>
    <section><h2>О приложении</h2><div class="pair"><a class="btn" href="#/news">Что нового</a><a class="btn" href="#/about">Как поставить</a></div>
      <button class="btn wide gap" data-act="shareApp">Поделиться приложением</button><p class="note">Версия от ${P.shortDate(LATEST.slice(0, 10))}</p></section>
    <p class="note">Синодальный перевод, 66 канонических книг. Источник: <a href="https://github.com/bibleapi/bibleapi-bibles-json">bibleapi-bibles-json</a>. Слова в квадратных скобках стоят так в исходном издании.</p>`;
  // Имена голосов приходят от системы — вставляем как текст, не как HTML
  const sel = $('#voice');
  if (sel) voices.forEach((v, i) => { const o = sel.options[i + 1]; o.value = v.voiceURI; o.textContent = v.name; o.selected = v.voiceURI === s.voice; });
  showOffline();
}

const sourceButtons = name => `<div class="seg" role="group" aria-label="Кто читает">${[['audio', name], ['tts', 'Голос iPhone']].map(([v, t]) => `<button data-act="source" data-v="${v}" aria-pressed="${state.settings.source === v}">${t}</button>`).join('')}</div>`;

function showOffline() {
  const el = $('#offline'); if (!el) return;
  const full = offline.have >= offline.total;
  el.textContent = full ? 'Все книги сохранены, интернет не нужен.' : `Сохранено книг: ${offline.have} из ${offline.total}.${offline.failed ? ' Загрузка прервалась.' : ''}`;
  $('#dl').hidden = full || !offline.failed;
}

// ---------- Загрузка архивом ----------
function importScreen() {
  view.innerHTML = `<header class="top"><a class="link" href="#/settings">${I.back}Настройки</a><h1>Загрузить записи</h1></header><div id="import"></div>`;
  importIdle();
}
function importIdle() {
  $('#import').innerHTML = `<p>Выберите один или несколько архивов ZIP с главами. Распаковывать их не нужно: книгу и главы приложение определит само.</p>
    <label class="btn primary wide">Выбрать архивы<input type="file" id="zips" class="sr" multiple accept=".zip,application/zip,application/x-zip-compressed,audio/*,.mp3,.m4a"></label>
    <p class="note">Записи хранятся только на этом устройстве. После загрузки архив можно удалить из «Файлов».</p>
    <h2>Отдельные файлы</h2><p>Если в названиях файлов нет номеров глав, выберите книгу и укажите главы сами.</p>
    <select id="manualBook" aria-label="Книга"><option value="">Выбрать книгу</option>${BOOKS.map(b => `<option value="${b.id}">${b.name}</option>`).join('')}</select>`;
}
async function importPicked(picked) {
  const box = $('#import'), groups = new Map(), failed = [];
  box.innerHTML = '<p role="status">Читаю файлы…</p>';
  const add = (id, label, f) => { const k = id ?? '?' + label; if (!groups.has(k)) groups.set(k, { id, label, files: [] }); groups.get(k).files.push(f); };
  for (const f of picked) {
    if (!/\.zip$/i.test(f.name)) { add(guessBookOf(f.name), 'Отдельные файлы', f); continue; }
    try {
      const inside = await openZip(f);
      if (!inside.length) failed.push(`${f.name}: внутри нет аудиофайлов`);
      for (const x of inside) add(guessBookOf(x.path, f.name.replace(/\.zip$/i, '')), f.name, x);
    } catch (e) { failed.push(`${f.name}: ${e.message === 'encrypted' ? 'архив защищён паролем' : 'не удалось прочитать архив'}`); }
  }
  if (!box.isConnected) return;
  const list = [...groups.values()];
  const foreign = list.filter(g => g.id === 'none').reduce((n, g) => n + g.files.length, 0);
  importReview(box, list.filter(g => g.id !== 'none').map(g => ({ ...g, id: g.id ?? '' })), failed, foreign);
}
function importReview(box, groups, failed, foreign) {
  box.innerHTML = `<ul class="map"></ul><div class="msgs"></div><div class="pair">${groups.length ? '<button class="btn primary" id="saveZip">Сохранить</button>' : ''}<button class="btn" id="cancelZip">${groups.length ? 'Отмена' : 'Выбрать другие файлы'}</button></div>`;
  for (const m of [...failed, ...(foreign ? [`Пропущено файлов: ${foreign}. Это неканонические книги, их нет в приложении.`] : [])]) { const p = document.createElement('p'); p.textContent = m; box.querySelector('.msgs').append(p); }
  for (const g of groups) {
    const li = document.createElement('li'), info = document.createElement('span'), sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Книга');
    sel.innerHTML = `<option value="">пропустить</option>${BOOKS.map(b => `<option value="${b.id}">${b.name}</option>`).join('')}`;
    sel.value = g.id;
    const update = () => {
      g.id = sel.value; g.jobs = [];
      const b = byId[g.id];
      if (!b) { info.textContent = `${g.label}: ${P.plural(g.files.length, 'файл', 'файла', 'файлов')}. Выберите книгу`; return; }
      const files = sortNames(g.files), ch = guessChapters(files.map(f => f.name), b.chapters);
      g.jobs = files.map((f, i) => [ch[i], f]).filter(j => j[0]);
      info.textContent = g.jobs.length ? `Глав: ${g.jobs.length} из ${b.chapters}${bookAudio(b.id) ? '. Прежние записи этих глав заменятся' : ''}` : `${P.plural(files.length, 'файл', 'файла', 'файлов')}, но номера глав не понятны. Распакуйте архив и добавьте главы в разделе «Отдельные файлы»`;
    };
    sel.onchange = update; update();
    li.append(info, sel); box.querySelector('ul').append(li);
  }
  $('#cancelZip').onclick = importIdle;
  if (!groups.length) return;
  $('#saveZip').onclick = async () => {
    const jobs = groups.flatMap(g => g.jobs.map(([ch, f]) => [g.id, ch, f]));
    if (!jobs.length) return toast('Выберите книгу хотя бы для одного архива');
    if (new Set(jobs.map(j => j[0] + '.' + j[1])).size < jobs.length) return toast('Одна и та же книга выбрана дважды');
    box.innerHTML = '<p role="status"></p><div class="bar"><i></i></div>';
    busy = true;
    let n = 0, error = '';
    try {
      for (const [id, ch, f] of jobs) {
        box.firstChild.textContent = `${chapterTitle(byId[id], ch)}: сохраняю ${n + 1} из ${jobs.length}. Не закрывайте приложение.`;
        await saveAudio(id, ch, f); n++;
        box.querySelector('i').style.width = `${n / jobs.length * 100}%`;
      }
    } catch (e) { error = e?.name === 'QuotaExceededError' ? 'На устройстве не хватает места.' : 'Не удалось прочитать или записать файл.'; }
    busy = false;
    if (!box.isConnected) return toast(error || 'Записи сохранены');
    const ids = [...new Set(jobs.slice(0, n).map(j => j[0]))];
    box.innerHTML = `<p class="lead">Сохранено ${n} из ${P.plural(jobs.length, 'главы', 'глав', 'глав')}. ${error}</p>
      <ul class="books">${ids.map(id => `<li><a href="#/book/${id}"><span>${byId[id].name}</span><small>${bookAudio(id)} из ${byId[id].chapters}</small></a></li>`).join('')}</ul>
      <div class="pair"><button class="btn" id="moreZip">Загрузить ещё</button></div>`;
    $('#moreZip').onclick = importIdle;
  };
}

// ---------- Чтение ----------
let loadSeq = 0;
async function readScreen(book, ch, day) {
  const seq = ++loadSeq;
  player.pause();
  reader = null;
  view.innerHTML = '<p class="lead center">Загрузка…</p>';
  let text;
  try { text = await loadBook(book.id); }
  catch {
    if (seq !== loadSeq) return;
    playAfterLoad = false;
    view.innerHTML = `<header class="top"><a class="link" href="#/books">${I.back}Все книги</a><h1>${chapterTitle(book, ch)}</h1></header>
      <p class="lead">Эта книга ещё не сохранена, а сети нет. Подключитесь к интернету и попробуйте снова.</p><button class="btn" data-act="retry">Повторить</button>`;
    return;
  }
  // Своя запись → запись с сайта → голос телефона
  let record = null;
  if (state.settings.source === 'audio') {
    if (hasAudio(book.id, ch)) record = await getAudio(book.id, ch).catch(() => null);
    if (!record && navigator.onLine) record = onlineUrl(book.id, ch);
  }
  const marks = record ? await loadTimes(book.id, ch) : null;
  if (seq !== loadSeq) return;
  const verses = text[ch - 1];
  player = record ? rec : tts;
  reader = { book, ch, day };
  const l = state.last;
  const at = l && l.id === book.id && l.ch === ch ? Math.min(l.i, verses.length - 1) : 0;

  view.innerHTML = `<header class="readtop"><button class="icon" data-act="back" aria-label="Назад">${I.back}</button>
      <h1>${chapterTitle(book, ch)}</h1><button class="icon aa" data-act="aa" aria-label="Размер шрифта" aria-expanded="false">Аа</button></header>
    <div id="aa" hidden><span class="stepper"><button data-act="font" data-d="-1" aria-label="Меньше">А−</button><output>${state.settings.font}</output><button data-act="font" data-d="1" aria-label="Больше">А+</button></span>
      ${sourceButtons(hasAudio(book.id, ch) ? 'Моя запись' : 'Чтец')}
      <label class="row">Таймер сна <select id="sleep">${sleepOptions()}</select></label></div>
    <article id="text">${verses.map((t, i) => `<p data-i="${i}"${state.bookmarks[markKey(book.id, ch, i)] ? ' class="bm"' : ''}><sup>${i + 1}</sup>${t}</p>`).join('')}</article>
    <footer class="readend" id="readend"></footer>`;
  playerBar.hidden = false;
  document.body.classList.add('reading');
  if (record) {
    rec.load(verses, record, { index: at, time: at || l?.id === book.id && l.ch === ch ? l.t ?? 0 : 0, end: typeof record === 'string' ? onlineEnd(book.id, ch) : Infinity, marks });
    if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: chapterTitle(book, ch), artist: 'Библия', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  } else tts.load(verses, chapterSpoken(book, ch), at);
  renderReadEnd();
  if (at > 0) view.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'center' }); else scrollTo(0, 0);
  if (playAfterLoad) { playAfterLoad = false; player.play(); }
}

/** Соседняя глава: в плане — внутри дня, иначе — по порядку Библии */
function neighbour(step) {
  const { book, ch, day } = reader;
  if (day != null) {
    const list = P.readings(day), i = list.findIndex(r => r.id === book.id && r.ch === ch);
    if (i >= 0) return list[i + step] ?? null;
  }
  if (ch + step >= 1 && ch + step <= book.chapters) return { book, id: book.id, ch: ch + step };
  const b = BOOKS[BOOKS.indexOf(book) + step];
  return b ? { book: b, id: b.id, ch: step > 0 ? 1 : b.chapters } : null;
}

function renderReadEnd() {
  const { book, ch } = reader, done = isDone(book.id, ch), prev = neighbour(-1), next = neighbour(1);
  $('#readend').innerHTML = `<button class="btn ${done ? '' : 'primary'} wide" data-act="readDone">${done ? `${I.check}Прочитано. Снять отметку` : 'Отметить прочитанным'}</button>
    <div class="pair">${prev ? `<button class="btn" data-act="go" data-step="-1">${I.back}${prev.book.short} ${prev.ch}</button>` : ''}
    ${next ? `<button class="btn" data-act="go" data-step="1">${next.book.short} ${next.ch}${I.next}</button>` : reader.day != null ? '<a class="btn" href="#/today">К плану</a>' : ''}</div>
    ${player === rec && !hasAudio(book.id, ch) ? `<p class="note center">Читают А. Бондаренко и И. Прудовский, запись: <a href="${ONLINE_PAGE}">predanie.ru</a></p>` : ''}`;
}

function go(step) {
  const n = neighbour(step);
  if (n) location.replace(readHref(n.id, n.ch, reader.day));
  return !!n;
}

const rateText = r => String(r).replace('.', ',') + '×';
function renderPlayer() {
  if (!reader) return;
  const r = player === rec, mode = r ? 'rec' : 'tts';
  if (playerBar.dataset.mode !== mode) { playerBar.dataset.mode = mode; playerBar.innerHTML = `
    <button data-act="rate" class="rate" aria-label="Скорость"></button>
    <button data-act="prev" aria-label="${r ? 'Назад на 10 секунд' : 'Предыдущий стих'}">${r ? I.back10 : I.prevV}</button>
    <button data-act="play" class="main"></button>
    <button data-act="next" aria-label="${r ? 'Вперёд на 10 секунд' : 'Следующий стих'}">${r ? I.fwd10 : I.nextV}</button>
    <span class="pos"></span>
    <button class="sleep" data-act="openAa" aria-label="Таймер сна" hidden>${I.moon}<span></span></button>`; showSleep(); }
  playerBar.querySelector('.rate').textContent = rateText(player.rate);
  const main = playerBar.querySelector('.main');
  main.innerHTML = player.playing ? I.pause : I.play;
  main.setAttribute('aria-label', player.playing ? 'Пауза' : 'Слушать');
  renderPos();
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function renderPos() {
  playerBar.querySelector('.pos').textContent = player === rec ? rec.duration ? `−${clock(Math.max(0, rec.duration - rec.time))}` : rec.playing ? '…' : '' : `${player.index + 1} / ${player.verses.length}`;
}

let shown = null;
tts.onchange = rec.onchange = () => {
  if (!reader || (sleep && player.playing && checkSleep())) return;
  renderPlayer(); showSleep();
  const el = view.querySelector(`[data-i="${player.index}"]`);
  if (el !== shown) {
    shown?.classList.remove('on');
    shown = el;
    if (el && player.playing) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  el?.classList.toggle('on', player.playing || player.index > 0);
  remember();
};
function remember() {
  state.last = { id: reader.book.id, ch: reader.ch, i: player.index, day: reader.day, ...(player === rec && { t: Math.floor(rec.time) }) };
  save();
}
rec.ontime = () => {
  if (!reader || player !== rec) return;
  renderPos();
  if (sleep) { checkSleep(); showSleep(); }
  if (Math.abs((state.last?.t ?? 0) - rec.time) >= 5) remember();
};
tts.onfinish = rec.onfinish = () => {
  if (!reader) return; // проверка голоса в настройках
  setDone(reader.book.id, reader.ch, true);
  const asleep = sleep === 'chapter' || checkSleep();
  if (asleep) setSleep('');
  playAfterLoad = !asleep && !!neighbour(1);
  if (!go(1)) { renderReadEnd(); toast(reader.day != null ? 'Чтение на этот день закончено' : 'Конец Библии'); }
  else if (asleep) toast('Таймер сна остановил чтение');
};
tts.onerror = rec.onerror = m => toast(m);
// Запись не открылась (нет сети, файл повреждён) — продолжаем с того же стиха голосом телефона
rec.onfail = wasPlaying => {
  if (!reader || player !== rec) return;
  const { book, ch } = reader;
  player = tts;
  tts.load(rec.verses, chapterSpoken(book, ch), rec.index);
  renderReadEnd();
  toast(hasAudio(book.id, ch) ? 'Запись не открылась, читает голос iPhone' : 'Запись с сайта недоступна, читает голос iPhone');
  if (wasPlaying) tts.play();
};

// ---------- Действия ----------
const actions = {
  start: el => { state.start = el.dataset.date; state.seen = LATEST; save(); route(); download(); },
  lookInside: () => { lookInside = true; route(); scrollTo(0, 0); },
  how: (el, e) => { e.preventDefault(); $('#how').scrollIntoView({ behavior: 'smooth' }); },
  install: async () => { const p = installPrompt; if (!p) return; installPrompt = null; $('#install').hidden = true; p.prompt(); },
  shareApp: () => shareApp(),
  tick: el => { setDone(el.dataset.id, +el.dataset.ch, !isDone(el.dataset.id, +el.dataset.ch)); const y = scrollY; route(); scrollTo(0, y); },
  shift: () => {
    if (!confirm('Сдвинуть план так, чтобы первый непрочитанный день стал сегодняшним? Отметки сохранятся.')) return;
    state.start = P.addDays(P.todayISO(), -P.firstUnfinished(isDone)); save(); route();
  },
  listen: el => { unlock(); playAfterLoad = true; location.hash = el.dataset.href; },
  back: () => { if (history.length > 1) history.back(); else location.replace(reader?.day != null ? '#/today' : '#/books'); },
  retry: () => route(),
  aa: el => { const p = $('#aa'); p.hidden = !p.hidden; el.setAttribute('aria-expanded', !p.hidden); },
  openAa: () => { if ($('#aa').hidden) actions.aa($('.aa')); },
  backup: () => saveBackup(),
  openMark: el => { const { id, ch, i } = el.dataset; state.last = { id, ch: +ch, i: +i }; save(); location.hash = readHref(id, +ch); },
  delMark: el => { const { id, ch, i } = el.dataset; setMark(id, +ch, +i, false); marksScreen(); },
  font: el => {
    const s = state.settings;
    s.font = Math.min(FONT.max, Math.max(FONT.min, s.font + el.dataset.d * FONT.step));
    save(); applySettings();
    el.parentElement.querySelector('output').textContent = s.font;
  },
  theme: el => { state.settings.theme = el.dataset.v; save(); applySettings(); el.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === el)); },
  readDone: () => {
    const { book, ch, day } = reader, was = isDone(book.id, ch);
    setDone(book.id, ch, !was); renderReadEnd();
    if (!was && day != null && P.dayDone(day, isDone)) toast('Чтение на этот день закончено');
  },
  source: el => { if (state.settings.source === el.dataset.v) return; state.settings.source = el.dataset.v; save(); if (reader) route(); else el.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === el)); },
  delBook: async el => { if (!confirm('Удалить записи этой книги с устройства?')) return; await deleteAudio(el.dataset.id).catch(() => toast('Не удалось удалить')); route(); },
  delAudio: async () => { if (!confirm('Удалить все записи с устройства?')) return; await deleteAudio().catch(() => toast('Не удалось удалить')); settingsScreen(); },
  go: el => { playAfterLoad = player.playing; go(+el.dataset.step); },
  play: () => { unlock(); player.toggle(); },
  prev: () => player === rec ? rec.seek(-10) : tts.jump(tts.index - 1),
  next: () => player === rec ? rec.seek(10) : tts.jump(tts.index + 1),
  rate: () => setRate(RATES[(RATES.indexOf(player.rate) + 1) % RATES.length]),
  testVoice: () => { player = tts; tts.load(['В начале сотворил Бог небо и землю.'], ''); tts.play(); },
  reset: () => { if (confirm('Удалить все отметки о прочтении? Вернуть их будет нельзя.')) { state.done = {}; state.last = null; save(); toast('Отметки удалены'); } },
  download: () => download(),
};
function setRate(r) { state.settings.rate = r; save(); tts.setRate(r); rec.setRate(r); renderPlayer(); }
/** Разрешение на звук iPhone даёт только внутри касания, поэтому получаем его для обоих плееров сразу */
function unlock() { rec.unlock(); if (player !== tts || !reader) tts.unlock(); }
if ('mediaSession' in navigator) for (const [k, f] of Object.entries({ play: () => rec.play(), pause: () => rec.pause(), seekbackward: () => rec.seek(-10), seekforward: () => rec.seek(10) })) { try { navigator.mediaSession.setActionHandler(k, () => { if (reader && player === rec) f(); }); } catch { /* не поддерживается */ } }

document.addEventListener('click', e => {
  if (held) { held = false; return; }
  const el = e.target.closest('[data-act]');
  if (el) return actions[el.dataset.act](el, e);
  const verse = e.target.closest('#text p');
  // Выделение текста для копирования не должно запускать озвучку
  if (verse && !String(getSelection())) { player.jump(+verse.dataset.i); if (!player.playing) player.play(); }
});
document.addEventListener('change', e => {
  const { id, value } = e.target;
  if (id === 'sleep') { e.target.blur(); setSleep(value); toast(value === 'chapter' ? 'Чтение остановится в конце главы' : +value ? `Чтение остановится через ${sleepLeft()}` : 'Таймер сна выключен'); }
  if (id === 'rate') setRate(+value);
  if (id === 'voice') { state.settings.voice = value; save(); tts.setVoice(value); }
  if (id === 'zips' && e.target.files.length) importPicked([...e.target.files]);
  if (id === 'files' && e.target.files.length) uploadReview(byId[e.target.dataset.id], e.target.files);
  if (id === 'restore' && e.target.files.length) { const f = e.target.files[0]; restoreBackup(f); e.target.value = ''; }
  if (id === 'manualBook' && value) location.hash = `#/files/${value}`;
  if (id === 'startDate' && value) { state.start = value; save(); if (!location.hash.startsWith('#/settings')) route(); else toast('Дата начала изменена'); }
});

function applySettings() {
  const { font, theme } = state.settings;
  root.style.setProperty('--read', font + 'px');
  root.dataset.theme = theme;
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
}

// ---------- Навигация ----------
function route() {
  const [name = 'today', a, b, c] = location.hash.replace(/^#\//, '').split('/').filter(Boolean);
  const int = (v, max) => /^\d+$/.test(v ?? '') && +v <= max ? +v : null;
  const book = byId[a], ch = int(b, book?.chapters ?? 0);
  if (name === 'read' && book && ch) { setTab(null); return readScreen(book, ch, int(c, P.DAYS - 1)); }

  loadSeq++; playAfterLoad = false;
  reader = null; player.pause(); shown = null;
  playerBar.hidden = true; document.body.classList.remove('reading');
  scrollTo(0, 0);
  if (name === 'plan') { setTab('plan'); planScreen(); }
  else if (name === 'books') { setTab('books'); booksScreen(); }
  else if (name === 'book' && book) { setTab('books'); bookScreen(book); }
  else if (name === 'marks') { setTab('books'); marksScreen(); }
  else if (name === 'about') { setTab('settings'); aboutScreen(false); }
  else if (name === 'news') { setTab('settings'); newsScreen(); }
  else if (name === 'import') { setTab('settings'); importScreen(); }
  else if (name === 'files' && book) { setTab('settings'); filesScreen(book); }
  else if (name === 'settings') { setTab('settings'); settingsScreen(); }
  else { setTab('today'); dayScreen(name === 'day' ? int(a, P.DAYS - 1) ?? undefined : undefined); }
}
function setTab(t) { document.querySelectorAll('#tabs a').forEach(a => a.dataset.tab === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); }
addEventListener('hashchange', route);

// Открыли приложение на следующий день — обновить «Сегодня»
let seenDate = P.todayISO();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (P.todayISO() !== seenDate) { seenDate = P.todayISO(); if (!reader) route(); }
  if (offline.have < offline.total) download();
});

// ---------- Офлайн и обновления ----------
async function download() {
  if (!state.start && !state.last && !standalone) return; // просто зашли посмотреть — трафик не тратим
  offline.failed = false;
  try { offline.failed = !await downloadAll((have, total) => { offline.have = have; offline.total = total; showOffline(); }); }
  catch { offline.failed = true; }
  showOffline();
}
addEventListener('online', download);

async function setupWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !busy) location.reload(); });
  const reg = await navigator.serviceWorker.register('sw.js');
  const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) toast('Есть новая версия', { label: 'Обновить', run: () => { try { sessionStorage.updated = '1'; } catch { /* хранилище закрыто */ } toast('Обновляю…'); reg.waiting.postMessage('update'); } }); };
  offer();
  reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') offer(); }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}

applySettings();
onVoices(() => { if (location.hash.startsWith('#/settings') && !view.contains(document.activeElement)) settingsScreen(); });
// Список записей нужен до первого экрана, но зависшая база не должна мешать запуску
await Promise.race([initAudio().catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
route();
announceUpdate();
setupWorker().catch(() => {});
offlineCount().then(n => { offline.have = n; }).catch(() => {}).finally(download);
navigator.storage?.persist?.().catch(() => {});

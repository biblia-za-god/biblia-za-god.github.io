import { BOOKS, PLAN } from '../data/index.js';
import { state, save, isDone, setDone, onSaveError } from './store.js';
import * as P from './plan.js';
import { loadBook, downloadAll, offlineCount } from './offline.js';
import { Player, supported, russianVoices, onVoices } from './speech.js';

const $ = s => document.querySelector(s);
const view = $('#view'), playerBar = $('#player'), root = document.documentElement;
const byId = Object.fromEntries(BOOKS.map(b => [b.id, b]));
const RATES = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const FONT = { min: 18, max: 40, step: 2 };
const player = new Player();
player.rate = state.settings.rate; player.voice = state.settings.voice;

let reader = null;          // { book, ch, day } — открытая глава
let playAfterLoad = false;  // продолжить чтение вслух после перехода к главе
let offline = { have: 0, total: BOOKS.length, failed: false };

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>'), check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  play: svg('<path class="fill" d="M8 5v14l11-7z"/>'), pause: svg('<path class="fill" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>'),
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

function startScreen() {
  const iso = P.todayISO(), jan = `${+iso.slice(0, 4) + 1}-01-01`;
  view.innerHTML = `<header class="top"><h1>Библия за год</h1></header>
    <p class="lead">365 дней: каждый день Ветхий Завет и глава из Нового Завета или псалом. Когда начнём?</p>
    <div class="stack">
      <button class="btn primary" data-act="start" data-date="${iso}">Начать сегодня</button>
      <button class="btn" data-act="start" data-date="${jan}">С 1 января ${jan.slice(0, 4)}</button>
      <label class="row">Другая дата <input type="date" id="startDate" value="${iso}"></label>
    </div>
    <p class="note">Дату можно изменить в настройках. Чтобы приложение открывалось без интернета, в Safari нажмите «Поделиться» и выберите «На экран “Домой”».</p>`;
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
      <p class="note center">Весь день вслух занимает около ${P.minutes(day, state.settings.rate)} мин</p>`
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
    return `<li><a href="${b.chapters === 1 ? readHref(b.id, 1) : '#/book/' + b.id}"><span>${b.name}</span><small>${n === b.chapters ? 'прочитано' : n ? `${n} / ${b.chapters}` : b.chapters}</small></a></li>`;
  }).join('')}</ul>`;
  view.innerHTML = `<header class="top"><h1>Библия</h1></header>
    ${l && byId[l.id] ? `<a class="btn primary wide" href="${readHref(l.id, l.ch, l.day)}">Продолжить: ${byId[l.id].short} ${l.ch}:${l.i + 1}</a>` : ''}
    ${group('ВЗ')}${group('НЗ')}`;
}

function bookScreen(b) {
  view.innerHTML = `<header class="top"><a class="link" href="#/books">${I.back}Все книги</a><h1>${b.name}</h1></header>
    <div class="grid">${Array.from({ length: b.chapters }, (_, i) => `<a href="${readHref(b.id, i + 1)}" class="${isDone(b.id, i + 1) ? 'done' : ''}"${isDone(b.id, i + 1) ? ` aria-label="${i + 1}, прочитано"` : ''}>${i + 1}</a>`).join('')}</div>`;
}

function settingsScreen() {
  const s = state.settings, voices = russianVoices();
  const seg = (name, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button data-act="${name}" data-v="${v}" aria-pressed="${s[name] === v}">${t}</button>`).join('')}</div>`;
  view.innerHTML = `<header class="top"><h1>Настройки</h1></header>
    <section><h2>Текст</h2>
      <div class="row"><span>Размер шрифта</span><span class="stepper"><button data-act="font" data-d="-1" aria-label="Меньше">А−</button><output>${s.font}</output><button data-act="font" data-d="1" aria-label="Больше">А+</button></span></div>
      <p class="sample">В начале сотворил Бог небо и землю.</p>
      <h3>Тема</h3>${seg('theme', [['auto', 'Системная'], ['light', 'Светлая'], ['dark', 'Тёмная']])}</section>
    <section><h2>Озвучка</h2>
      ${!supported ? '<p class="note">Этот браузер не поддерживает озвучку.</p>' : `
      <label class="row">Скорость <select id="rate">${RATES.map(r => `<option value="${r}"${r === s.rate ? ' selected' : ''}>${rateText(r)}</option>`).join('')}</select></label>
      ${voices.length ? `<label class="row">Голос <select id="voice"><option value="">Автоматически</option>${voices.map(() => '<option></option>').join('')}</select></label>` : '<p class="note">Русский голос не найден.</p>'}
      <button class="btn" data-act="testVoice">${I.play}Проверить голос</button>
      <p class="note">Голоса загружаются в iPhone: Настройки → Универсальный доступ → Устный контент → Голоса → Русский. Если звука нет, проверьте громкость и беззвучный режим. При блокировке экрана iPhone может остановить чтение.</p>`}</section>
    <section><h2>План</h2>
      <label class="row">Первый день <input type="date" id="startDate" value="${state.start ?? ''}"></label>
      <button class="btn danger" data-act="reset">Сбросить отметки о прочтении</button></section>
    <section><h2>Работа без интернета</h2><p id="offline"></p>
      <button class="btn" data-act="download" id="dl" hidden>Докачать</button></section>
    <p class="note">Синодальный перевод, 66 канонических книг. Источник: <a href="https://github.com/bibleapi/bibleapi-bibles-json">bibleapi-bibles-json</a>. Слова в квадратных скобках стоят так в исходном издании. Отметки хранятся только на этом устройстве.</p>`;
  // Имена голосов приходят от системы — вставляем как текст, не как HTML
  const sel = $('#voice');
  if (sel) voices.forEach((v, i) => { const o = sel.options[i + 1]; o.value = v.voiceURI; o.textContent = v.name; o.selected = v.voiceURI === s.voice; });
  showOffline();
}

function showOffline() {
  const el = $('#offline'); if (!el) return;
  const full = offline.have >= offline.total;
  el.textContent = full ? 'Все книги сохранены, интернет не нужен.' : `Сохранено книг: ${offline.have} из ${offline.total}.${offline.failed ? ' Загрузка прервалась.' : ''}`;
  $('#dl').hidden = full || !offline.failed;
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
  if (seq !== loadSeq) return;
  const verses = text[ch - 1];
  reader = { book, ch, day };
  const l = state.last;
  const at = l && l.id === book.id && l.ch === ch ? l.i : 0;

  view.innerHTML = `<header class="readtop"><button class="icon" data-act="back" aria-label="Назад">${I.back}</button>
      <h1>${chapterTitle(book, ch)}</h1><button class="icon aa" data-act="aa" aria-label="Размер шрифта" aria-expanded="false">Аа</button></header>
    <div id="aa" hidden><span class="stepper"><button data-act="font" data-d="-1" aria-label="Меньше">А−</button><output>${state.settings.font}</output><button data-act="font" data-d="1" aria-label="Больше">А+</button></span></div>
    <article id="text">${verses.map((t, i) => `<p data-i="${i}"><sup>${i + 1}</sup>${t}</p>`).join('')}</article>
    <footer class="readend" id="readend"></footer>`;
  renderReadEnd();
  playerBar.hidden = false;
  document.body.classList.add('reading');
  player.load(verses, chapterSpoken(book, ch), at);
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
    ${next ? `<button class="btn" data-act="go" data-step="1">${next.book.short} ${next.ch}${I.next}</button>` : reader.day != null ? '<a class="btn" href="#/today">К плану</a>' : ''}</div>`;
}

function go(step) {
  const n = neighbour(step);
  if (n) location.replace(readHref(n.id, n.ch, reader.day));
  return !!n;
}

const rateText = r => String(r).replace('.', ',') + '×';
function renderPlayer() {
  if (!reader) return;
  if (!playerBar.firstChild) playerBar.innerHTML = `
    <button data-act="rate" class="rate" aria-label="Скорость"></button>
    <button data-act="prev" aria-label="Предыдущий стих">${I.prevV}</button>
    <button data-act="play" class="main"></button>
    <button data-act="next" aria-label="Следующий стих">${I.nextV}</button>
    <span class="pos"></span>`;
  playerBar.querySelector('.rate').textContent = rateText(player.rate);
  const main = playerBar.querySelector('.main');
  main.innerHTML = player.playing ? I.pause : I.play;
  main.setAttribute('aria-label', player.playing ? 'Пауза' : 'Слушать');
  playerBar.querySelector('.pos').textContent = `${player.index + 1} / ${player.verses.length}`;
}

let shown = null;
player.onchange = () => {
  if (!reader) return;
  renderPlayer();
  const el = view.querySelector(`[data-i="${player.index}"]`);
  if (el !== shown) {
    shown?.classList.remove('on');
    shown = el;
    if (el && player.playing) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  el?.classList.toggle('on', player.playing || player.index > 0);
  state.last = { id: reader.book.id, ch: reader.ch, i: player.index, day: reader.day };
  save();
};
player.onfinish = () => {
  if (!reader) return; // проверка голоса в настройках
  setDone(reader.book.id, reader.ch, true);
  playAfterLoad = !!neighbour(1);
  if (!go(1)) { renderReadEnd(); toast(reader.day != null ? 'Чтение на этот день закончено' : 'Конец Библии'); }
};
player.onerror = m => toast(m);

// ---------- Действия ----------
const actions = {
  start: el => { state.start = el.dataset.date; save(); route(); },
  tick: el => { setDone(el.dataset.id, +el.dataset.ch, !isDone(el.dataset.id, +el.dataset.ch)); const y = scrollY; route(); scrollTo(0, y); },
  shift: () => {
    if (!confirm('Сдвинуть план так, чтобы первый непрочитанный день стал сегодняшним? Отметки сохранятся.')) return;
    state.start = P.addDays(P.todayISO(), -P.firstUnfinished(isDone)); save(); route();
  },
  listen: el => { player.unlock(); playAfterLoad = true; location.hash = el.dataset.href; },
  back: () => { if (history.length > 1) history.back(); else location.replace(reader?.day != null ? '#/today' : '#/books'); },
  retry: () => route(),
  aa: el => { const p = $('#aa'); p.hidden = !p.hidden; el.setAttribute('aria-expanded', !p.hidden); },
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
  go: el => { playAfterLoad = player.playing; go(+el.dataset.step); },
  play: () => player.toggle(),
  prev: () => player.jump(player.index - 1),
  next: () => player.jump(player.index + 1),
  rate: () => setRate(RATES[(RATES.indexOf(player.rate) + 1) % RATES.length]),
  testVoice: () => { player.load(['В начале сотворил Бог небо и землю.'], ''); player.play(); },
  reset: () => { if (confirm('Удалить все отметки о прочтении? Вернуть их будет нельзя.')) { state.done = {}; state.last = null; save(); toast('Отметки удалены'); } },
  download: () => download(),
};
function setRate(r) { state.settings.rate = r; save(); player.setRate(r); renderPlayer(); }

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) return actions[el.dataset.act](el);
  const verse = e.target.closest('#text p');
  // Выделение текста для копирования не должно запускать озвучку
  if (verse && !String(getSelection())) { player.jump(+verse.dataset.i); if (!player.playing) player.play(); }
});
document.addEventListener('change', e => {
  const { id, value } = e.target;
  if (id === 'rate') setRate(+value);
  if (id === 'voice') { state.settings.voice = value; save(); player.setVoice(value); }
  if (id === 'startDate' && value) { state.start = value; save(); if (!location.hash.startsWith('#/settings')) route(); else toast('Дата начала изменена'); }
});

function applySettings() {
  const { font, theme } = state.settings;
  root.style.setProperty('--read', font + 'px');
  if (theme === 'auto') delete root.dataset.theme; else root.dataset.theme = theme;
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySettings);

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
  offline.failed = false;
  try { offline.failed = !await downloadAll((have, total) => { offline.have = have; offline.total = total; showOffline(); }); }
  catch { offline.failed = true; }
  showOffline();
}
addEventListener('online', download);

async function setupWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
  const reg = await navigator.serviceWorker.register('sw.js');
  const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) toast('Есть новая версия', { label: 'Обновить', run: () => reg.waiting.postMessage('update') }); };
  offer();
  reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') offer(); }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}

applySettings();
onVoices(() => { if (location.hash.startsWith('#/settings') && !view.contains(document.activeElement)) settingsScreen(); });
route();
setupWorker().catch(() => {});
offlineCount().then(n => { offline.have = n; }).catch(() => {}).finally(download);
navigator.storage?.persist?.().catch(() => {});

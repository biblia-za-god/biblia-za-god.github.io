import { BOOKS, PLAN, PLAN_CHARS } from '../data/index.js';

export const DAYS = PLAN.length;
export const readings = day => PLAN[day].map(([b, ch]) => ({ book: BOOKS[b], id: BOOKS[b].id, ch }));

// Даты считаем как календарные дни (через UTC), чтобы перевод часов ничего не сдвигал
const toUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const DAY = 86400000;

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export const addDays = (iso, n) => new Date(toUTC(iso) + n * DAY).toISOString().slice(0, 10);
/** Номер дня плана с нуля; отрицательный — план ещё не начался, ≥ DAYS — закончился */
export const dayIndex = (start, today) => Math.round((toUTC(today) - toUTC(start)) / DAY);

const fmt = opts => { const f = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', ...opts }); return iso => f.format(toUTC(iso)); };
export const longDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = fmt({ day: 'numeric', month: 'short' });
export const monthName = fmt({ month: 'long', year: 'numeric' });

export const dayDone = (day, isDone) => PLAN[day].every(([b, ch]) => isDone(BOOKS[b].id, ch));
export function firstUnfinished(isDone) {
  for (let d = 0; d < DAYS; d++) if (!dayDone(d, isDone)) return d;
  return -1;
}
/** Сколько глав не прочитано в днях до указанного */
export function missedBefore(day, isDone) {
  return PLAN.slice(0, Math.max(0, day)).flat().filter(([b, ch]) => !isDone(BOOKS[b].id, ch)).length;
}

/** «Быт 1–2 · Мф 1 · Пс 1» */
export function summary(day) {
  const out = [];
  for (const { book, ch } of readings(day)) {
    const p = out.at(-1);
    if (p && p.book === book && p.to === ch - 1) p.to = ch; else out.push({ book, from: ch, to: ch });
  }
  return out.map(p => `${p.book.short} ${p.from}${p.to > p.from ? '–' + p.to : ''}`).join(' · ');
}
// Знаков в секунду: синтез речи — примерно 14, живая запись — 9,5 (посчитано по длительности глав)
export const minutes = (day, rate = 1, speed = 14) => Math.max(1, Math.round(PLAN_CHARS[day] / speed / 60 / rate));

export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
}

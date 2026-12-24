// Отметки и настройки. Хранятся только на устройстве (localStorage).
const KEY = 'bible.v1';
const defaults = {
  start: null,            // дата первого дня плана, 'ГГГГ-ММ-ДД'
  done: {},               // { 'gen.1': 1, … }
  last: null,             // { id, ch, i, day, t } — где остановились (t — секунда записи)
  bookmarks: {},          // { 'rom.8.28': время добавления, … }
  settings: { font: 22, theme: 'light', rate: 1, voice: '', source: 'audio' },
};

function read() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    return { ...defaults, ...s, done: { ...s.done }, bookmarks: { ...s.bookmarks }, settings: { ...defaults.settings, ...s.settings, theme: s.settings?.theme === 'dark' ? 'dark' : 'light' } };
  } catch { return structuredClone(defaults); }
}

export const state = read();
export const onSaveError = { handler: () => {} };

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { onSaveError.handler(); }
}

export const isDone = (id, ch) => !!state.done[`${id}.${ch}`];
export function setDone(id, ch, value) {
  if (value) state.done[`${id}.${ch}`] = 1; else delete state.done[`${id}.${ch}`];
  save();
}

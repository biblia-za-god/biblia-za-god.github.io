// Озвучка через Web Speech API. Одна фраза — законченное предложение, даже если оно
// занимает несколько стихов: иначе голос роняет интонацию в конце каждого стиха.
// speechSynthesis.pause()/resume() на iPhone ненадёжны, поэтому пауза = остановка
// с запоминанием места, а продолжение = чтение с последнего слова.
const synth = window.speechSynthesis;
export const supported = !!synth && 'SpeechSynthesisUtterance' in window;

export const russianVoices = () => supported ? synth.getVoices().filter(v => /^ru\b/i.test(v.lang.replace('_', '-'))) : [];
export const onVoices = cb => synth?.addEventListener?.('voiceschanged', cb);

export const spoken = t => t.replace(/[\[\]«»]/g, '');

const sentenceEnd = t => /[.!?][»)\]]*$/.test(t);
const MAX_PHRASE = 600; // слишком длинные фразы синтезатор может оборвать
const better = v => /premium|enhanced|премиум|улучш/i.test(`${v.name} ${v.voiceURI}`);

export class Player {
  verses = []; intro = ''; index = 0; offset = 0; playing = false;
  rate = 1; voice = '';
  onchange = () => {}; onfinish = () => {}; onerror = () => {};
  #token = 0; #utterance = null; #lock = null; #unlocked = false;
  #group = true; // выключается, если голос не сообщает место в тексте: тогда читаем по стиху

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !this.playing) return;
      this.#keepAwake();
      // Пока экран был заблокирован, iPhone мог оборвать речь — покажем честную паузу
      setTimeout(() => { if (this.playing && !synth.speaking && !synth.pending) this.pause(); }, 700);
    });
  }

  load(verses, intro, index = 0) {
    this.pause();
    this.verses = verses; this.intro = intro;
    this.index = Math.min(Math.max(index, 0), verses.length - 1); this.offset = 0;
    this.onchange();
  }

  /** Safari разрешает речь только после касания; вызвать прямо в обработчике нажатия */
  unlock() {
    if (!supported || this.#unlocked) return;
    this.#unlocked = true;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0; synth.speak(u);
  }

  play() {
    if (!supported) { this.onerror('Этот браузер не поддерживает озвучку'); return; }
    if (!this.verses.length) return;
    this.#unlocked = true;
    this.playing = true;
    this.#keepAwake();
    this.#speak();
    this.onchange();
  }

  pause() {
    this.#token++;
    if (supported && (synth.speaking || synth.pending)) synth.cancel();
    this.#lock?.release().catch(() => {}); this.#lock = null;
    if (this.playing) { this.playing = false; this.onchange(); }
  }

  toggle() { this.playing ? this.pause() : this.play(); }

  jump(index) {
    if (index < 0 || index >= this.verses.length) return;
    this.index = index; this.offset = 0;
    if (this.playing) this.#speak();
    this.onchange();
  }

  setRate(rate) { this.rate = rate; if (this.playing) this.#speak(); }
  setVoice(voice) { this.voice = voice; if (this.playing) this.#speak(); }

  #speak() {
    const token = ++this.#token;
    const intro = this.index === 0 && this.offset === 0 ? this.intro : '';
    let last = this.index;
    let text = intro + spoken(this.verses[last]).slice(this.offset);
    // Где в общей фразе начинается каждый стих
    const parts = [{ index: last, at: intro.length, base: this.offset }];
    while (this.#group && last + 1 < this.verses.length && !sentenceEnd(this.verses[last])) {
      const more = spoken(this.verses[last + 1]);
      if (text.length + more.length > MAX_PHRASE) break;
      parts.push({ index: ++last, at: text.length + 1, base: 0 });
      text += ' ' + more;
    }
    const u = this.#utterance = new SpeechSynthesisUtterance(text); // ссылка не даёт сборщику мусора съесть onend
    u.lang = 'ru-RU'; u.rate = this.rate;
    const voices = russianVoices();
    const v = voices.find(x => x.voiceURI === this.voice) || voices.find(better) || voices.find(x => x.localService) || voices[0];
    if (v) u.voice = v;

    let started = false, tracked = false;
    const live = () => token === this.#token;
    u.onstart = () => { started = true; };
    u.onboundary = e => {
      if (!live()) return;
      tracked = true;
      const part = parts.findLast(p => p.at <= e.charIndex) || parts[0];
      this.offset = part.base + Math.max(0, e.charIndex - part.at);
      if (part.index !== this.index) { this.index = part.index; this.onchange(); }
    };
    u.onend = () => {
      if (!live()) return;
      if (!tracked && last > parts[0].index) this.#group = false;
      this.offset = 0; this.index = last;
      if (this.index + 1 < this.verses.length) { this.index++; this.#speak(); this.onchange(); }
      else { this.index = 0; this.pause(); this.onfinish(); }
    };
    u.onerror = e => {
      if (!live()) return;
      this.pause();
      if (e.error !== 'canceled' && e.error !== 'interrupted') this.onerror('Не удалось включить озвучку. Нажмите ▶ ещё раз');
    };

    const go = () => {
      if (!live()) return;
      synth.speak(u);
      setTimeout(() => {
        if (live() && !started && !synth.speaking) { this.pause(); this.onerror('Голос не отвечает. Проверьте русский голос в настройках iPhone'); }
      }, 5000);
    };
    // Первая речь — строго внутри касания, без задержек; после cancel() Safari нужна короткая пауза
    if (synth.speaking || synth.pending) { synth.cancel(); setTimeout(go, 80); } else go();
  }

  async #keepAwake() {
    if (this.#lock && !this.#lock.released) return;
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (this.playing) this.#lock = lock; else lock?.release();
    } catch { /* режим энергосбережения или старая iOS */ }
  }
}

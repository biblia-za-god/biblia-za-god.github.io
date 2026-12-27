// Музыка сочиняется на ходу и не повторяется; огонь и природа синтезируются.
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
const hz = m => 440 * 2 ** ((m - 69) / 12);
// аккорды (бас, тоны) и лад мелодии для каждой части суток
const MOOD = {
  morning: { bar: 7.2, ch: [[43, [59, 62, 66, 69]], [48, [60, 64, 67, 71]], [40, [59, 62, 67, 71]], [38, [57, 62, 66, 69]]], sc: [67, 69, 71, 74, 76, 79, 81, 83], den: .75 },
  day: { bar: 7.6, ch: [[38, [57, 61, 64, 66]], [43, [59, 62, 66, 69]], [47, [57, 62, 66, 69]], [45, [57, 59, 64, 69]]], sc: [66, 69, 71, 74, 76, 78, 81], den: .7 },
  evening: { bar: 8.4, ch: [[41, [57, 60, 64, 67]], [38, [57, 60, 65, 69]], [46, [58, 62, 65, 69]], [36, [58, 60, 64, 67]]], sc: [65, 67, 69, 72, 74, 77, 79], den: .62 },
  night: { bar: 9.6, ch: [[45, [55, 60, 64, 71]], [41, [57, 60, 64, 69]], [36, [55, 59, 64, 67]], [40, [55, 59, 62, 66]]], sc: [64, 67, 69, 71, 72, 76], den: .42 },
};
export class Sound {
  constructor(vol) { this.vol = vol; this.on = false; this.mood = 'evening'; this.env = { birds: 0, crickets: 0, wind: 0, rain: 0 }; }
  async start() {
    if (!this.ctx) this.build();
    this.on = true; this.next = Math.max(this.next, this.ctx.currentTime + .15);
    clearInterval(this.iv); this.iv = setInterval(() => this.tick(), 400); this.tick();
    const g = this.master.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(.9, t, .8);
    await this.ctx.resume();
  }
  stop(fade = .4) {
    this.on = false; if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(0, t, fade);
    clearInterval(this.iv); setTimeout(() => { if (!this.on) this.ctx.suspend(); }, fade * 6000);
  }
  set(k, v) { this.vol[k] = v; if (this.ctx) this.bus[k].gain.setTargetAtTime(v * v, this.ctx.currentTime, .1); }
  noise(sec, fn) { const c = this.ctx, b = c.createBuffer(2, sec * c.sampleRate, c.sampleRate); for (let ch = 0; ch < 2; ch++) fn(b.getChannelData(ch), c.sampleRate, ch); return b; }
  loop(buf, out, f) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; let n = s; if (f) { const q = this.ctx.createBiquadFilter(); Object.assign(q, { type: f[0] }); q.frequency.value = f[1]; q.Q.value = f[2] || .5; s.connect(q); n = q; }
    const g = this.ctx.createGain(); n.connect(g).connect(out); s.start(); return g; }
  build() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 5;
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(lim).connect(c.destination);
    this.bus = {}; for (const k of ['music', 'fire', 'nature']) { const g = this.bus[k] = c.createGain(); g.gain.value = this.vol[k] ** 2; g.connect(this.master); }
    // зал
    const ir = this.noise(5.5, (d, sr) => { let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, k = .55 * Math.exp(-t * .9) + .04; lp += ((Math.random() * 2 - 1) - lp) * k; d[i] = lp * Math.exp(-t * 1.15) * Math.min(1, t * 60); } });
    const cv = c.createConvolver(); cv.buffer = ir; const wet = c.createGain(); wet.gain.value = 1.0; this.rev = c.createGain(); this.rev.connect(cv).connect(wet).connect(this.bus.music);
    this.dry = c.createGain(); this.dry.gain.value = 1.9; this.dry.connect(this.bus.music);
    this.wave = c.createPeriodicWave(new Float32Array(9), new Float32Array([0, 1, .42, .2, .11, .045, .03, .012, .008]));
    // огонь: ровный гул и треск
    const fade = (d, sr) => { const n = sr * 1.5 | 0, L = d.length; for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[L - n + i] * (1 - i / n); return L - n; };
    const seam = (sec, fn) => { const b = this.noise(sec + 1.5, (d, sr, ch) => { fn(d, sr, ch); fade(d, sr); }), sr = c.sampleRate, o = c.createBuffer(2, sec * sr, sr); for (let k = 0; k < 2; k++) o.copyToChannel(b.getChannelData(k).subarray(0, sec * sr), k); return o; };
    const brown = seam(17, d => { let l = 0; for (let i = 0; i < d.length; i++) { l = (l + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } });
    const white = seam(11, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    const pops = []; for (let t = .1; t < 28; t += -Math.log(Math.random()) * .13) pops.push([t, Math.random() ** 5 * .85 + .025, rnd(.0015, .011), rnd(.12, .7), Math.random()]);
    const crack = seam(29, (d, sr, ch) => { for (const [t, a, dec, k, pan] of pops) { let lp = 0, l2 = 0; const i0 = t * sr | 0, n = dec * 9 * sr | 0, g = a * (ch ? pan : 1 - pan) * 1.5; for (let i = 0; i < n && i0 + i < d.length; i++) { lp += ((Math.random() * 2 - 1) - lp) * k; l2 += (lp - l2) * .05; d[i0 + i] += (lp - l2) * g * Math.exp(-i / sr / dec); } } });
    this.loop(brown, this.bus.fire, ['lowpass', 210]).gain.value = .24; this.loop(crack, this.bus.fire).gain.value = 2.6; this.loop(white, this.bus.fire, ['bandpass', 900, .4]).gain.value = .008;
    // природа
    this.g = { water: this.loop(brown, this.bus.nature, ['bandpass', 520, .6]), wind: this.loop(white, this.bus.nature, ['bandpass', 380, 1.1]), rain: this.loop(white, this.bus.nature, ['highpass', 1500]) };
    this.g.wind.gain.value = this.g.rain.gain.value = 0; this.g.water.gain.value = .09;
    this.next = c.currentTime + .4; this.bar = 0; this.motif = [];
  }
  piano(t, m, v) {
    const c = this.ctx, f = hz(m), g = c.createGain(), q = c.createBiquadFilter(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), len = 5.5 * 2 ** ((60 - m) / 26);
    if (p.pan) p.pan.value = Math.max(-.6, Math.min(.6, (m - 64) / 34));
    q.type = 'lowpass'; q.frequency.setValueAtTime(700 + 2600 * v, t); q.frequency.exponentialRampToValueAtTime(420, t + len * .6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .40, t + .012); g.gain.exponentialRampToValueAtTime(v * .12, t + .5); g.gain.exponentialRampToValueAtTime(.0004, t + len);
    for (const d of [-2.2, 2.2]) { const o = c.createOscillator(); o.setPeriodicWave(this.wave); o.frequency.value = f; o.detune.value = d + rnd(-.6, .6); o.connect(q); o.start(t); o.stop(t + len + .05); }
    q.connect(g).connect(p); p.connect(this.dry); p.connect(this.rev);
  }
  pad(t, notes, len) {
    const c = this.ctx, q = c.createBiquadFilter(), g = c.createGain(); q.type = 'lowpass'; q.frequency.setValueAtTime(260, t); q.frequency.linearRampToValueAtTime(720, t + len * .55); q.frequency.linearRampToValueAtTime(260, t + len + 4);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.045, t + 3.6); g.gain.setValueAtTime(.045, t + len); g.gain.linearRampToValueAtTime(0, t + len + 4.5);
    for (const n of notes) for (const d of [-6, 5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = d; o.connect(q); o.start(t); o.stop(t + len + 4.6); }
    q.connect(g); g.connect(this.dry); g.connect(this.rev);
  }
  chirp(t) {
    const c = this.ctx, base = rnd(2600, 4200), n = 2 + Math.random() * 5 | 0, pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (pan.pan) pan.pan.value = rnd(-.8, .2); const s = c.createGain(); s.gain.value = rnd(.012, .035); pan.connect(s); s.connect(this.bus.nature);
    for (let i = 0, x = t; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), d = rnd(.05, .14), f = base * rnd(.86, 1.16); o.frequency.setValueAtTime(f, x); o.frequency.exponentialRampToValueAtTime(f * rnd(.75, 1.3), x + d); g.gain.setValueAtTime(0, x); g.gain.linearRampToValueAtTime(1, x + d * .3); g.gain.linearRampToValueAtTime(0, x + d); o.connect(g).connect(pan); o.start(x); o.stop(x + d + .02); x += d + rnd(.03, .12); }
  }
  cricket(t) {
    const c = this.ctx, f = rnd(4100, 4700), a = rnd(.004, .010); for (let i = 0; i < 3; i++) { const o = c.createOscillator(), g = c.createGain(), x = t + i * .048; o.frequency.value = f; g.gain.setValueAtTime(0, x); g.gain.linearRampToValueAtTime(a, x + .012); g.gain.linearRampToValueAtTime(0, x + .036); o.connect(g).connect(this.bus.nature); o.start(x); o.stop(x + .05); }
  }
  tick() {
    const c = this.ctx, now = c.currentTime, e = this.env, M = MOOD[this.mood];
    this.g.wind.gain.setTargetAtTime(e.wind * (.05 + .05 * Math.sin(now * .21) * Math.sin(now * .083 + 1)), now, 1.5); this.g.rain.gain.setTargetAtTime(e.rain * .05, now, 2);
    if (Math.random() < e.birds * .14) this.chirp(now + rnd(.05, .4)); if (e.crickets > .1) { if (Math.random() < e.crickets * .5) this.cricket(now + rnd(.02, .3)); }
    if (this.next < now) this.next = now + .1;
    while (this.next < now + 2.5) { // один такт
      const [b, ch] = M.ch[this.bar % 4], t = this.next, L = M.bar, st = L / 8; this.pad(t, [b, ...ch.slice(0, 3)], L);
      this.piano(t + rnd(0, .02), b, .42); if (Math.random() < .6) this.piano(t + 4 * st + rnd(0, .03), b + 12, .24);
      const ord = pick([[0, 1, 2, 3], [0, 2, 1, 3], [1, 0, 2, 3]]); ord.forEach((k, i) => { if (Math.random() < .55 + M.den * .4) this.piano(t + (1 + i * (Math.random() < .2 ? 1.5 : 1)) * st + rnd(-.01, .035), ch[k], rnd(.18, .30)); });
      // мелодия: мотив, который возвращается с изменениями; каждый четвёртый такт — пауза
      if (this.bar % 4 !== 3 || Math.random() < .3) {
        if (this.bar % 8 === 0 || !this.motif.length) { let i = 2 + Math.random() * 3 | 0; this.motif = []; for (let s = 0; s < 8; s++) if (Math.random() < M.den * (s % 2 ? .42 : .85)) { this.motif.push([s, i]); i = Math.max(0, Math.min(M.sc.length - 1, i + pick([-2, -1, -1, 1, 1, 2]))); } }
        const sh = pick([0, 0, 1, -1]); for (const [s, i] of this.motif) if (Math.random() < .86) this.piano(t + s * st + rnd(.0, .05), M.sc[Math.max(0, Math.min(M.sc.length - 1, i + sh))], rnd(.30, .5));
      }
      this.bar++; this.next += L;
    }
  }
}

// Ember Cup — every sound is synthesized with WebAudio, no audio files.
// One file, one job: kick thumps, whistles, the crowd swell and UI clicks.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  // Browsers only let audio start after a user gesture; call from the first
  // keydown / pointerdown and the bank wakes up lazily after that.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  _tone({ freq = 440, freqEnd = null, type = 'sine', dur = 0.12, vol = 0.5, at = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise({ dur = 0.5, vol = 0.4, freq = 1200, q = 0.6, at = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + at;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  // A boot hitting the ball: low thump, harder when the kick is harder.
  kick(power = 0.5) {
    this._tone({ freq: 150, freqEnd: 55, type: 'sine', dur: 0.09, vol: 0.25 + 0.45 * power });
    this._noise({ dur: 0.05, vol: 0.12 * power, freq: 900, q: 1 });
  }

  // A soft pass: short tick.
  pass() {
    this._tone({ freq: 320, freqEnd: 180, type: 'triangle', dur: 0.07, vol: 0.3 });
  }

  // Post clang: metallic ring.
  post() {
    this._tone({ freq: 1180, freqEnd: 1150, type: 'square', dur: 0.16, vol: 0.12 });
    this._tone({ freq: 1760, freqEnd: 1720, type: 'sine', dur: 0.22, vol: 0.08 });
  }

  // Referee whistle: two blasts for kickoff, three short for full time.
  whistle(blasts = 2) {
    for (let i = 0; i < blasts; i++) {
      this._tone({ freq: 2350, type: 'square', dur: 0.16, vol: 0.14, at: i * 0.22 });
      this._tone({ freq: 2480, type: 'sine', dur: 0.16, vol: 0.08, at: i * 0.22 });
    }
  }

  // The crowd: a rising noise swell with a few happy voices on top.
  cheer(big = true) {
    this._noise({ dur: big ? 1.6 : 0.8, vol: big ? 0.5 : 0.28, freq: 1000, q: 0.4 });
    this._tone({ freq: 620, freqEnd: 880, type: 'sine', dur: 0.5, vol: 0.06, at: 0.05 });
    this._tone({ freq: 740, freqEnd: 990, type: 'sine', dur: 0.45, vol: 0.05, at: 0.12 });
  }

  // UI click for menus and the kickoff countdown tick.
  click() {
    this._tone({ freq: 660, type: 'triangle', dur: 0.06, vol: 0.25 });
  }

  tick() {
    this._tone({ freq: 880, type: 'sine', dur: 0.05, vol: 0.18 });
  }
}

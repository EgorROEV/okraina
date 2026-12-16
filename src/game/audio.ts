export type SfxName =
  | 'click'
  | 'select'
  | 'tool'
  | 'place'
  | 'chop'
  | 'mine'
  | 'build'
  | 'complete'
  | 'error'
  | 'shot'
  | 'shotHeavy'
  | 'hit'
  | 'downed'
  | 'heal'
  | 'cook'
  | 'meal'
  | 'research'
  | 'day'
  | 'night'
  | 'raidHorn'
  | 'victory'
  | 'defeat'
  | 'reward'
  | 'save'
  | 'open'
  | 'close';

type Weather = 'clear' | 'cloudy' | 'rain' | 'fog';

const SCALES = [0, 3, 5, 7, 10, 12, 15];
const PROGRESSION = [
  [146.83, 220.0, 293.66, 349.23],
  [123.47, 185.0, 246.94, 293.66],
  [130.81, 196.0, 261.63, 329.63],
  [110.0, 164.81, 220.0, 329.63],
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private soundOn = true;
  private musicOn = true;
  private ducked = false;
  private paused = false;
  private started = false;
  private disposed = false;
  private musicTimer: number | null = null;
  private nextBar = 0;
  private barIndex = 0;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private fogGain: GainNode | null = null;
  private recent = new Map<string, number>();

  unlock(): void {
    if (this.disposed) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.buildGraph();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      if (!this.started) {
        this.started = true;
        this.startMusic();
        this.startAmbience();
        this.applyMix();
      }
    } catch {
      this.ctx = null;
    }
  }

  private buildGraph(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.55;
    this.ambientBus = ctx.createGain();
    this.ambientBus.gain.value = 0.5;
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.ambientBus.connect(this.master);
    this.master.connect(comp);
    comp.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 2.5);
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  private applyMix(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const masterTarget = this.paused ? 0 : this.ducked ? 0.28 : 0.8;
    this.master?.gain.setTargetAtTime(masterTarget, now, 0.08);
    this.sfxBus?.gain.setTargetAtTime(this.soundOn ? 0.8 : 0, now, 0.04);
    this.musicBus?.gain.setTargetAtTime(this.musicOn ? 0.55 : 0, now, 0.15);
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    this.applyMix();
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    this.applyMix();
  }

  duck(on: boolean): void {
    this.ducked = on;
    this.applyMix();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyMix();
  }

  setAmbient(weather: Weather): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (g: GainNode | null, v: number) => g?.gain.setTargetAtTime(v, t, 1.2);
    set(this.rainGain, weather === 'rain' ? 0.28 : 0);
    set(this.fogGain, weather === 'fog' ? 0.16 : 0);
    set(this.windGain, weather === 'rain' ? 0.22 : weather === 'cloudy' ? 0.16 : weather === 'fog' ? 0.08 : 0.05);
  }

  private startAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf || !this.ambientBus) return;
    const mkNoise = (type: BiquadFilterType, freq: number, q: number, gain: number): GainNode => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(filter);
      filter.connect(g);
      g.connect(this.ambientBus!);
      src.start();
      return g;
    };
    this.windGain = mkNoise('lowpass', 380, 0.4, 0.05);
    this.rainGain = mkNoise('bandpass', 1600, 0.5, 0);
    this.fogGain = mkNoise('lowpass', 220, 0.3, 0);
  }

  private startMusic(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.nextBar = ctx.currentTime + 0.4;
    const tick = () => {
      if (!this.ctx || this.disposed) return;
      try {
        while (this.nextBar < this.ctx.currentTime + 2.5) {
          this.scheduleBar(this.nextBar, this.barIndex);
          this.nextBar += 8.5;
          this.barIndex++;
        }
      } catch {
        /* ignore scheduling errors */
      }
    };
    tick();
    this.musicTimer = window.setInterval(tick, 600);
  }

  private scheduleBar(at: number, bar: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const chord = PROGRESSION[bar % PROGRESSION.length];
    const isNight = ((bar * 8.5) / 46) % 1 > 0.42 && ((bar * 8.5) / 46) % 1 < 0.92;
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(this.musicBus);
    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, at);
    padGain.gain.exponentialRampToValueAtTime(isNight ? 0.05 : 0.07, at + 2.6);
    padGain.gain.setValueAtTime(isNight ? 0.05 : 0.07, at + 6.2);
    padGain.gain.exponentialRampToValueAtTime(0.0001, at + 9.4);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isNight ? 520 : 860, at);
    filter.Q.value = 0.8;
    for (const f of chord) {
      for (const detune of [-5, 4]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.detune.value = detune;
        o.connect(padGain);
        o.start(at);
        o.stop(at + 9.6);
      }
    }
    padGain.connect(filter);
    filter.connect(bus);
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.42;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    bus.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.musicBus);
    const notes = 5 + (bar % 3);
    for (let i = 0; i < notes; i++) {
      if (Math.random() < 0.28) continue;
      const step = SCALES[Math.floor(Math.random() * SCALES.length)];
      const octave = Math.random() < 0.35 ? 2 : 1;
      const base = chord[Math.floor(Math.random() * chord.length)];
      const freq = base * octave * Math.pow(2, step / 12);
      const t = at + 0.9 + i * (7.2 / notes) + Math.random() * 0.25;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(isNight ? 0.05 : 0.075, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(g);
      g.connect(bus);
      o.start(t);
      o.stop(t + 2);
    }
    window.setTimeout(() => {
      try {
        bus.disconnect();
        wet.disconnect();
        fb.disconnect();
        delay.disconnect();
        filter.disconnect();
        padGain.disconnect();
      } catch {
        /* noop */
      }
    }, 14000);
  }

  play(name: SfxName, opts?: { pan?: number; volume?: number }): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.started || this.disposed || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const key = `${name}`;
    const last = this.recent.get(key) ?? 0;
    const minGap: Partial<Record<SfxName, number>> = { chop: 0.11, mine: 0.11, shot: 0.06, hit: 0.05, build: 0.15, click: 0.03, select: 0.04, tool: 0.04 };
    if (now - last < (minGap[name] ?? 0.02)) return;
    this.recent.set(key, now);
    if (this.recent.size > 40) this.recent.clear();
    const out = ctx.createGain();
    const vol = opts?.volume ?? 1;
    out.gain.value = vol;
    let node: AudioNode = out;
    if (opts?.pan && ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, opts.pan));
      out.connect(pan);
      node = pan;
    }
    node.connect(this.sfxBus);
    const t = now + 0.005;
    try {
      switch (name) {
        case 'click':
          this.tone(out, t, 620, 0.04, 'sine', 0.12, 380);
          break;
        case 'select':
        case 'tool':
          this.tone(out, t, 520, 0.07, 'triangle', 0.12, 760);
          break;
        case 'open':
          this.tone(out, t, 330, 0.09, 'sine', 0.1, 520);
          break;
        case 'close':
          this.tone(out, t, 420, 0.09, 'sine', 0.1, 260);
          break;
        case 'place':
          this.tone(out, t, 150, 0.12, 'sine', 0.24, 75);
          this.noise(out, t, 0.07, 0.12, 'lowpass', 700);
          break;
        case 'chop':
          this.noise(out, t, 0.07, 0.22, 'bandpass', 900, 0.9);
          this.tone(out, t, 190, 0.08, 'triangle', 0.2, 95);
          break;
        case 'mine':
          this.tone(out, t, 1250, 0.09, 'triangle', 0.13, 840);
          this.noise(out, t, 0.05, 0.14, 'highpass', 1800);
          break;
        case 'build':
          this.tone(out, t, 240, 0.06, 'triangle', 0.16, 160);
          this.noise(out, t, 0.05, 0.1, 'lowpass', 1200);
          break;
        case 'complete':
        case 'research':
          this.tone(out, t, 523.25, 0.22, 'triangle', 0.15, 523.25);
          this.tone(out, t + 0.11, 659.25, 0.24, 'triangle', 0.14, 659.25);
          if (name === 'research') this.tone(out, t + 0.22, 987.77, 0.3, 'sine', 0.12, 987.77);
          break;
        case 'error':
          this.tone(out, t, 180, 0.12, 'sawtooth', 0.08, 140);
          this.tone(out, t + 0.13, 150, 0.14, 'sawtooth', 0.07, 110);
          break;
        case 'shot':
          this.noise(out, t, 0.1, 0.3, 'bandpass', 1400, 0.6);
          this.tone(out, t, 160, 0.12, 'square', 0.12, 55);
          break;
        case 'shotHeavy':
          this.noise(out, t, 0.16, 0.36, 'lowpass', 900);
          this.tone(out, t, 110, 0.2, 'square', 0.16, 40);
          break;
        case 'hit':
          this.noise(out, t, 0.09, 0.2, 'lowpass', 500);
          this.tone(out, t, 120, 0.11, 'sine', 0.2, 65);
          break;
        case 'downed':
          this.tone(out, t, 440, 0.2, 'sawtooth', 0.08, 440);
          this.tone(out, t + 0.2, 330, 0.22, 'sawtooth', 0.08, 330);
          this.tone(out, t + 0.42, 220, 0.32, 'sawtooth', 0.07, 180);
          break;
        case 'heal':
          this.tone(out, t, 523.25, 0.25, 'sine', 0.12, 523.25);
          this.tone(out, t + 0.12, 783.99, 0.3, 'sine', 0.11, 783.99);
          this.tone(out, t + 0.24, 1046.5, 0.35, 'sine', 0.08, 1046.5);
          break;
        case 'cook':
          this.noise(out, t, 0.28, 0.12, 'highpass', 2200);
          break;
        case 'meal':
          this.tone(out, t, 880, 0.18, 'triangle', 0.1, 880);
          break;
        case 'day':
          this.tone(out, t, 293.66, 0.9, 'sine', 0.1, 293.66);
          this.tone(out, t + 0.1, 369.99, 0.9, 'sine', 0.09, 369.99);
          this.tone(out, t + 0.2, 440, 1.0, 'triangle', 0.07, 440);
          break;
        case 'night':
          this.tone(out, t, 220, 1.2, 'sine', 0.1, 196);
          this.tone(out, t + 0.3, 164.81, 1.3, 'sine', 0.08, 146.83);
          break;
        case 'raidHorn':
          this.tone(out, t, 138.59, 0.75, 'sawtooth', 0.13, 138.59);
          this.tone(out, t + 0.6, 110, 0.95, 'sawtooth', 0.15, 110);
          this.noise(out, t, 0.4, 0.06, 'lowpass', 400);
          break;
        case 'victory':
          [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => this.tone(out, t + i * 0.16, f, 0.6, 'triangle', 0.14, f));
          break;
        case 'defeat':
          [392, 349.23, 293.66, 220, 196].forEach((f, i) => this.tone(out, t + i * 0.24, f, 0.7, 'sine', 0.13, f));
          break;
        case 'reward':
          [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => this.tone(out, t + i * 0.075, f, 0.28, 'triangle', 0.12, f));
          break;
        case 'save':
          this.tone(out, t, 660, 0.12, 'sine', 0.1, 660);
          this.tone(out, t + 0.1, 880, 0.16, 'sine', 0.08, 880);
          break;
      }
    } catch {
      /* ignore */
    }
    window.setTimeout(() => {
      try {
        out.disconnect();
      } catch {
        /* noop */
      }
    }, 4000);
  }

  private tone(out: AudioNode, t: number, freq: number, dur: number, type: OscillatorType, vol: number, slideTo: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private noise(out: AudioNode, t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 0.7): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  dispose(): void {
    this.disposed = true;
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
    try {
      void this.ctx?.close();
    } catch {
      /* noop */
    }
    this.ctx = null;
  }
}

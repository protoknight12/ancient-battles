import { Ev, State } from '../sim/world';
import type { WorldView as World } from '../sim/view';
import type { Camera } from '../gpu/renderer';

/**
 * Battle sound. Every sound has a synthesised placeholder (Web Audio API), and any
 * of them can be replaced by your own recordings listed in public/audio/sounds.json.
 * One-shots come from the simulation's event list; hooves, footsteps and the
 * roar of the melee are driven by what is on screen each frame.
 */

/** Names of the replaceable sounds (keys in public/audio/sounds.json). */
export const SOUND_NAMES = [
  'clash', 'block', 'bow', 'crossbow', 'sling', 'javelin', 'arrow-hit', 'arrow-shield', 'arrow-miss',
  'death', 'shout', 'war-cry', 'horn', 'trumpet', 'hoof', 'step', 'ice-crack', 'splash',
  'battle-din', 'march-rumble', 'ambience-sea', 'ambience-wind', 'ambience-ice',
  'rifle', 'cannon', 'shell-burst', 'ram',
] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

type Vowel = [number, number];
const VOWELS: Vowel[] = [[800, 1200], [500, 900], [700, 1150], [400, 2000]];

export class BattleAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private voices = 0;
  private din!: GainNode;
  private dinFilter!: BiquadFilterNode;
  private rumble!: GainNode;
  private ambience: GainNode | null = null;
  private hoofAcc = 0;
  private stepAcc = 0;
  private shoutAcc = 0;
  private samples = new Map<string, AudioBuffer[]>();
  private sampleVolume: Record<string, number> = {};
  private ambienceKind: 'sea' | 'wind' | 'ice' | undefined;
  private dinSrc: AudioScheduledSourceNode | null = null;
  private rumbleSrc: AudioScheduledSourceNode | null = null;
  volume = 0.7;
  muted = false;

  /** Must be called from a user gesture (browsers block audio before one). */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.25;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Continuous layers: the din of melee and the low rumble of moving masses.
    this.din = ctx.createGain(); this.din.gain.value = 0;
    this.dinFilter = ctx.createBiquadFilter(); this.dinFilter.type = 'bandpass'; this.dinFilter.frequency.value = 900; this.dinFilter.Q.value = 0.6;
    this.din.connect(this.master);
    this.dinSrc = this.loopNoise(); this.dinSrc.connect(this.dinFilter).connect(this.din);
    this.rumble = ctx.createGain(); this.rumble.gain.value = 0;
    this.rumble.connect(this.master);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
    this.rumbleSrc = this.loopNoise(); this.rumbleSrc.connect(lp).connect(this.rumble);
    void this.loadSamples();
  }

  /** Loads the recordings listed in public/audio/sounds.json; unlisted sounds stay synthesised. */
  private async loadSamples() {
    const ctx = this.ctx!;
    const dir = `${import.meta.env.BASE_URL}audio/`;
    let manifest: Record<string, unknown>;
    try {
      const r = await fetch(dir + 'sounds.json');
      if (!r.ok) return;
      manifest = await r.json();
    } catch (e) {
      console.warn('public/audio/sounds.json could not be read:', e);
      return;
    }
    const vol = manifest.volume;
    if (vol && typeof vol === 'object') this.sampleVolume = vol as Record<string, number>;
    const jobs: Promise<void>[] = [];
    for (const name of SOUND_NAMES) {
      const entry = manifest[name];
      const files = (Array.isArray(entry) ? entry : typeof entry === 'string' ? [entry] : []).filter((f): f is string => typeof f === 'string' && f.length > 0);
      if (!files.length) continue;
      jobs.push(Promise.all(files.map(async (f) => {
        try {
          const r = await fetch(dir + f);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return await ctx.decodeAudioData(await r.arrayBuffer());
        } catch (e) {
          console.warn(`Sound "${name}": could not load public/audio/${f}`, e);
          return null;
        }
      })).then((bufs) => {
        const ok = bufs.filter((b): b is AudioBuffer => !!b);
        if (ok.length) this.samples.set(name, ok);
      }));
    }
    await Promise.all(jobs);
    // Swap the continuous layers over to recordings where there are some.
    const din = this.samples.get('battle-din')?.[0];
    if (din) { this.dinSrc?.stop(); this.dinSrc = this.loopBuffer(din, this.din, 'battle-din'); }
    const rumble = this.samples.get('march-rumble')?.[0];
    if (rumble) { this.rumbleSrc?.stop(); this.rumbleSrc = this.loopBuffer(rumble, this.rumble, 'march-rumble'); }
    if (this.ambienceKind) this.setAmbience(this.ambienceKind);
  }

  private loopBuffer(buf: AudioBuffer, dest: AudioNode, name: string): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const g = ctx.createGain(); g.gain.value = 2.5 * (this.sampleVolume[name] ?? 1);
    s.connect(g).connect(dest);
    s.start(0, Math.random() * buf.duration);
    return s;
  }

  /** Plays a random recording of this sound if there is one. Returns false to fall back to the synth. */
  private sample(name: SoundName, pan: number, gain: number): boolean {
    const list = this.samples.get(name);
    if (!list) return false;
    const buf = list[(Math.random() * list.length) | 0];
    const g = this.out(pan, gain * (this.sampleVolume[name] ?? 1), buf.duration);
    if (!g) return true;
    const s = this.ctx!.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = 0.94 + Math.random() * 0.12; // small pitch spread so repeats don't sound identical
    s.connect(g);
    s.start();
    return true;
  }

  suspend() { void this.ctx?.suspend(); }

  setVolume(v: number, muted: boolean) {
    this.volume = v; this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : v, this.ctx.currentTime, 0.05);
  }

  /** Background bed for the scenario: surf, wind, or wind over ice. */
  setAmbience(kind: 'sea' | 'wind' | 'ice' | undefined) {
    this.ambienceKind = kind;
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.ambience?.disconnect();
    this.ambience = null;
    if (!kind) return;
    const g = ctx.createGain(); g.gain.value = 0.0;
    g.connect(this.master);
    const rec = this.samples.get(`ambience-${kind}`)?.[0];
    if (rec) {
      g.gain.value = 0.5;
      this.loopBuffer(rec, g, `ambience-${kind}`);
      this.ambience = g;
      return;
    }
    const src = this.loopNoise();
    const f = ctx.createBiquadFilter();
    const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
    if (kind === 'sea') {
      f.type = 'lowpass'; f.frequency.value = 500;
      lfo.frequency.value = 0.12; lfoGain.gain.value = 0.05;
      g.gain.value = 0.07;
    } else {
      f.type = 'bandpass'; f.frequency.value = kind === 'ice' ? 700 : 450; f.Q.value = 0.8;
      lfo.frequency.value = 0.07; lfoGain.gain.value = 0.025;
      g.gain.value = 0.04;
    }
    lfo.connect(lfoGain).connect(g.gain);
    lfo.start();
    src.connect(f).connect(g);
    this.ambience = g;
  }

  private loopNoise(): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise; s.loop = true;
    s.loopStart = Math.random(); s.start(0, Math.random() * 1.5);
    return s;
  }

  // --------------------------------------------------------------- building blocks

  private out(pan: number, gain: number, dur: number): GainNode | null {
    if (!this.ctx || this.voices > 56) return null;
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = gain;
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p).connect(this.master);
    this.voices++;
    setTimeout(() => { this.voices--; g.disconnect(); p.disconnect(); }, (dur + 0.2) * 1000);
    return g;
  }

  private burst(dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q = 1, peak = 1, freqEnd?: number) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  private tone(dest: AudioNode, t: number, dur: number, type: OscillatorType, f0: number, f1: number, peak: number, attack = 0.002) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /** A voice through two formant filters: shouts, screams, battle cries. */
  private vocal(dest: AudioNode, t: number, dur: number, f0: number, fall: number, vowel: Vowel, peak: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (1 + 0.08 * Math.random()), t + dur * 0.3);
    o.frequency.exponentialRampToValueAtTime(f0 * fall, t + dur);
    const vib = ctx.createOscillator(), vg = ctx.createGain();
    vib.frequency.value = 5 + Math.random() * 3; vg.gain.value = f0 * 0.03;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.06);
    g.gain.setValueAtTime(peak, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [fr, q] of [[vowel[0], 6], [vowel[1], 8]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = q;
      o.connect(bp).connect(g);
    }
    g.connect(dest);
    o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
  }

  // --------------------------------------------------------------- sounds

  clash(pan: number, gain: number) {
    if (this.sample('clash', pan, gain)) return;
    const g = this.out(pan, gain, 0.5); if (!g) return;
    const t = this.ctx!.currentTime, base = 1700 + Math.random() * 1200;
    for (const [r, a] of [[1, 0.25], [1.47, 0.18], [2.09, 0.12], [2.76, 0.08]]) this.tone(g, t, 0.18 + Math.random() * 0.25, 'sine', base * r, base * r * 0.98, a);
    this.burst(g, t, 0.03, 'highpass', 3000, 0.7, 0.6);
  }

  block(pan: number, gain: number) {
    if (this.sample('block', pan, gain)) return;
    const g = this.out(pan, gain, 0.2); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.09, 'lowpass', 700 + Math.random() * 300, 1, 0.9);
    this.tone(g, t, 0.12, 'sine', 160 + Math.random() * 40, 70, 0.5);
  }

  bow(pan: number, gain: number) {
    if (this.sample('bow', pan, gain)) return;
    const g = this.out(pan, gain, 0.4); if (!g) return;
    const t = this.ctx!.currentTime;
    this.tone(g, t, 0.12, 'triangle', 240 + Math.random() * 60, 110, 0.35);
    this.burst(g, t + 0.01, 0.32, 'bandpass', 2600, 2, 0.25, 700);
  }

  crossbow(pan: number, gain: number) {
    if (this.sample('crossbow', pan, gain)) return;
    const g = this.out(pan, gain, 0.3); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.035, 'highpass', 2000, 0.7, 0.8);
    this.tone(g, t, 0.08, 'square', 95, 60, 0.25);
    this.burst(g, t + 0.02, 0.2, 'bandpass', 1800, 2, 0.2, 900);
  }

  sling(pan: number, gain: number) {
    if (this.sample('sling', pan, gain)) return;
    const g = this.out(pan, gain, 0.4); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.28, 'bandpass', 500, 3, 0.3, 900);
    this.burst(g, t + 0.26, 0.04, 'highpass', 2500, 1, 0.5);
  }

  javelin(pan: number, gain: number) {
    if (this.sample('javelin', pan, gain)) return;
    const g = this.out(pan, gain, 0.5); if (!g) return;
    this.burst(g, this.ctx!.currentTime, 0.45, 'bandpass', 900, 1.5, 0.35, 300);
  }

  /** A rifle shot: sharp crack with a short echo. */
  rifle(pan: number, gain: number) {
    if (this.sample('rifle', pan, gain)) return;
    const g = this.out(pan, gain, 0.5); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.05, 'highpass', 1400 + Math.random() * 600, 0.7, 1.0);
    this.burst(g, t + 0.01, 0.18, 'lowpass', 900, 0.8, 0.45, 300);
    this.burst(g, t + 0.12 + Math.random() * 0.1, 0.25, 'lowpass', 600, 0.7, 0.12, 200);
  }

  /** A field gun firing: deep boom that rolls away. */
  cannon(pan: number, gain: number) {
    if (this.sample('cannon', pan, gain)) return;
    const g = this.out(pan, gain, 1.8); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.08, 'lowpass', 2500, 0.7, 0.9);
    this.tone(g, t, 0.6, 'sine', 70 + Math.random() * 15, 32, 1.0);
    this.burst(g, t + 0.02, 1.6, 'lowpass', 260, 0.8, 0.7, 60);
  }

  /** A shell bursting. */
  shellBurst(pan: number, gain: number) {
    if (this.sample('shell-burst', pan, gain)) return;
    const g = this.out(pan, gain, 1.2); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.05, 'highpass', 1800, 0.7, 0.8);
    this.burst(g, t, 0.9, 'lowpass', 500, 0.9, 0.8, 90);
    this.tone(g, t, 0.35, 'sine', 95, 40, 0.6);
  }

  /** A bronze beak going into a hull: a heavy wooden crunch, splintering and water. */
  ram(pan: number, gain: number) {
    if (this.sample('ram', pan, gain)) return;
    const g = this.out(pan, gain, 1.4); if (!g) return;
    const t = this.ctx!.currentTime;
    this.tone(g, t, 0.45, 'sine', 80 + Math.random() * 30, 38, 1.0);
    this.burst(g, t, 0.12, 'bandpass', 700, 1.2, 0.9);
    for (let k = 0; k < 5; k++) this.burst(g, t + 0.05 + Math.random() * 0.45, 0.03, 'bandpass', 1400 + Math.random() * 1800, 5, 0.5);
    this.burst(g, t + 0.1, 0.9, 'lowpass', 900, 0.7, 0.35, 200);
  }

  impact(kind: Ev, pan: number, gain: number) {
    if (this.sample(kind === Ev.ArrowShield ? 'arrow-shield' : kind === Ev.ArrowFlesh ? 'arrow-hit' : 'arrow-miss', pan, gain)) return;
    const g = this.out(pan, gain, 0.15); if (!g) return;
    const t = this.ctx!.currentTime;
    if (kind === Ev.ArrowShield) { this.tone(g, t, 0.06, 'sine', 700 + Math.random() * 200, 500, 0.35); this.burst(g, t, 0.04, 'bandpass', 1600, 2, 0.5); }
    else if (kind === Ev.ArrowFlesh) this.burst(g, t, 0.06, 'lowpass', 450, 1, 0.7);
    else this.burst(g, t, 0.03, 'lowpass', 1200, 1, 0.15);
  }

  death(pan: number, gain: number) {
    if (this.sample('death', pan, gain)) return;
    const g = this.out(pan, gain, 0.9); if (!g) return;
    const t = this.ctx!.currentTime;
    if (Math.random() < 0.55) this.vocal(g, t, 0.35 + Math.random() * 0.4, 260 + Math.random() * 180, 0.6, VOWELS[(Math.random() * 3) | 0], 0.5);
    else this.vocal(g, t, 0.18, 110 + Math.random() * 50, 0.7, VOWELS[1], 0.6);
  }

  iceCrack(pan: number, gain: number) {
    if (this.sample('ice-crack', pan, gain)) return;
    const g = this.out(pan, gain, 1.2); if (!g) return;
    const t = this.ctx!.currentTime;
    this.tone(g, t, 0.35, 'sine', 3200, 250, 0.4);
    this.tone(g, t + 0.05, 0.3, 'sine', 2400, 180, 0.25);
    this.burst(g, t, 0.08, 'highpass', 1500, 0.7, 0.7);
    this.tone(g, t, 0.9, 'sine', 55, 35, 0.6, 0.01);
  }

  splash(pan: number, gain: number) {
    if (this.sample('splash', pan, gain)) return;
    const g = this.out(pan, gain, 0.9); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.7, 'bandpass', 900, 0.8, 0.8, 300);
    for (let k = 0; k < 4; k++) this.tone(g, t + 0.15 + k * 0.09 * Math.random(), 0.05, 'sine', 500 + Math.random() * 600, 1200, 0.15);
  }

  cry(pan: number, gain: number, voices = 10) {
    if (this.sample('war-cry', pan, gain)) return;
    const g = this.out(pan, gain, 2.2); if (!g) return;
    const t = this.ctx!.currentTime;
    for (let k = 0; k < voices; k++) {
      this.vocal(g, t + Math.random() * 0.3, 1.3 + Math.random() * 0.6, 140 + Math.random() * 120, 0.85, Math.random() < 0.5 ? VOWELS[0] : VOWELS[2], 0.12);
    }
  }

  horn(pan: number, gain: number) {
    if (this.sample('horn', pan, gain)) return;
    const g = this.out(pan, gain, 2.6); if (!g) return;
    const ctx = this.ctx!, t = ctx.currentTime;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(g);
    for (const [start, dur, f] of [[0, 0.9, 110], [1.0, 1.4, 110 * 1.5]]) {
      for (const mul of [1, 2.005]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * mul;
        const e = ctx.createGain();
        e.gain.setValueAtTime(0.0001, t + start); e.gain.exponentialRampToValueAtTime(0.25 / mul, t + start + 0.15);
        e.gain.setValueAtTime(0.25 / mul, t + start + dur - 0.2); e.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
        o.connect(e).connect(lp); o.start(t + start); o.stop(t + start + dur + 0.05);
      }
    }
  }

  trumpet(pan: number, gain: number) {
    if (this.sample('trumpet', pan, gain)) return;
    const g = this.out(pan, gain, 1.6); if (!g) return;
    const ctx = this.ctx!, t = ctx.currentTime;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 0.7; bp.connect(g);
    for (const [start, dur] of [[0, 0.25], [0.32, 0.25], [0.64, 0.8]]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 349;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, t + start); e.gain.exponentialRampToValueAtTime(0.3, t + start + 0.03);
      e.gain.setValueAtTime(0.3, t + start + dur - 0.05); e.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(e).connect(bp); o.start(t + start); o.stop(t + start + dur + 0.05);
    }
  }

  private hoof(pan: number, gain: number) {
    if (this.sample('hoof', pan, gain)) return;
    const g = this.out(pan, gain, 0.1); if (!g) return;
    const t = this.ctx!.currentTime;
    this.burst(g, t, 0.05, 'lowpass', 300, 1, 0.9);
    this.tone(g, t, 0.06, 'sine', 90, 50, 0.5);
  }

  private step(pan: number, gain: number) {
    if (this.sample('step', pan, gain)) return;
    const g = this.out(pan, gain, 0.08); if (!g) return;
    this.burst(g, this.ctx!.currentTime, 0.04, 'bandpass', 350 + Math.random() * 300, 1.2, 0.6);
  }

  // --------------------------------------------------------------- per frame

  /** Plays this frame's events and updates the continuous layers. */
  update(world: World, cam: Camera, vw: number, vh: number, dt: number, running: boolean) {
    if (!this.ctx || this.ctx.state !== 'running') { world.evCount = 0; return; }
    const halfW = vw / 2 / cam.zoom, halfH = vh / 2 / cam.zoom;
    // Closer view, louder detail.
    const near = Math.max(0.12, Math.min(1, cam.zoom / 6));
    const panOf = (x: number) => (x - cam.x) / halfW;
    const inView = (x: number, y: number) => Math.abs(x - cam.x) < halfW * 1.3 && Math.abs(y - cam.y) < halfH * 1.3;

    // Bucket events by type; play a few of each, louder when there are many.
    const buckets = new Map<Ev, number[]>();
    for (let k = 0; k < world.evCount; k++) {
      const x = world.evX[k], y = world.evY[k], type = world.evType[k] as Ev;
      const global = type === Ev.Horn || type === Ev.Cry || type === Ev.Trumpet;
      if (!global && !inView(x, y)) continue;
      let b = buckets.get(type);
      if (!b) buckets.set(type, (b = []));
      b.push(x);
    }
    world.evCount = 0;
    for (const [type, xs] of buckets) {
      const n = xs.length;
      const cap = type === Ev.Death || type === Ev.Cannon || type === Ev.Shell ? 2 : type === Ev.Horn || type === Ev.Cry ? 1 : 3;
      const play = Math.min(n, cap);
      const crowd = Math.min(2.5, 1 + Math.log10(n));
      for (let k = 0; k < play; k++) {
        const x = xs[(Math.random() * n) | 0], pan = panOf(x) * 0.8;
        const g = near * crowd / play;
        switch (type) {
          case Ev.HitMetal: this.clash(pan, 0.35 * g); break;
          case Ev.HitBlock: this.block(pan, 0.5 * g); break;
          case Ev.Bow: this.bow(pan, 0.45 * g); break;
          case Ev.Crossbow: this.crossbow(pan, 0.45 * g); break;
          case Ev.Sling: this.sling(pan, 0.4 * g); break;
          case Ev.Javelin: this.javelin(pan, 0.45 * g); break;
          case Ev.ArrowFlesh: case Ev.ArrowShield: case Ev.ArrowGround: this.impact(type, pan, 0.45 * g); break;
          case Ev.Death: this.death(pan, 0.4 * g); break;
          case Ev.IceCrack: this.iceCrack(pan, 0.7 * Math.max(0.4, near)); break;
          case Ev.Splash: this.splash(pan, 0.6 * g); break;
          case Ev.Cry: this.cry(Math.max(-0.6, Math.min(0.6, pan)), 0.5 * Math.max(0.35, near)); break;
          case Ev.Horn: this.horn(Math.max(-0.6, Math.min(0.6, pan)), 0.35); break;
          case Ev.Trumpet: this.trumpet(0, 0.3); break;
          // Gunfire carries much further than the clash of blades.
          case Ev.Rifle: this.rifle(pan, 0.4 * Math.max(0.35, near) * crowd / play); break;
          case Ev.Cannon: this.cannon(pan, 0.6 * Math.max(0.5, near)); break;
          case Ev.Ram: this.ram(pan, 0.6 * Math.max(0.3, near)); break;
          case Ev.Shell: this.shellBurst(pan, 0.5 * Math.max(0.4, near)); break;
        }
      }
    }

    // Continuous layers from what is on screen.
    let galloping = 0, marching = 0, fighting = 0, gx = 0, mx = 0;
    for (let i = 0; i < world.n; i++) {
      const st = world.state[i];
      if (st !== State.Active && st !== State.Routing) continue;
      const x = world.x[i], y = world.y[i];
      if (!inView(x, y)) continue;
      const sp = Math.hypot(world.vx[i], world.vy[i]);
      const mounted = world.typeList[world.type[i]].mount !== 'none';
      if (mounted && sp > 2.2) { galloping++; gx += x; }
      else if (!mounted && sp > 0.6) { marching++; mx += x; }
      if (world.tgt[i] >= 0) fighting++;
    }
    const t = this.ctx.currentTime;
    if (running) {
      this.hoofAcc += Math.min(galloping, 30) * 3.5 * dt;
      while (this.hoofAcc >= 1) { this.hoofAcc--; this.hoof(panOf(gx / Math.max(1, galloping)) * 0.7 + (Math.random() - 0.5) * 0.4, 0.22 * near); }
      this.stepAcc += Math.min(marching, 40) * 1.2 * dt;
      while (this.stepAcc >= 1) { this.stepAcc--; this.step(panOf(mx / Math.max(1, marching)) * 0.7 + (Math.random() - 0.5) * 0.5, 0.12 * near); }
      // Occasional shouts from the press.
      this.shoutAcc += Math.min(fighting, 200) * 0.02 * dt;
      while (this.shoutAcc >= 1) { this.shoutAcc--; if (this.sample('shout', (Math.random() - 0.5) * 1.2, 0.15 * near)) continue; const g = this.out((Math.random() - 0.5) * 1.2, 0.15 * near, 1); if (g) this.vocal(g, t, 0.4 + Math.random() * 0.5, 130 + Math.random() * 140, 0.8, VOWELS[(Math.random() * 4) | 0], 0.4); }
    }
    const dinLevel = running ? Math.min(0.22, Math.log10(1 + fighting) * 0.08) * (0.4 + 0.6 * near) : 0;
    this.din.gain.setTargetAtTime(dinLevel, t, 0.3);
    this.dinFilter.frequency.setTargetAtTime(700 + Math.min(fighting, 300) * 2, t, 0.5);
    const rumbleLevel = running ? Math.min(0.5, Math.sqrt(galloping * 3 + marching) * 0.02) : 0;
    this.rumble.gain.setTargetAtTime(rumbleLevel, t, 0.3);
  }
}

/**
 * A generated soundscape (no recordings, so no licensing) that follows what's
 * on screen: traffic on busy roads, a murmur where people are, wok clatter
 * by hawker centres, muffled music near the bars at night, birds and
 * crickets in parks, water by rivers and harbours, waves at the beach. Each
 * city adds a few accents of its own (a koel at dawn in Singapore, crossing
 * chirps in Tokyo, gulls and ferry horns in Sydney, bicycle bells in
 * Shanghai, distant horns in New York). All synthesised with Web Audio, and
 * only after the person chooses to turn sound on.
 */
import type { Accent } from './culture/themes.ts';
import type { ViewMix } from './world.ts';

export type Channel = 'rain' | 'city' | 'people' | 'nature' | 'music';

export const CHANNEL_LABELS: Record<Channel, string> = { rain: 'Rain', city: 'City', people: 'People', nature: 'Nature', music: 'Lo-fi' };

type Layer = 'hum' | 'murmur' | 'clatter' | 'club' | 'leaves' | 'water' | 'waves';

const QUIET: ViewMix = { traffic: 0.3, people: 0.3, nature: 0.2, water: 0, beach: 0, nightlife: 0, hawker: 0, trains: 0, boats: 0 };

export class Soundscape {
  private ac?: AudioContext;
  private master?: GainNode;
  private ch = {} as Record<Channel, GainNode>;
  private layer = {} as Record<Layer, GainNode>;
  private rainBed?: GainNode;
  private levels: Record<Channel, number> = { rain: 0.8, city: 0.5, people: 0.4, nature: 0.55, music: 0.25 };
  private weather = { kind: 'none' as 'rain' | 'snow' | 'none', intensity: 0 };
  private dark = 0;
  private view: ViewMix = QUIET;
  private accents: Accent[] = [];
  running = false;
  /** A busker's guitar, as loud as it is close on screen (0 … 1). */
  private busker = 0;

  /** Must be called from a click or key press. */
  async start(): Promise<void> {
    if (this.ac) {
      await this.ac.resume();
      this.running = true;
      return;
    }
    const ac = new AudioContext();
    this.ac = ac;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    this.master = ac.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(comp).connect(ac.destination);
    for (const c of Object.keys(CHANNEL_LABELS) as Channel[]) {
      this.ch[c] = ac.createGain();
      this.ch[c].connect(this.master);
    }
    const into: Record<Layer, Channel> = { hum: 'city', murmur: 'people', clatter: 'people', club: 'people', leaves: 'nature', water: 'nature', waves: 'nature' };
    for (const [l, c] of Object.entries(into) as [Layer, Channel][]) {
      this.layer[l] = ac.createGain();
      this.layer[l].gain.value = 0;
      this.layer[l].connect(this.ch[c]);
    }
    this.buildRain();
    this.buildCity();
    this.buildPeople();
    this.buildNature();
    this.buildMusic();
    this.buildBusker();
    this.running = true;
    this.apply();
  }

  async pause(): Promise<void> {
    this.running = false;
    await this.ac?.suspend();
  }

  setLevel(c: Channel, v: number): void {
    this.levels[c] = v;
    this.apply();
  }

  level(c: Channel): number {
    return this.levels[c];
  }

  /** Follow the scene: weather, darkness, what's on screen, and the city's own accents. */
  setScene(weather: { kind: 'rain' | 'snow' | 'none'; intensity: number }, dark: number, view: ViewMix, accents: Accent[]): void {
    this.weather = weather;
    this.dark = dark;
    this.view = view;
    this.accents = accents;
    this.apply();
  }

  /** A soft three-note chime (a focus session is done). */
  chime(): void {
    if (!this.ac || !this.running) return;
    const out = this.panned(this.ch.music, 0);
    const t = this.ac.currentTime + 0.05;
    [76, 79, 84].forEach((m, i) => {
      const f = 440 * 2 ** ((m - 69) / 12);
      this.tone(out, 'sine', f, f, t + i * 0.28, 2.2, 0.09);
      this.tone(out, 'sine', f * 2, f * 2, t + i * 0.28, 0.8, 0.02);
    });
  }

  setBusker(level: number): void {
    this.busker = Math.max(0, Math.min(1, level));
  }

  /** A gentle fingerpicked guitar: C, Am, F, G, one note at a time, plucked. */
  private buildBusker(): void {
    const ac = this.ac!;
    const out = this.filter('lowpass', 2600);
    out.connect(this.ch.people);
    const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
    const chords = [
      [48, 55, 60, 64, 67, 64],
      [45, 52, 57, 60, 64, 60],
      [41, 48, 53, 57, 60, 57],
      [43, 50, 55, 59, 62, 59],
    ];
    let step = 0;
    this.every(300, 330, () => {
      if (this.busker < 0.02) return;
      const chord = chords[Math.floor(step / 12) % chords.length];
      const note = chord[step % chord.length];
      step++;
      const at = ac.currentTime + 0.02;
      this.tone(out, 'triangle', hz(note), hz(note) * 0.998, at, 1.4, 0.07 * this.busker);
      this.tone(out, 'sine', hz(note) * 2, hz(note) * 2, at, 0.5, 0.015 * this.busker);
    });
  }

  /** A firework: a soft low thump and sometimes a crackle. `near` 0 … 1, `pan` -1 … 1, `delay` in seconds. */
  boom(near: number, pan: number, delay = 0): void {
    if (!this.ac || !this.running) return;
    const at = this.ac.currentTime + 0.05 + delay;
    const out = this.panned(this.ch.city, pan);
    const thump = this.noise('brown');
    thump.connect(this.filter('lowpass', 160)).connect(this.envelope(0.6 * near, 0.008, 1.3, at)).connect(out);
    thump.stop(at + 1.5);
    this.tone(out, 'sine', 85, 38, at, 0.7, 0.3 * near);
    if (Math.random() < 0.5) {
      const crackle = this.noise('white');
      crackle.connect(this.filter('highpass', 3500)).connect(this.envelope(0.045 * near, 0.25, 1.1, at + 0.35)).connect(out);
      crackle.stop(at + 1.9);
    }
  }

  private has(a: Accent): boolean {
    return this.accents.includes(a);
  }

  private apply(): void {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 1.2);
    const v = this.view;
    const day = 1 - this.dark;
    const night = Math.max(0, (this.dark - 0.5) * 2);
    // Rain only sounds when it rains; a light hush of wind when it snows.
    const rain = this.weather.kind === 'rain' ? 0.25 + this.weather.intensity * 0.75 : this.weather.kind === 'snow' ? 0.15 : 0;
    set(this.ch.rain, this.levels.rain * rain);
    set(this.ch.city, this.levels.city);
    set(this.ch.people, this.levels.people);
    set(this.ch.nature, this.levels.nature);
    set(this.ch.music, this.levels.music);
    set(this.layer.hum, 0.15 + 0.85 * v.traffic * (1 - this.dark * 0.4));
    set(this.layer.murmur, 0.08 + 0.92 * v.people);
    set(this.layer.clatter, v.hawker * (0.3 + 0.7 * day));
    set(this.layer.club, v.nightlife * night);
    set(this.layer.leaves, v.nature * 0.8 * (1 - 0.6 * rain));
    set(this.layer.water, Math.max(v.water, v.boats * 0.5));
    set(this.layer.waves, v.beach);
    if (this.rainBed) set(this.rainBed, this.weather.kind === 'snow' ? 0.2 : 0.55);
  }

  /* ---------- building blocks ---------- */

  private buffers: Partial<Record<'white' | 'pink' | 'brown', AudioBuffer>> = {};

  /** A looping noise source. Buffers are made once and reused from random offsets. */
  private noise(kind: 'white' | 'pink' | 'brown'): AudioBufferSourceNode {
    const ac = this.ac!;
    let buf = this.buffers[kind];
    if (!buf) {
      buf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'white') d[i] = w;
        else if (kind === 'pink') {
          b0 = 0.99765 * b0 + w * 0.099046;
          b1 = 0.963 * b1 + w * 0.2965164;
          b2 = 0.57 * b2 + w * 1.0526913;
          d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
        } else {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.5;
        }
      }
      this.buffers[kind] = buf;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start(0, Math.random() * buf.duration);
    return src;
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ac!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private panned(to: AudioNode, pan = Math.random() * 1.6 - 0.8): StereoPannerNode {
    const p = this.ac!.createStereoPanner();
    p.pan.value = pan;
    p.connect(to);
    return p;
  }

  /** Repeats `fn` at random intervals while the sound is running. */
  private every(minMs: number, maxMs: number, fn: () => void): void {
    const tick = () => {
      if (this.running && this.ac?.state === 'running') fn();
      window.setTimeout(tick, minMs + Math.random() * (maxMs - minMs));
    };
    tick();
  }

  private envelope(peak: number, attack: number, decay: number, at = this.ac!.currentTime): GainNode {
    const g = this.ac!.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    return g;
  }

  /** A short tone with a pitch glide. */
  private tone(to: AudioNode, type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number): void {
    const o = this.ac!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
    o.connect(this.envelope(peak, Math.min(0.02, dur / 4), dur, at)).connect(to);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  private chance(p: number): boolean {
    return Math.random() < p;
  }

  /* ---------- rain ---------- */

  private buildRain(): void {
    const ac = this.ac!;
    this.rainBed = ac.createGain();
    this.noise('white').connect(this.filter('highpass', 500)).connect(this.filter('lowpass', 6500)).connect(this.rainBed).connect(this.ch.rain);
    // Individual drops on leaves and windows.
    this.every(35, 140, () => {
      if (this.weather.kind !== 'rain' || !this.chance(0.3 + this.weather.intensity * 0.7)) return;
      const src = this.noise('white');
      src.connect(this.filter('bandpass', 2200 + Math.random() * 4000, 6)).connect(this.envelope(0.08 + Math.random() * 0.08, 0.002, 0.05 + Math.random() * 0.05)).connect(this.panned(this.ch.rain, Math.random() * 2 - 1));
      src.stop(ac.currentTime + 0.2);
    });
  }

  /* ---------- city: traffic hum, cars passing, trains, and the city's accents ---------- */

  private buildCity(): void {
    const ac = this.ac!;
    this.noise('brown').connect(this.filter('lowpass', 320)).connect(this.layer.hum);
    // A car passing left to right (or right to left) now and then.
    this.every(1500, 7000, () => {
      if (!this.chance(0.15 + this.view.traffic * 0.85)) return;
      const t = ac.currentTime;
      const dur = 2.5 + Math.random() * 2;
      const src = this.noise('pink');
      const bp = this.filter('bandpass', 300, 1.5);
      bp.frequency.setValueAtTime(280, t);
      bp.frequency.linearRampToValueAtTime(700 + Math.random() * 300, t + dur / 2);
      bp.frequency.linearRampToValueAtTime(260, t + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.3 * (0.4 + this.view.traffic), t + dur / 2);
      g.gain.linearRampToValueAtTime(0, t + dur);
      const pan = ac.createStereoPanner();
      const dir = Math.random() < 0.5 ? -1 : 1;
      pan.pan.setValueAtTime(-0.8 * dir, t);
      pan.pan.linearRampToValueAtTime(0.8 * dir, t + dur);
      src.connect(bp).connect(g).connect(pan).connect(this.ch.city);
      src.stop(t + dur + 0.1);
    });
    // A train rumbling past.
    this.every(4000, 9000, () => {
      if (!this.chance(this.view.trains)) return;
      const t = ac.currentTime;
      const src = this.noise('brown');
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.5, t + 2.5);
      g.gain.linearRampToValueAtTime(0, t + 6);
      src.connect(this.filter('lowpass', 220)).connect(g).connect(this.panned(this.ch.city));
      src.stop(t + 6.2);
    });
    // New York: a distant horn.
    this.every(6000, 20000, () => {
      if (!this.has('horns') || !this.chance(this.view.traffic * 0.8)) return;
      const t = ac.currentTime;
      const out = this.panned(this.ch.city);
      const lp = this.filter('lowpass', 1100);
      lp.connect(out);
      for (const f of [392, 494]) {
        const o = ac.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        o.connect(this.envelope(0.025, 0.02, 0.35, t)).connect(lp);
        o.start(t);
        o.stop(t + 0.45);
      }
    });
    // Tokyo: the gentle electronic chirp of a pedestrian crossing.
    this.every(9000, 22000, () => {
      if (!this.has('crossing') || this.dark > 0.7 || !this.chance(0.3 + this.view.traffic)) return;
      const out = this.panned(this.ch.city);
      for (let k = 0; k < 6; k++) {
        const at = ac.currentTime + k * 0.5;
        this.tone(out, 'sine', 2600, 1900, at, 0.09, 0.03);
        this.tone(out, 'sine', 2600, 1900, at + 0.16, 0.09, 0.03);
      }
    });
    // Sydney and Shanghai: a ferry's horn across the water.
    this.every(25000, 60000, () => {
      if (!this.has('ferry-horn') || !this.chance(this.view.water + this.view.boats)) return;
      const t = ac.currentTime;
      const lp = this.filter('lowpass', 600);
      lp.connect(this.panned(this.ch.city));
      for (const f of [110, 165]) {
        const o = ac.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const g = ac.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.05, t + 0.3);
        g.gain.setValueAtTime(0.05, t + 1.4);
        g.gain.linearRampToValueAtTime(0, t + 1.9);
        o.connect(g).connect(lp);
        o.start(t);
        o.stop(t + 2);
      }
    });
  }

  /* ---------- people: murmur, cups, hawker clatter, music from the bars ---------- */

  private buildPeople(): void {
    const ac = this.ac!;
    // Murmur: bands of soft noise that rise and fall like conversation.
    for (const [freq, pan] of [
      [420, -0.5],
      [900, 0.3],
      [1700, -0.1],
      [650, 0.6],
    ] as [number, number][]) {
      const g = ac.createGain();
      g.gain.value = 0;
      this.noise('pink').connect(this.filter('bandpass', freq, 1.4)).connect(g).connect(this.panned(this.layer.murmur, pan));
      this.every(120, 420, () => g.gain.setTargetAtTime(Math.random() < 0.25 ? 0.02 : 0.08 + Math.random() * 0.22, ac.currentTime, 0.08));
    }
    // A cup set down on a saucer.
    this.every(5000, 16000, () => {
      if (!this.chance(0.3 + this.view.people)) return;
      const t = ac.currentTime;
      const out = this.panned(this.layer.murmur);
      for (const f of [2600 + Math.random() * 600, 3900 + Math.random() * 700]) this.tone(out, 'sine', f, f, t, 0.35, 0.035);
    });
    // Hawker centres: a wok's sizzle and the clink of bowls and ladles.
    this.every(700, 2500, () => {
      const t = ac.currentTime;
      if (this.chance(0.5)) {
        const src = this.noise('white');
        src.connect(this.filter('highpass', 2800)).connect(this.envelope(0.07, 0.05, 0.6 + Math.random())).connect(this.panned(this.layer.clatter));
        src.stop(t + 2);
      } else {
        const out = this.panned(this.layer.clatter);
        const base = 1400 + Math.random() * 1600;
        this.tone(out, 'triangle', base, base * 0.98, t, 0.18, 0.05);
        this.tone(out, 'sine', base * 1.53, base * 1.5, t + 0.01, 0.12, 0.03);
      }
    });
    // Music through a bar's walls: a soft kick and bass, low-passed.
    const club = this.filter('lowpass', 240);
    club.connect(this.layer.club);
    const bass = [41, 41, 44, 39];
    let beat = 0;
    this.every(480, 480, () => {
      const t = ac.currentTime + 0.02;
      this.tone(club, 'sine', 130, 45, t, 0.16, 0.5);
      if (beat % 2 === 1) {
        const f = 440 * 2 ** ((bass[Math.floor(beat / 4) % bass.length] - 69) / 12);
        this.tone(club, 'sawtooth', f, f, t, 0.22, 0.12);
      }
      beat++;
    });
  }

  /* ---------- nature: leaves, birds, crickets, cicadas, water, waves, gulls ---------- */

  private buildNature(): void {
    const ac = this.ac!;
    // Leaves rustling in the breeze.
    const rustle = ac.createGain();
    rustle.gain.value = 0.2;
    this.noise('pink').connect(this.filter('bandpass', 2400, 0.5)).connect(rustle).connect(this.layer.leaves);
    this.every(800, 2500, () => rustle.gain.setTargetAtTime(0.08 + Math.random() * 0.3, ac.currentTime, 0.6));
    // Little birds by day: short phrases of quick chirps.
    this.every(900, 3500, () => {
      if (this.dark > 0.55 || !this.chance(0.2 + this.view.nature)) return;
      const out = this.panned(this.ch.nature);
      const g = ac.createGain();
      g.gain.value = 0.2 + this.view.nature * 0.8;
      g.connect(out);
      const n = 2 + Math.floor(Math.random() * 4);
      const base = 2600 + Math.random() * 2200;
      for (let k = 0; k < n; k++) {
        const at = ac.currentTime + k * (0.09 + Math.random() * 0.07);
        this.tone(g, 'sine', base * (1 + Math.random() * 0.15), base * (0.75 + Math.random() * 0.5), at, 0.07, 0.05);
      }
    });
    // Singapore: a koel calling at dawn, rising each time.
    this.every(15000, 40000, () => {
      if (!this.has('koel') || this.dark > 0.5 || !this.chance(0.4 + this.view.nature)) return;
      const out = this.panned(this.ch.nature);
      for (let k = 0; k < 4; k++) {
        const at = ac.currentTime + k * 0.9;
        const lift = 1 + k * 0.06;
        this.tone(out, 'sine', 720 * lift, 760 * lift, at, 0.22, 0.05);
        this.tone(out, 'sine', 820 * lift, 1080 * lift, at + 0.28, 0.32, 0.06);
      }
    });
    // Crickets at night.
    this.every(350, 900, () => {
      if (!this.has('crickets') || this.dark < 0.6 || !this.chance(0.25 + this.view.nature)) return;
      const out = this.panned(this.ch.nature);
      const f = 4300 + Math.random() * 700;
      for (let k = 0; k < 3 + Math.floor(Math.random() * 3); k++) this.tone(out, 'sine', f, f, ac.currentTime + k * 0.045, 0.025, 0.018);
    });
    // Cicadas on hot afternoons: a buzzing swell.
    this.every(12000, 30000, () => {
      if (!this.has('cicadas') || this.dark > 0.4 || !this.chance(0.3 + this.view.nature)) return;
      const t = ac.currentTime;
      const src = this.noise('white');
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06, t + 2.5);
      g.gain.setValueAtTime(0.06, t + 6);
      g.gain.linearRampToValueAtTime(0, t + 9);
      const buzz = ac.createGain();
      const lfo = ac.createOscillator();
      lfo.frequency.value = 70;
      lfo.connect(buzz.gain);
      src.connect(this.filter('bandpass', 5200, 3)).connect(buzz).connect(g).connect(this.panned(this.ch.nature));
      lfo.start(t);
      lfo.stop(t + 9.2);
      src.stop(t + 9.2);
    });
    // Water lapping at the riverside or harbour wall, with the odd plop.
    const lap = ac.createGain();
    lap.gain.value = 0.3;
    this.noise('brown').connect(this.filter('lowpass', 520)).connect(lap).connect(this.layer.water);
    this.every(500, 1500, () => lap.gain.setTargetAtTime(0.15 + Math.random() * 0.5, ac.currentTime, 0.35));
    this.every(2500, 8000, () => {
      if (!this.chance(this.view.water)) return;
      this.tone(this.panned(this.layer.water), 'sine', 420, 160, ac.currentTime, 0.12, 0.08);
    });
    // Waves rolling in at the beach.
    const surf = ac.createGain();
    surf.gain.value = 0;
    this.noise('pink').connect(this.filter('lowpass', 1100)).connect(surf).connect(this.layer.waves);
    this.every(7000, 11000, () => {
      const t = ac.currentTime;
      surf.gain.cancelScheduledValues(t);
      surf.gain.setValueAtTime(surf.gain.value, t);
      surf.gain.linearRampToValueAtTime(0.7, t + 2.4);
      surf.gain.linearRampToValueAtTime(0.08, t + 6.5);
    });
    // Gulls over the water.
    this.every(6000, 18000, () => {
      if (!this.has('gulls') || this.dark > 0.6 || !this.chance(Math.max(this.view.water, this.view.beach))) return;
      const out = this.panned(this.ch.nature);
      const bp = this.filter('bandpass', 1300, 2);
      bp.connect(out);
      for (let k = 0; k < 2 + Math.floor(Math.random() * 2); k++) {
        const at = ac.currentTime + k * 0.45;
        this.tone(bp, 'sawtooth', 1350, 950, at, 0.32, 0.05);
      }
    });
    // Shanghai: a bicycle bell, ding-ding.
    this.every(6000, 18000, () => {
      if (!this.has('bell') || !this.chance(0.2 + this.view.people)) return;
      const out = this.panned(this.ch.city);
      for (const at of [ac.currentTime, ac.currentTime + 0.18]) for (const f of [2100, 3250, 5200]) this.tone(out, 'sine', f, f * 0.995, at, 0.5, 0.018);
    });
  }

  /* ---------- lo-fi ---------- */

  private buildMusic(): void {
    const ac = this.ac!;
    const tone = this.filter('lowpass', 950);
    // A short echo gives the pad a roomy, lo-fi feel.
    const delay = ac.createDelay();
    delay.delayTime.value = 0.38;
    const fb = ac.createGain();
    fb.gain.value = 0.32;
    tone.connect(this.ch.music);
    tone.connect(delay).connect(fb).connect(delay);
    delay.connect(this.ch.music);

    const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
    // Fmaj7 → Em7 → Dm7 → Cmaj7, slow and warm.
    const chords = [
      [53, 57, 60, 64],
      [52, 55, 59, 62],
      [50, 53, 57, 60],
      [48, 52, 55, 59],
    ];
    const melody = [72, 74, 76, 79, 81, 84];
    let i = 0;
    this.every(4200, 4200, () => {
      const t = ac.currentTime;
      for (const n of chords[i++ % chords.length]) {
        for (const [type, det] of [
          ['triangle', -4],
          ['sine', 5],
        ] as [OscillatorType, number][]) {
          const o = ac.createOscillator();
          o.type = type;
          o.frequency.value = hz(n);
          o.detune.value = det;
          const g = ac.createGain();
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(0.035, t + 0.9);
          g.gain.setTargetAtTime(0, t + 3.4, 0.5);
          o.connect(g).connect(tone);
          o.start(t);
          o.stop(t + 5.5);
        }
      }
      // A few soft melody notes over the chord.
      for (let k = 0; k < 2; k++) {
        if (Math.random() < 0.45) continue;
        const start = t + 0.6 + k * 1.6 + Math.random() * 0.4;
        const f = hz(melody[Math.floor(Math.random() * melody.length)]);
        this.tone(tone, 'sine', f, f, start, 1.6, 0.03);
      }
    });
    // Vinyl crackle.
    this.every(60, 260, () => {
      const src = this.noise('white');
      src.connect(this.filter('highpass', 2500)).connect(this.envelope(0.012 + Math.random() * 0.02, 0.001, 0.012)).connect(this.ch.music);
      src.stop(ac.currentTime + 0.05);
    });
  }
}

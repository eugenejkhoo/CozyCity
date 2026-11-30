/**
 * A generated soundscape (no recordings, so no licensing): rain, city hum with
 * cars passing, café murmur with the odd cup clink, and a soft lo-fi pad.
 * Everything is synthesised with Web Audio, and only runs after the person
 * chooses to turn sound on (browsers require a click first).
 */

export type Channel = 'rain' | 'city' | 'cafe' | 'music';

export const CHANNEL_LABELS: Record<Channel, string> = { rain: 'Rain', city: 'City', cafe: 'Café', music: 'Lo-fi' };

export class Soundscape {
  private ac?: AudioContext;
  private master?: GainNode;
  private ch = {} as Record<Channel, GainNode>;
  private rainBed?: GainNode;
  private timers: number[] = [];
  private levels: Record<Channel, number> = { rain: 0.8, city: 0.5, cafe: 0.35, music: 0.3 };
  private weather = { kind: 'none' as 'rain' | 'snow' | 'none', intensity: 0 };
  private dark = 0;
  private traffic = 0.5;
  running = false;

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
    for (const c of ['rain', 'city', 'cafe', 'music'] as Channel[]) {
      this.ch[c] = ac.createGain();
      this.ch[c].connect(this.master);
    }
    this.buildRain();
    this.buildCity();
    this.buildCafe();
    this.buildMusic();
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

  /** Follow the scene: weather drives the rain, night quietens the café and city. */
  setScene(weather: { kind: 'rain' | 'snow' | 'none'; intensity: number }, dark: number, traffic: number): void {
    const changed = weather.kind !== this.weather.kind || Math.abs(weather.intensity - this.weather.intensity) > 0.05 || Math.abs(dark - this.dark) > 0.05;
    this.weather = weather;
    this.dark = dark;
    this.traffic = traffic;
    if (changed) this.apply();
  }

  private apply(): void {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.8);
    // Rain only sounds when it rains; a light hush of wind when it snows.
    const rain = this.weather.kind === 'rain' ? 0.25 + this.weather.intensity * 0.75 : this.weather.kind === 'snow' ? 0.15 : 0;
    set(this.ch.rain, this.levels.rain * rain);
    set(this.ch.city, this.levels.city * (1 - this.dark * 0.45));
    set(this.ch.cafe, this.levels.cafe * (1 - this.dark * 0.3));
    set(this.ch.music, this.levels.music);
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

  /** Repeats `fn` at random intervals while the sound is running. */
  private every(minMs: number, maxMs: number, fn: () => void): void {
    const tick = () => {
      if (this.running && this.ac?.state === 'running') fn();
      this.timers.push(window.setTimeout(tick, minMs + Math.random() * (maxMs - minMs)));
    };
    tick();
  }

  private envelope(peak: number, attack: number, decay: number): GainNode {
    const g = this.ac!.createGain();
    const t = this.ac!.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  private buildRain(): void {
    const ac = this.ac!;
    this.rainBed = ac.createGain();
    this.noise('white').connect(this.filter('highpass', 500)).connect(this.filter('lowpass', 6500)).connect(this.rainBed).connect(this.ch.rain);
    // Individual drops on leaves and windows.
    this.every(35, 140, () => {
      if (this.weather.kind !== 'rain' || Math.random() > 0.3 + this.weather.intensity * 0.7) return;
      const src = this.noise('white');
      const env = this.envelope(0.08 + Math.random() * 0.08, 0.002, 0.05 + Math.random() * 0.05);
      const pan = ac.createStereoPanner();
      pan.pan.value = Math.random() * 2 - 1;
      src.connect(this.filter('bandpass', 2200 + Math.random() * 4000, 6)).connect(env).connect(pan).connect(this.ch.rain);
      src.stop(ac.currentTime + 0.2);
    });
  }

  private buildCity(): void {
    const ac = this.ac!;
    const hum = ac.createGain();
    hum.gain.value = 0.5;
    this.noise('brown').connect(this.filter('lowpass', 320)).connect(hum).connect(this.ch.city);
    // Slow swell, like distant traffic breathing.
    const lfo = ac.createOscillator();
    const depth = ac.createGain();
    lfo.frequency.value = 0.05;
    depth.gain.value = 0.15;
    lfo.connect(depth).connect(hum.gain);
    lfo.start();
    // A car passing left to right (or right to left) now and then.
    this.every(2500, 9000, () => {
      if (Math.random() > 0.35 + this.traffic * 0.6) return;
      const t = ac.currentTime;
      const dur = 2.5 + Math.random() * 2;
      const src = this.noise('pink');
      const bp = this.filter('bandpass', 300, 1.5);
      bp.frequency.setValueAtTime(280, t);
      bp.frequency.linearRampToValueAtTime(700 + Math.random() * 300, t + dur / 2);
      bp.frequency.linearRampToValueAtTime(260, t + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.32, t + dur / 2);
      g.gain.linearRampToValueAtTime(0, t + dur);
      const pan = ac.createStereoPanner();
      const dir = Math.random() < 0.5 ? -1 : 1;
      pan.pan.setValueAtTime(-0.8 * dir, t);
      pan.pan.linearRampToValueAtTime(0.8 * dir, t + dur);
      src.connect(bp).connect(g).connect(pan).connect(this.ch.city);
      src.stop(t + dur + 0.1);
    });
  }

  private buildCafe(): void {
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
      const p = ac.createStereoPanner();
      p.pan.value = pan;
      this.noise('pink').connect(this.filter('bandpass', freq, 1.4)).connect(g).connect(p).connect(this.ch.cafe);
      this.every(120, 420, () => g.gain.setTargetAtTime(Math.random() < 0.25 ? 0.02 : 0.08 + Math.random() * 0.22, ac.currentTime, 0.08));
    }
    // A cup set down on a saucer.
    this.every(5000, 18000, () => {
      const t = ac.currentTime;
      const pan = ac.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      pan.connect(this.ch.cafe);
      for (const f of [2600 + Math.random() * 600, 3900 + Math.random() * 700]) {
        const o = ac.createOscillator();
        o.frequency.value = f;
        const env = this.envelope(0.035, 0.002, 0.35);
        o.connect(env).connect(pan);
        o.start(t);
        o.stop(t + 0.5);
      }
    });
  }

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
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.value = hz(melody[Math.floor(Math.random() * melody.length)]);
        const start = t + 0.6 + k * 1.6 + Math.random() * 0.4;
        const g = ac.createGain();
        g.gain.setValueAtTime(0, start);
        g.gain.linearRampToValueAtTime(0.03, start + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);
        o.connect(g).connect(tone);
        o.start(start);
        o.stop(start + 1.8);
      }
    });
    // Vinyl crackle.
    this.every(60, 260, () => {
      const src = this.noise('white');
      const env = this.envelope(0.012 + Math.random() * 0.02, 0.001, 0.012);
      src.connect(this.filter('highpass', 2500)).connect(env).connect(this.ch.music);
      src.stop(ac.currentTime + 0.05);
    });
  }
}

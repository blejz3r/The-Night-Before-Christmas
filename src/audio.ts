/**
 * Optional sound, synthesised with WebAudio so there are no audio files to
 * license or download. Off by default; the reader switches it on.
 */
export class Sound {
  enabled = false;
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private fire: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private crackleTimer = 0;
  private room: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  private ensure() {
    if (this.ac) return this.ac;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ac = new AC();
    this.master = this.ac.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ac.destination);
    const len = this.ac.sampleRate * 2;
    this.noise = this.ac.createBuffer(1, len, this.ac.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return this.ac;
  }

  async setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      const ac = this.ensure();
      if (!ac) return;
      if (ac.state === 'suspended') await ac.resume();
      this.startFire();
      this.fwip();
    } else {
      this.stopFire();
    }
  }

  /**
   * The quiet of a room under the reading: a soft, low rumble, on while the story is read aloud (even
   * with the sound effects off), so the moment between two pages is never dead digital silence.
   */
  async roomTone(on: boolean) {
    if (!on) {
      const r = this.room, ac = this.ac;
      this.room = null;
      if (!r || !ac) return;
      r.gain.gain.cancelScheduledValues(ac.currentTime);
      r.gain.gain.setValueAtTime(r.gain.gain.value, ac.currentTime);
      r.gain.gain.linearRampToValueAtTime(0, ac.currentTime + 0.6);
      setTimeout(() => r.src.stop(), 700);
      return;
    }
    const ac = this.ensure(), m = this.master;
    if (!ac || !m || this.room) return;
    if (ac.state === 'suspended') await ac.resume().catch(() => undefined);
    // brown noise: white noise summed up, so it is all low rumble and no hiss
    const len = ac.sampleRate * 4;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    let v = 0;
    for (let i = 0; i < len; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.5; }
    // fade the loop's ends into each other so it never clicks
    const x = Math.floor(ac.sampleRate * 0.25);
    for (let i = 0; i < x; i++) { const k = i / x; d[i] = d[i] * k + d[len - x + i] * (1 - k); }
    const src = ac.createBufferSource();
    src.buffer = buf; src.loop = true; src.loopEnd = (len - x) / ac.sampleRate;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 360;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0, ac.currentTime);
    gain.gain.linearRampToValueAtTime(0.05, ac.currentTime + 1.5);
    src.connect(lp).connect(gain).connect(m);
    src.start();
    this.room = { src, gain };
  }

  /** low hiss bed + random pops */
  private startFire() {
    const ac = this.ac, m = this.master;
    if (!ac || !m || !this.noise || this.fire) return;
    const src = ac.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    const gain = ac.createGain(); gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.05, ac.currentTime + 1.5);
    src.connect(lp).connect(gain).connect(m);
    src.start();
    this.fire = { src, gain };
    const pop = () => {
      if (!this.fire || !this.ac) return;
      this.crackle();
      this.crackleTimer = window.setTimeout(pop, 70 + Math.random() * 520);
    };
    pop();
  }

  private stopFire() {
    clearTimeout(this.crackleTimer);
    if (!this.fire || !this.ac) return;
    const { src, gain } = this.fire;
    gain.gain.cancelScheduledValues(this.ac.currentTime);
    gain.gain.linearRampToValueAtTime(0, this.ac.currentTime + 0.4);
    setTimeout(() => src.stop(), 450);
    this.fire = null;
  }

  private burst(opts: { type: BiquadFilterType; f0: number; f1?: number; q?: number; dur: number; vol: number; attack?: number }) {
    const ac = this.ac, m = this.master;
    if (!this.enabled || !ac || !m || !this.noise) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource(); src.buffer = this.noise;
    src.loopStart = Math.random(); src.loop = true;
    const f = ac.createBiquadFilter(); f.type = opts.type; f.Q.value = opts.q ?? 1;
    f.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) f.frequency.exponentialRampToValueAtTime(opts.f1, t + opts.dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.vol, t + (opts.attack ?? 0.012));
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(f).connect(g).connect(m);
    src.start(t, Math.random()); src.stop(t + opts.dur + 0.05);
  }

  private crackle() { this.burst({ type: 'highpass', f0: 1800 + Math.random() * 2500, dur: 0.03 + Math.random() * 0.05, vol: 0.05 + Math.random() * 0.07, attack: 0.002 }); }
  /** paper pop-up */
  fwip() { this.burst({ type: 'bandpass', f0: 900, f1: 3600, q: 0.8, dur: 0.16, vol: 0.12 }); }
  /** page turn */
  rustle() { this.burst({ type: 'bandpass', f0: 2600, f1: 1400, q: 0.5, dur: 0.55, vol: 0.12, attack: 0.08 }); }
  thump() { this.burst({ type: 'lowpass', f0: 260, f1: 70, q: 1, dur: 0.22, vol: 0.28, attack: 0.004 }); }

  bells(n = 7) {
    const ac = this.ac, m = this.master;
    if (!this.enabled || !ac || !m) return;
    for (let i = 0; i < n; i++) {
      const t = ac.currentTime + i * (0.09 + Math.random() * 0.07);
      const base = 2300 + Math.random() * 900;
      for (const [mul, vol] of [[1, 0.05], [2.76, 0.03], [5.4, 0.015]] as const) {
        const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = base * mul;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        o.connect(g).connect(m); o.start(t); o.stop(t + 1.2);
      }
    }
  }
}

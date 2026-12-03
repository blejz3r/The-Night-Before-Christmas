import page1 from './sounds/page1.ogg?inline';
import page2 from './sounds/page2.ogg?inline';
import page3 from './sounds/page3.ogg?inline';
import fireClip from './sounds/fire.m4a?inline';
import bellsClip from './sounds/bells.m4a?inline';

/**
 * Optional sound. The page turns, the fire and the sleigh bells are short CC0 recordings
 * (credited in the README) carried inside the bundle; any that fails to load or decode falls back to
 * a sound synthesised with WebAudio. Off by default; the reader switches it on.
 */

/** where the single shake sits in bells.m4a: after the 3.6 s ride and a 0.2 s gap */
const SHAKE_AT = 3.8, SHAKE_LEN = 0.78, RIDE_LEN = 3.6;

interface Clips { pages: AudioBuffer[]; fire?: AudioBuffer; bells?: AudioBuffer }

export class Sound {
  enabled = false;
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private fire: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private crackleTimer = 0;
  private room: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private clips: Clips = { pages: [] };
  private loading: Promise<void> | null = null;
  private lastPage = -1;
  /** the fire is only heard on the pages with a fireplace on them */
  private hearthOn = false;
  private fireLevel = 0.05;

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

  /** decode the recordings once; any that fails just leaves its synthesised stand-in in place */
  private load(ac: AudioContext) {
    if (this.loading) return this.loading;
    const decode = async (url: string) => {
      try {
        // the clips are inlined as base64 data URLs: unpack them by hand rather than fetch(), which a
        // sandboxed page's content policy may refuse
        const bin = atob(url.slice(url.indexOf(',') + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return await new Promise<AudioBuffer>((ok, no) => ac.decodeAudioData(bytes.buffer, ok, no));
      } catch { return undefined; }
    };
    this.loading = (async () => {
      const [a, b, c, fire, bells] = await Promise.all([page1, page2, page3, fireClip, bellsClip].map(decode));
      const pages = [a, b, c].filter((x): x is AudioBuffer => !!x);
      // the three flips were recorded about 10 dB apart: bring each to the same peak
      for (const p of pages) {
        let pk = 0;
        for (let ch = 0; ch < p.numberOfChannels; ch++) for (const v of p.getChannelData(ch)) pk = Math.max(pk, Math.abs(v));
        if (pk > 0) for (let ch = 0; ch < p.numberOfChannels; ch++) { const d = p.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] /= pk; }
      }
      this.clips = { pages, fire, bells };
    })();
    return this.loading;
  }

  /** play a stretch of a recording through its own gain, fading out over its last `fade` seconds */
  private play(buf: AudioBuffer, o: { vol: number; at?: number; dur?: number; fade?: number; rate?: number }) {
    const ac = this.ac, m = this.master;
    if (!ac || !m) return;
    const t = ac.currentTime, at = o.at ?? 0, dur = o.dur ?? buf.duration - at, rate = o.rate ?? 1;
    const real = dur / rate;
    const src = ac.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const g = ac.createGain(); g.gain.setValueAtTime(o.vol, t);
    if (o.fade) { g.gain.setValueAtTime(o.vol, t + Math.max(0, real - o.fade)); g.gain.linearRampToValueAtTime(0.0001, t + real); }
    src.connect(g).connect(m);
    src.start(t, at, dur); src.stop(t + real + 0.05);
  }

  async setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      const ac = this.ensure();
      if (!ac) return;
      if (ac.state === 'suspended') await ac.resume();
      await this.load(ac);
      if (!this.enabled) return;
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

  /** turn the fire up on a page with a fireplace, and down to nothing elsewhere */
  hearth(on: boolean) {
    if (on === this.hearthOn) return;
    this.hearthOn = on;
    const ac = this.ac, f = this.fire;
    if (!ac || !f) return;
    const g = f.gain.gain;
    g.cancelScheduledValues(ac.currentTime);
    g.setValueAtTime(g.value, ac.currentTime);
    g.linearRampToValueAtTime(on ? this.fireLevel : 0, ac.currentTime + (on ? 1.8 : 1.2));
  }

  /** the fire: the recorded loop if it decoded, else a low hiss bed + random pops */
  private startFire() {
    const ac = this.ac, m = this.master;
    if (!ac || !m || !this.noise || this.fire) return;
    const rec = this.clips.fire;
    if (rec) {
      const src = ac.createBufferSource();
      src.buffer = rec; src.loop = true;
      // the encoder pads the clip with a little silence: loop only the sound itself, so it never gaps
      const d = rec.getChannelData(0);
      let a = 0, b = d.length - 1;
      while (a < b && Math.abs(d[a]) < 1e-4) a++;
      while (b > a && Math.abs(d[b]) < 1e-4) b--;
      src.loopStart = a / rec.sampleRate; src.loopEnd = (b + 1) / rec.sampleRate;
      const gain = ac.createGain(); gain.gain.value = 0;
      this.fireLevel = 0.32;
      gain.gain.linearRampToValueAtTime(this.hearthOn ? this.fireLevel : 0, ac.currentTime + 1.5);
      src.connect(gain).connect(m);
      src.start(0, src.loopStart);
      this.fire = { src, gain };
      return;
    }
    const src = ac.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    const gain = ac.createGain(); gain.gain.value = 0;
    this.fireLevel = 0.05;
    gain.gain.linearRampToValueAtTime(this.hearthOn ? this.fireLevel : 0, ac.currentTime + 1.5);
    src.connect(lp).connect(gain).connect(m);
    src.start();
    this.fire = { src, gain };
    const pop = () => {
      if (!this.fire || !this.ac) return;
      if (this.hearthOn) this.crackle();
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
  /** page turn: one of the recorded flips, never the same one twice running, slightly retuned each time */
  rustle() {
    const p = this.clips.pages;
    if (this.enabled && p.length) {
      let i = Math.floor(Math.random() * p.length);
      if (p.length > 1 && i === this.lastPage) i = (i + 1) % p.length;
      this.lastPage = i;
      this.play(p[i], { vol: 0.55, rate: 0.92 + Math.random() * 0.14 });
      return;
    }
    this.burst({ type: 'bandpass', f0: 2600, f1: 1400, q: 0.5, dur: 0.55, vol: 0.12, attack: 0.08 }); }
  thump() { this.burst({ type: 'lowpass', f0: 260, f1: 70, q: 1, dur: 0.22, vol: 0.28, attack: 0.004 }); }

  /** sleigh bells, longer for a bigger n: one shake for a small jingle, the ride for more */
  bells(n = 7) {
    const ac = this.ac, m = this.master;
    if (!this.enabled || !ac || !m) return;
    const rec = this.clips.bells;
    if (rec) {
      if (n <= 2) this.play(rec, { vol: 0.2 + 0.06 * n, at: SHAKE_AT, dur: SHAKE_LEN });
      else this.play(rec, { vol: 0.36, dur: Math.min(RIDE_LEN, 0.6 + 0.32 * n), fade: 0.45 });
      return;
    }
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

// ─────────────────────────────────────────────────────────────
//  audio.js — fully procedural WebAudio (no sample files)
// ─────────────────────────────────────────────────────────────
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.7;
    this.ready = false;
    this.nodes = {};
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(this.ctx.destination);

    this._buildEngine();
    this._buildSiren();
    this._buildSpray();
    this._buildPump();
    this._buildFire();
    this.ready = true;
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  _noiseBuffer(seconds = 2) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.2;
    }
    return buf;
  }

  // ── diesel engine: 3 detuned saws + intake noise through lowpass ──
  _buildEngine() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 1.1;
    g.connect(lp); lp.connect(this.master);

    const oscs = [];
    for (const [type, det, lvl] of [['sawtooth', 0, 0.5], ['sawtooth', 7, 0.32], ['square', -1200, 0.16]]) {
      const o = ctx.createOscillator(); o.type = type; o.detune.value = det;
      const og = ctx.createGain(); og.gain.value = lvl;
      o.connect(og); og.connect(g); o.start();
      oscs.push({ o, og });
    }
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer(3); noise.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 340; nf.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.value = 0.22;
    noise.connect(nf); nf.connect(ng); ng.connect(g); noise.start();

    this.nodes.engine = { g, lp, oscs, nf, ng };
  }

  // ── two-tone siren ──
  _buildSiren() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 660;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2.2;
    const og = ctx.createGain(); og.gain.value = 0.34;
    o.connect(f); f.connect(og); og.connect(g); g.connect(this.master); o.start();
    this.nodes.siren = { g, o, og, phase: 0 };
  }

  _buildSpray() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const n = ctx.createBufferSource(); n.buffer = this._noiseBuffer(3); n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.6;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    n.connect(f); f.connect(hp); hp.connect(g); g.connect(this.master); n.start();
    this.nodes.spray = { g, f };
  }

  _buildPump() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 92;
    const n = ctx.createBufferSource(); n.buffer = this._noiseBuffer(3); n.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1500; nf.Q.value = 0.5;
    const ng = ctx.createGain(); ng.gain.value = 0.3;
    o.connect(g); n.connect(nf); nf.connect(ng); ng.connect(g); g.connect(this.master);
    o.start(); n.start();
    this.nodes.pump = { g, o, ng };
  }

  _buildFire() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const n = ctx.createBufferSource(); n.buffer = this._noiseBuffer(3); n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1100;
    n.connect(f); f.connect(g); g.connect(this.master); n.start();
    this.nodes.fire = { g, f };
  }

  /** per-frame update */
  update(dt, s) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, k = 0.09;

    // engine
    const e = this.nodes.engine;
    const rpm = s.rpm || 800;
    const base = (rpm / 60) * 2;                 // 4-cyl 4-stroke firing order
    for (let i = 0; i < e.oscs.length; i++) {
      const mul = i === 2 ? 0.5 : 1;
      e.oscs[i].o.frequency.setTargetAtTime(Math.max(24, base * mul), t, k);
    }
    const load = s.throttle || 0;
    e.g.gain.setTargetAtTime(s.engineOn ? 0.16 + load * 0.14 : 0, t, k);
    e.lp.frequency.setTargetAtTime(320 + load * 1500 + (rpm / 60) * 26, t, k);
    e.nf.frequency.setTargetAtTime(300 + load * 700, t, k);
    e.ng.gain.setTargetAtTime(s.engineOn ? 0.16 + load * 0.2 : 0, t, k);

    // siren
    const si = this.nodes.siren;
    if (s.siren) {
      si.phase += dt * 0.85;
      const hi = (si.phase % 1) < 0.5;
      si.o.frequency.setTargetAtTime(hi ? 720 : 560, t, 0.02);
      si.g.gain.setTargetAtTime(0.16, t, 0.08);
    } else {
      si.g.gain.setTargetAtTime(0, t, 0.12);
    }

    // spray
    this.nodes.spray.g.gain.setTargetAtTime(s.spray ? 0.22 : 0, t, 0.05);
    this.nodes.spray.f.frequency.setTargetAtTime(s.spray ? 2200 + Math.random() * 600 : 2200, t, 0.1);

    // pump
    this.nodes.pump.g.gain.setTargetAtTime(s.pump ? 0.13 : 0, t, 0.08);
    this.nodes.pump.o.frequency.setTargetAtTime(88 + (s.pressure || 0) * 22, t, 0.12);

    // fire crackle
    this.nodes.fire.g.gain.setTargetAtTime(Math.min(0.3, (s.fireNear || 0) * 0.3), t, 0.25);
    this.nodes.fire.f.frequency.setTargetAtTime(700 + Math.random() * 500, t, 0.4);
  }

  beep(freq = 880, dur = 0.12, vol = 0.2, type = 'square') {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  click() { this.beep(1500, 0.05, 0.12, 'triangle'); }
  horn() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const f of [370, 440]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
      o.connect(lp); lp.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.5);
    }
  }
}

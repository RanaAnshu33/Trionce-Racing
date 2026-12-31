/* Synthesised engine, tyres, crashes, music and interface sounds (no audio files needed).
   Each kind of sound has its own volume bus feeding the master volume. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const BUSES = ['engine', 'music', 'tyre', 'crash', 'ui'];
  const SCALE = { engine: 0.09, music: 0.14, tyre: 0.3, crash: 0.6, ui: 0.16 };
  let revTimer = 0, ctx, master, bus = {}, engineOsc, engineFilter, engineGain, subOsc, subGain, voice, tyreGain, noise, step = 0, nextNote = 0;
  let volume = { mute: false, master: 80, engine: 70, music: 35, tyre: 70, crash: 80, ui: 70 };

  /* One voice per engine type: two oscillators through a low-pass filter. `sub` is the second
     oscillator (pitch = main pitch x ratio). Cars without an engine type use `classic`. */
  const VOICES = {
    classic:  { wave: 'sawtooth', base: 46, rev: 85,  speed: 0.8, cut: 420, open: 8,  level: 1,    sub: ['sine', 0.5, 0] },
    hybrid:   { wave: 'sawtooth', base: 72, rev: 150, speed: 1.6, cut: 700, open: 14, level: 0.8,  sub: ['square', 1.5, 0.28] },
    v8:       { wave: 'square',   base: 31, rev: 52,  speed: 0.45, cut: 240, open: 4, level: 1.15, sub: ['sawtooth', 0.5, 0.9] },
    flat6:    { wave: 'sawtooth', base: 55, rev: 118, speed: 1.0, cut: 620, open: 11, level: 0.8,  sub: ['sawtooth', 1.51, 0.55] },
    electric: { wave: 'sine',     base: 150, rev: 40, speed: 9.5, cut: 3200, open: 6, level: 0.9,  sub: ['triangle', 2.02, 0.35] }
  };

  function tuneVoice() {
    if (!ctx) return;
    const v = VOICES[voice] || VOICES.classic;
    engineOsc.type = v.wave; subOsc.type = v.sub[0]; subGain.gain.value = v.sub[2];
  }

  function apply() {
    if (!ctx) return;
    master.gain.value = volume.mute ? 0 : volume.master / 100;
    for (const k of BUSES) bus[k].gain.value = SCALE[k] * volume[k] / 100;
  }

  function init() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain(); master.connect(ctx.destination);
      for (const k of BUSES) { bus[k] = ctx.createGain(); bus[k].connect(master); }
      engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
      engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 500;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(engineFilter).connect(engineGain).connect(bus.engine); engineOsc.start();
      subOsc = ctx.createOscillator(); subGain = ctx.createGain();
      subOsc.connect(subGain).connect(engineFilter); subOsc.start();
      tuneVoice();
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const squeal = ctx.createBufferSource(), band = ctx.createBiquadFilter();
      squeal.buffer = noise; squeal.loop = true;
      band.type = 'bandpass'; band.frequency.value = 1900; band.Q.value = 5;
      tyreGain = ctx.createGain(); tyreGain.gain.value = 0;
      squeal.connect(band).connect(tyreGain).connect(bus.tyre); squeal.start();
      apply();
      setInterval(music, 100);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function note(freq, at, length, type, level, target) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    o.connect(g).connect(target);
    o.start(at); o.stop(at + length);
  }

  /* a looping synth-wave bass line and arpeggio */
  function music() {
    if (ctx.state !== 'running' || volume.mute || !volume.music) return;
    const roots = [55, 43.65, 65.41, 49];
    if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
    while (nextNote < ctx.currentTime + 0.3) {
      const r = roots[Math.floor(step / 16) % 4];
      if (step % 2 === 0) note(r * 2, nextNote, 0.22, 'sawtooth', 0.35, bus.music);
      note(r * [4, 6, 8, 12][step % 4], nextNote, 0.12, 'triangle', 0.3, bus.music);
      nextNote += 0.15; step++;
    }
  }

  TR.audio = {
    init,
    set(sound) { volume = { ...sound }; apply(); },
    get volume() { return volume; },
    engine(speed, gear, nitro, active) {
      if (!ctx) return;
      const t = ctx.currentTime, rev = (speed % 16) / 16 + (gear || 1) * 0.12;
      const v = VOICES[voice] || VOICES.classic;
      /* an electric motor has no gears, so its pitch follows road speed only */
      const pitch = v.base + (voice === 'electric' ? Math.min(1, speed / 75) : rev) * v.rev + speed * v.speed;
      engineOsc.frequency.setTargetAtTime(pitch, t, 0.05);
      subOsc.frequency.setTargetAtTime(pitch * v.sub[1], t, 0.05);
      engineFilter.frequency.setTargetAtTime(nitro ? Math.max(1600, v.cut * 1.4) : v.cut + speed * v.open, t, 0.1);
      engineGain.gain.setTargetAtTime(active ? v.level : 0, t, 0.08);
    },
    setEngine(name) { this.stopRev(); voice = name; tuneVoice(); },
    /* a short blip of the throttle, to hear a car on the selection screen */
    rev() {
      this.stopRev();
      let n = 0;
      revTimer = setInterval(() => {
        const speed = 26 * Math.sin((++n / 24) * Math.PI);
        this.engine(speed, 2, false, n < 24);
        if (n >= 24) this.stopRev();
      }, 50);
    },
    stopRev() { if (revTimer) { clearInterval(revTimer); revTimer = 0; this.engine(0, 1, false, false); } },
    get engineName() { return VOICES[voice] ? voice : 'classic'; },
    VOICES,
    tyre(level) { if (ctx) tyreGain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)), ctx.currentTime, 0.05); },
    crash(power) {
      if (!ctx) return;
      const src = ctx.createBufferSource(), g = ctx.createGain(), low = ctx.createBiquadFilter(), t = ctx.currentTime;
      src.buffer = noise; low.type = 'lowpass'; low.frequency.value = 700;
      g.gain.setValueAtTime(Math.min(1, 0.25 + power * 0.07), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      src.connect(low).connect(g).connect(bus.crash);
      src.start(t); src.stop(t + 0.36);
    },
    coin(gold) {
      if (!ctx) return;
      const t = ctx.currentTime;
      note(988, t, 0.09, 'square', 0.35, bus.ui);
      note(1319, t + 0.06, 0.18, 'square', 0.35, bus.ui);
      if (gold) { note(1760, t + 0.13, 0.25, 'triangle', 0.6, bus.ui); note(2637, t + 0.2, 0.3, 'triangle', 0.5, bus.ui); }
    },
    beep(freq, length = 0.15, type = 'square') { if (ctx) note(freq, ctx.currentTime, length, type, 0.6, bus.ui); }
  };
})(typeof window !== 'undefined' ? window : globalThis);

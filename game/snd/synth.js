// snd/synth.js - voices made of tones and noise. They stand in for the recorded sounds until those are there, and wherever
// a file cannot be read: the game is never silent for want of one. Short and dry, close to what they stand for.

/** createSynth(mixer) -> { play(name, bus, gain, at) }: true when there is such a voice. */
export function createSynth(mixer) {
  let hiss = null;
  const noiseOf = (ctx) => {
    if (hiss) return hiss;
    const n = Math.floor(ctx.sampleRate * 0.6), d = (hiss = ctx.createBuffer(1, n, ctx.sampleRate)).getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return hiss;
  };
  /** The two tools: a tone that may glide, a band of noise that may move. */
  function tools(ctx, out) {
    const env = (t, dur, vol, attack) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(attack, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      g.connect(out);
      return g;
    };
    return {
      tone(freq, t, dur, { type = 'triangle', vol = 0.4, to = 0, attack = 0.004 } = {}) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
        o.connect(env(t, dur, vol, attack)); o.start(t); o.stop(t + dur + 0.03);
      },
      noise(t, dur, { vol = 0.3, freq = 1200, to = 0, q = 0.8, type = 'bandpass', attack = 0.008 } = {}) {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = noiseOf(ctx); s.loop = true;
        f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = q;
        s.connect(f); f.connect(env(t, dur, vol, attack)); s.start(t); s.stop(t + dur + 0.03);
      },
    };
  }
  const wood = (z, t, f, vol = 0.5) => { z.tone(f, t, 0.07, { type: 'sine', vol, to: f * 0.7 }); z.noise(t, 0.018, { vol: vol * 0.25, freq: 1900, q: 1.6, attack: 0.001 }); };
  const bar = (z, t, f, vol = 0.3, d = 0.6) => { z.tone(f, t, d, { type: 'sine', vol }); z.tone(f * 3.93, t, d * 0.25, { type: 'sine', vol: vol * 0.2 }); };
  const thud = (z, t, f, vol, d, slap) => { z.tone(f * 2, t, d, { type: 'sine', vol, to: f, attack: 0.002 }); z.noise(t, 0.03, { vol: slap, freq: 1500, q: 0.7, attack: 0.001 }); };
  const pea = (z, t, d) => { z.tone(2900, t, d, { type: 'sine', vol: 0.16, attack: 0.01 }); z.tone(2960, t, d, { type: 'sine', vol: 0.09, attack: 0.01 }); };
  const ring = (z, t) => { thud(z, t, 90, 0.5, 0.12, 0.2); for (const [f, v, d] of [[498, 0.3, 0.9], [1390, 0.2, 0.6], [2710, 0.1, 0.4]]) z.tone(f, t, d, { type: 'sine', vol: v, attack: 0.001 }); };
  const many = (z, t, d, f, vol) => { z.noise(t, d, { vol, freq: f, q: 0.6, attack: d * 0.2 }); z.noise(t, d * 0.8, { vol: vol * 0.7, freq: f * 1.9, q: 0.8, attack: d * 0.15 }); };
  const V = {
    click: (z, t) => wood(z, t, 520, 0.35), press: (z, t) => wood(z, t, 360, 0.4), hover: (z, t) => z.noise(t, 0.05, { vol: 0.03, freq: 2600, q: 0.7, attack: 0.02 }),
    tick: (z, t) => z.noise(t, 0.02, { vol: 0.16, freq: 3000, q: 1.4, attack: 0.001 }), toggle: (z, t) => { z.noise(t, 0.014, { vol: 0.12, freq: 3200, q: 1.5, attack: 0.001 }); wood(z, t + 0.05, 560, 0.3); },
    open: (z, t) => { z.noise(t, 0.16, { vol: 0.1, freq: 1200, to: 3000, q: 0.9, attack: 0.05 }); wood(z, t + 0.09, 480, 0.22); }, close: (z, t) => wood(z, t, 400, 0.3),
    place: (z, t) => { wood(z, t, 260, 0.5); z.noise(t, 0.05, { vol: 0.12, freq: 2600, q: 0.6, attack: 0.001 }); }, flip: (z, t) => z.noise(t, 0.12, { vol: 0.12, freq: 2200, to: 3600, q: 0.8, attack: 0.03 }),
    stop: (z, t) => thud(z, t, 85, 0.6, 0.12, 0.14), stamp: (z, t) => thud(z, t, 110, 0.6, 0.1, 0.2), spin: (z, t) => { for (let i = 0; i < 9; i++) z.noise(t + i * 0.05, 0.03, { vol: 0.1 + i * 0.008, freq: 2400, q: 0.9, attack: 0.002 }); },
    coin: (z, t) => { wood(z, t, 700, 0.3); z.tone(3300, t, 0.05, { type: 'sine', vol: 0.07 }); z.tone(3900, t + 0.06, 0.07, { type: 'sine', vol: 0.06 }); }, error: (z, t) => { wood(z, t, 170, 0.6); wood(z, t + 0.12, 150, 0.6); },
    reveal: (z, t) => { bar(z, t, 587, 0.3, 0.4); bar(z, t + 0.08, 784, 0.32, 0.6); }, record: (z, t) => [392, 494, 587, 784].forEach((f, i) => bar(z, t + i * 0.1, f, 0.3, 0.9)),
    fanfare: (z, t) => [[0, 294], [0.14, 392], [0.28, 494], [0.42, 587], [0.62, 784], [0.62, 494], [0.84, 988]].forEach(([d, f]) => bar(z, t + d, f, 0.28, 1.1)),
    // the entrance of a player: a relay and its lamp, a chord that swells, air, a blow, the power that fails, light through a crack, the great moment, glints
    lamp: (z, t) => { thud(z, t, 82, 0.6, 0.12, 0.34); z.noise(t + 0.004, 0.05, { vol: 0.16, freq: 4200, q: 1.8, attack: 0.001 }); z.tone(118, t + 0.02, 0.5, { type: 'sawtooth', vol: 0.035, attack: 0.03 }); },
    glow: (z, t) => { for (const [f, v] of [[98, 0.34], [147, 0.24], [196, 0.18], [294, 0.1]]) z.tone(f, t, 1.1, { type: 'sine', vol: v, attack: 0.3 }); z.noise(t, 0.8, { vol: 0.06, freq: 500, to: 2600, q: 0.7, attack: 0.25 }); },
    rush: (z, t) => z.noise(t, 0.19, { vol: 0.34, freq: 520, to: 3000, q: 0.7, attack: 0.1 }),
    slam: (z, t) => { thud(z, t, 52, 0.85, 0.24, 0.42); z.noise(t, 0.11, { vol: 0.24, freq: 420, q: 0.5, attack: 0.002 }); },
    blackout: (z, t) => { thud(z, t, 44, 0.8, 0.3, 0.4); z.tone(150, t + 0.02, 0.5, { type: 'sawtooth', vol: 0.12, to: 34 }); },
    crack: (z, t) => { z.noise(t, 0.05, { vol: 0.5, freq: 3400, q: 0.6, attack: 0.001 }); z.noise(t + 0.03, 0.42, { vol: 0.12, freq: 1400, to: 5200, q: 0.8, attack: 0.3 }); for (const [f, v] of [[147, 0.2], [220, 0.13], [587, 0.06]]) z.tone(f, t, 0.45, { type: 'sine', vol: v, to: f * 1.5, attack: 0.14 }); },
    burst: (z, t) => { thud(z, t, 42, 0.95, 0.42, 0.4); z.noise(t, 0.6, { vol: 0.3, freq: 1500, to: 260, q: 0.4, attack: 0.004 }); },
    shine: (z, t) => [1568, 2093, 2637, 3136].forEach((f, i) => z.tone(f, t + i * 0.07, 0.4, { type: 'sine', vol: 0.2, attack: 0.012 })),
    pass: (z, t) => thud(z, t, 120, 0.4, 0.07, 0.06), shot: (z, t) => thud(z, t, 75, 0.8, 0.13, 0.4), long: (z, t) => thud(z, t, 70, 0.7, 0.14, 0.25), head: (z, t) => thud(z, t, 210, 0.45, 0.06, 0.08), touch: (z, t) => thud(z, t, 150, 0.3, 0.05, 0.05),
    bounce: (z, t) => thud(z, t, 85, 0.5, 0.08, 0.05), bounceHard: (z, t) => thud(z, t, 95, 0.5, 0.09, 0.12), step: (z, t) => z.noise(t, 0.09, { vol: 0.16, freq: 900, q: 0.5, attack: 0.006 }), scuff: (z, t) => z.noise(t, 0.12, { vol: 0.16, freq: 2200, q: 0.5, attack: 0.02 }),
    slide: (z, t) => z.noise(t, 0.6, { vol: 0.3, freq: 1500, to: 700, q: 0.4, attack: 0.03 }), tackle: (z, t) => { thud(z, t, 100, 0.6, 0.1, 0.25); z.noise(t + 0.02, 0.14, { vol: 0.12, freq: 1800, q: 0.5 }); }, clash: (z, t) => thud(z, t, 65, 0.7, 0.14, 0.1), fall: (z, t) => thud(z, t, 60, 0.6, 0.18, 0.08),
    post: ring, bar: ring, net: (z, t) => { z.noise(t, 0.35, { vol: 0.3, freq: 3400, to: 1800, q: 0.5, attack: 0.01 }); z.noise(t + 0.14, 0.3, { vol: 0.12, freq: 2600, q: 0.5, attack: 0.05 }); }, catch: (z, t) => thud(z, t, 105, 0.6, 0.09, 0.15), parry: (z, t) => thud(z, t, 110, 0.7, 0.1, 0.35),
    board: (z, t) => thud(z, t, 130, 0.6, 0.16, 0.15), fence: (z, t) => { thud(z, t, 120, 0.3, 0.1, 0.2); z.noise(t, 0.4, { vol: 0.14, freq: 2600, q: 0.8 }); }, whiz: (z, t) => z.noise(t, 0.4, { vol: 0.16, freq: 1400, to: 700, q: 1.4, attack: 0.14 }),
    whistleStart: (z, t) => pea(z, t, 0.7), whistleAgain: (z, t) => pea(z, t, 0.4), whistleGoal: (z, t) => { pea(z, t, 0.08); pea(z, t + 0.17, 0.45); }, whistleEnd: (z, t) => { pea(z, t, 0.09); pea(z, t + 0.3, 0.09); pea(z, t + 0.62, 0.75); },
    roar: (z, t) => many(z, t, 5, 900, 0.5), cheerFew: (z, t) => many(z, t, 3.5, 1000, 0.35), ooh: (z, t) => many(z, t, 2, 650, 0.4), oohFew: (z, t) => many(z, t, 1.6, 700, 0.3), groan: (z, t) => many(z, t, 2.4, 430, 0.4), groanFew: (z, t) => many(z, t, 1.6, 460, 0.3),
    gasp: (z, t) => many(z, t, 1.1, 800, 0.2), clap: (z, t) => z.noise(t, 0.07, { vol: 0.4, freq: 1500, q: 0.7, attack: 0.002 }), clapsFew: (z, t) => { for (let i = 0; i < 9; i++) z.noise(t + i * 0.27 + Math.random() * 0.06, 0.05, { vol: 0.25, freq: 1500, q: 0.7, attack: 0.002 }); },
  };
  return {
    names: Object.keys(V),
    play(name, bus, gain, at) {
      const ctx = mixer.ctx, to = mixer.bus(bus);
      if (!V[name] || !ctx || !to) return false;
      const g = ctx.createGain(); g.gain.value = gain; g.connect(to);
      V[name](tools(ctx, g), Math.max(ctx.currentTime + 0.004, at || 0));
      return true;
    },
  };
}

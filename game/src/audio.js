// Synthesised sound: no audio files, no network. Every effect is an oscillator or a
// short noise burst through the Web Audio API, created lazily on the first user gesture
// so a screenshot run (no gesture) never throws.
export function createAudio() {
  let ctx = null;
  let noiseBuffer = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function noise(when, duration, filterFreq, gainValue) {
    if (!ensure()) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(when, Math.random() * 0.1, duration);
  }

  function tone(when, freq, duration, type, gainValue, slideTo) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, when + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + duration + 0.02);
  }

  return {
    unlock() { ensure(); },
    shot(kind) {
      if (!ensure()) return;
      const now = ctx.currentTime;
      if (kind === 'sniper') { noise(now, 0.22, 1800, 0.5); tone(now, 160, 0.18, 'sawtooth', 0.25, 60); }
      else if (kind === 'shotgun') { noise(now, 0.25, 1200, 0.6); tone(now, 120, 0.2, 'square', 0.3, 50); }
      else if (kind === 'smg') { noise(now, 0.08, 2600, 0.3); tone(now, 220, 0.07, 'square', 0.14, 90); }
      else { noise(now, 0.12, 2200, 0.4); tone(now, 190, 0.1, 'sawtooth', 0.2, 70); }
    },
    distantShot() {
      if (!ensure()) return;
      noise(ctx.currentTime, 0.1, 900, 0.12);
    },
    hit() { if (ensure()) tone(ctx.currentTime, 1400, 0.05, 'sine', 0.2); },
    kill() { if (!ensure()) return; tone(ctx.currentTime, 900, 0.08, 'sine', 0.25); tone(ctx.currentTime + 0.09, 1300, 0.12, 'sine', 0.25); },
    hurt() { if (ensure()) tone(ctx.currentTime, 220, 0.12, 'sawtooth', 0.2, 110); },
    reload() { if (!ensure()) return; tone(ctx.currentTime, 500, 0.05, 'square', 0.1); tone(ctx.currentTime + 0.18, 700, 0.05, 'square', 0.1); },
    beep() { if (ensure()) tone(ctx.currentTime, 1100, 0.07, 'sine', 0.18); },
    plant() { if (!ensure()) return; tone(ctx.currentTime, 700, 0.1, 'sine', 0.2); tone(ctx.currentTime + 0.12, 700, 0.1, 'sine', 0.2); },
    explosion() { if (!ensure()) return; const now = ctx.currentTime; noise(now, 0.7, 500, 0.8); tone(now, 90, 0.6, 'sine', 0.5, 35); },
    roundWin() { if (!ensure()) return; const now = ctx.currentTime; [523, 659, 784].forEach((f, i) => tone(now + i * 0.12, f, 0.18, 'triangle', 0.22)); },
    roundLose() { if (!ensure()) return; const now = ctx.currentTime; [392, 330, 262].forEach((f, i) => tone(now + i * 0.12, f, 0.2, 'triangle', 0.2)); },
  };
}

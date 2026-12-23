import type { Sound } from "../lib/types";

/** Every sound is synthesised, so there are no audio files to license or load. */
let ctx: AudioContext | null = null;

export function play(sound: Sound, volume: number): void {
  if (sound === "none" || volume <= 0) return;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  const c = ctx, t = c.currentTime + 0.02;
  const out = c.createGain();
  out.gain.value = volume * 0.55;
  const limiter = c.createDynamicsCompressor();
  out.connect(limiter).connect(c.destination);

  const tone = (f: number, at: number, len: number, type: OscillatorType = "sine", vol = 0.5, to?: number) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t + at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + at + len);
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(vol, t + at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
    o.connect(g).connect(out);
    o.start(t + at);
    o.stop(t + at + len + 0.05);
  };
  const noise = (at: number, len: number, from: number, to: number, vol = 0.5) => {
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b;
    f.type = "bandpass";
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(from, t + at);
    f.frequency.exponentialRampToValueAtTime(to, t + at + len);
    g.gain.setValueAtTime(vol, t + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
    s.connect(f).connect(g).connect(out);
    s.start(t + at);
  };

  switch (sound) {
    case "chime":
      [1046.5, 1568, 2093].forEach((f, i) => tone(f, i * 0.09, 1.1, "sine", 0.32));
      break;
    case "pulse":
      [220, 330, 440, 660].forEach((f, i) => tone(f, i * 0.1, 0.35, "sawtooth", 0.14));
      tone(880, 0.42, 1, "triangle", 0.35);
      break;
    case "impact":
      tone(150, 0, 0.9, "sine", 0.95, 32);
      noise(0, 0.7, 3500, 120, 0.8);
      [1800, 900, 2400].forEach((f, i) => tone(f, 0.18 + i * 0.06, 0.05, "square", 0.12));
      break;
    case "warp":
      tone(70, 0, 1.5, "sine", 0.55, 520);
      noise(0, 1.4, 200, 4200, 0.3);
      [523.3, 784, 1175].forEach((f) => tone(f, 1.25, 1.5, "sine", 0.2));
      break;
    case "fanfare":
      [[523.3, 0], [523.3, 0.16], [523.3, 0.3], [698.5, 0.46]].forEach(([f, at]) => { tone(f, at, at > 0.4 ? 1.2 : 0.16, "sawtooth", 0.17); tone(f * 1.26, at, at > 0.4 ? 1.2 : 0.16, "triangle", 0.2); });
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(f, 0.55 + i * 0.07, 1.4, "sine", 0.16));
      break;
  }
  setTimeout(() => { out.disconnect(); limiter.disconnect(); }, 4000);
}

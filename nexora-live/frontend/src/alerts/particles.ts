import type { AlertStyle } from "../lib/types";

interface P { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; rot: number; vr: number; a?: number; r?: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

const COLORS: Record<AlertStyle, string[]> = {
  neon: ["#39ffce", "#ff3dcb", "#b8fff0"],
  cyber: ["#fff04a", "#ff2d55", "#ffffff", "#ff9a1f"],
  royal: ["#ffe9a8", "#ffc857", "#d8942a", "#fff7dc"],
  portal: ["#8f7bff", "#4cc9ff", "#ff8ae2", "#e6e0ff"],
  minimal: ["#ffffff", "#c8ff4d"],
};

/** Draws the particle layer of an alert until `stop`. Returns `stop`. */
export function runParticles(canvas: HTMLCanvasElement, w: number, h: number, style: AlertStyle, intensity: number): () => void {
  const g = canvas.getContext("2d");
  if (!g) return () => undefined;
  canvas.width = w;
  canvas.height = h;
  const u = Math.min(w, h * 1.4) / 100, cx = w / 2, cy = h / 2, colors = COLORS[style];
  let ps: P[] = [], raf = 0, last = performance.now(), t = 0, carry = 0;
  const add = (p: Partial<P>) => ps.push({ x: cx, y: cy, vx: 0, vy: 0, life: 0, max: 1, size: u, color: pick(colors), rot: rnd(0, 6.28), vr: 0, ...p });

  const burst = (n: number, speed: number, size: [number, number], life: [number, number]) => {
    for (let i = 0; i < n * intensity; i++) {
      const a = rnd(0, 6.283), s = speed * u * rnd(0.25, 1);
      add({ vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: u * rnd(...size), max: rnd(...life), vr: rnd(-9, 9) });
    }
  };
  if (style === "cyber") burst(110, 130, [0.5, 2.6], [0.8, 2]);
  if (style === "royal") burst(50, 90, [0.5, 1.5], [1, 2.2]);
  if (style === "neon") burst(40, 60, [0.2, 0.6], [0.6, 1.6]);

  const rate = { neon: 38, cyber: 22, royal: 34, portal: 95, minimal: 9 }[style] * intensity;
  const spawn = () => {
    if (style === "neon") add({ x: cx + rnd(-46, 46) * u, y: cy + rnd(10, 26) * u, vy: -rnd(8, 26) * u, vx: rnd(-3, 3) * u, size: u * rnd(0.2, 0.55), max: rnd(0.9, 2) });
    if (style === "cyber") add({ x: rnd(0, w), y: cy + rnd(-30, 30) * u, vx: rnd(-70, 70) * u, size: u * rnd(0.2, 0.7), max: rnd(0.15, 0.5) });
    if (style === "royal") add({ x: cx + rnd(-60, 60) * u, y: cy - 42 * u, vy: rnd(10, 24) * u, vx: rnd(-4, 4) * u, size: u * rnd(0.6, 1.4), max: rnd(2, 3.4), vr: rnd(-7, 7) });
    if (style === "portal") add({ a: rnd(0, 6.283), r: rnd(38, 62) * u, size: u * rnd(0.2, 0.75), max: rnd(1.1, 2.2) });
    if (style === "minimal") add({ x: cx + rnd(-48, 48) * u, y: cy + rnd(-10, 16) * u, vy: -rnd(2, 6) * u, size: u * rnd(0.15, 0.35), max: rnd(1.4, 2.6) });
  };

  const draw = (p: P, k: number) => {
    const fade = Math.min(1, k * 8) * (1 - k) ** 0.8;
    g.globalAlpha = Math.max(0, fade);
    g.fillStyle = p.color;
    if (style === "cyber") {
      // Shards on the blast, horizontal data streaks afterwards.
      g.save();
      g.translate(p.x, p.y);
      if (p.vy === 0) g.fillRect(-p.size * 5, -p.size / 4, p.size * 10, p.size / 2);
      else { g.rotate(p.rot); g.beginPath(); g.moveTo(-p.size, p.size * 0.7); g.lineTo(p.size * 1.1, 0); g.lineTo(-p.size * 0.5, -p.size * 0.8); g.fill(); }
      g.restore();
    } else if (style === "royal") {
      // A coin turning around its vertical axis.
      g.beginPath();
      g.ellipse(p.x, p.y, Math.max(0.5, Math.abs(Math.cos(p.rot)) * p.size), p.size, 0, 0, 6.283);
      g.fill();
    } else {
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, 6.283);
      g.fill();
      g.globalAlpha *= 0.22;
      g.beginPath();
      g.arc(p.x, p.y, p.size * 3, 0, 6.283);
      g.fill();
    }
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    for (carry += rate * dt; carry >= 1 && ps.length < 600; carry--) spawn();
    carry %= 1;
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = style === "royal" ? "source-over" : "lighter";
    ps = ps.filter((p) => (p.life += dt) < p.max);
    for (const p of ps) {
      const k = p.life / p.max;
      if (p.a !== undefined && p.r !== undefined) {
        // Spiral into the portal, faster near the centre.
        p.a += dt * (0.8 + 2.6 * k);
        const r = p.r * (1 - k * 0.72);
        p.x = cx + Math.cos(p.a) * r;
        p.y = cy + Math.sin(p.a) * r * 0.62;
      } else {
        const drag = style === "cyber" && p.vy !== 0 ? 0.12 : style === "royal" ? 0.6 : 0.8;
        p.vx *= drag ** dt;
        p.vy = p.vy * drag ** dt + (style === "royal" ? 22 * u * dt : 0);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      }
      draw(p, k);
    }
    g.globalAlpha = 1;
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

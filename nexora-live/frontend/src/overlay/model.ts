import type { ElementType, Font, Goal, SceneElement, Snapshot } from "../lib/types";

export const FONTS: Record<Font, { name: string; css: string }> = {
  onest: { name: "Onest", css: '"Onest Variable", sans-serif' },
  unbounded: { name: "Unbounded", css: '"Unbounded Variable", sans-serif' },
  rubik: { name: "Rubik", css: '"Rubik Variable", sans-serif' },
  jetbrains: { name: "JetBrains Mono", css: '"JetBrains Mono Variable", "Onest Variable", monospace' },
  playfair: { name: "Playfair Display", css: '"Playfair Display Variable", "Onest Variable", serif' },
};
export const TYPES: Record<ElementType, { name: string; w: number; h: number; title: string }> = {
  alerts: { name: "Алерты донатов", w: 1000, h: 800, title: "" },
  leaderboard: { name: "ТОП донатеров", w: 600, h: 820, title: "ТОП донатеров" },
  music_player: { name: "Музыкальный плеер", w: 680, h: 520, title: "" },
  music_queue: { name: "Очередь музыки", w: 600, h: 560, title: "Очередь" },
  goal: { name: "Цель эфира", w: 860, h: 180, title: "" },
  recent: { name: "Последний донат", w: 680, h: 140, title: "Последний донат" },
};
export const PERIODS = { stream: "За эфир", day: "За день", week: "За неделю", all: "За всё время" } as const;

export function newElement(type: ElementType, sceneW: number, sceneH: number): SceneElement {
  const t = TYPES[type], w = Math.min(t.w, sceneW - 20), h = Math.min(t.h, sceneH - 20);
  return {
    id: `${type}-${Math.random().toString(36).slice(2, 8)}`, type, w, h,
    x: Math.round((sceneW - w) / 2), y: Math.round((sceneH - h) / 2),
    style: { font: "onest", text: "#F4F6F8", accent: "#C8FF4D", background: "#0E1013", background_opacity: 0.72, opacity: 1, radius: 20, scale: 1 },
    props: { title: t.title, period: "stream", limit: type === "music_queue" ? 5 : 10, goal_id: null, show_amounts: true },
  };
}

export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
interface Box { x: number; y: number; w: number; h: number }
const MIN = 60;

export function resize(b: Box, handle: Handle, dx: number, dy: number, snap = 1): Box {
  const s = (v: number) => Math.round(v / snap) * snap;
  let l = b.x, t = b.y, r = b.x + b.w, d = b.y + b.h;
  if (handle.includes("w")) l = Math.min(s(l + dx), r - MIN);
  if (handle.includes("e")) r = Math.max(s(r + dx), l + MIN);
  if (handle.includes("n")) t = Math.min(s(t + dy), d - MIN);
  if (handle.includes("s")) d = Math.max(s(d + dy), t + MIN);
  return { x: l, y: t, w: r - l, h: d - t };
}

/** Moves a box, snapping its edges and centre to the scene; returns active guides. */
export function move(b: Box, dx: number, dy: number, W: number, H: number, reach: number): Box & { gx: number | null; gy: number | null } {
  const axis = (pos: number, size: number, total: number): [number, number | null] => {
    for (const [at, guide] of [[(total - size) / 2, total / 2], [0, 0], [total - size, total]]) {
      if (Math.abs(pos - at) <= reach) return [Math.round(at), guide];
    }
    return [Math.round(pos), null];
  };
  const [x, gx] = axis(b.x + dx, b.w, W), [y, gy] = axis(b.y + dy, b.h, H);
  // Keep a corner reachable: an element fully outside the scene cannot be grabbed again.
  const clamp = (v: number, size: number, total: number) => Math.min(total - 40, Math.max(40 - size, v));
  return { ...b, x: clamp(x, b.w, W), y: clamp(y, b.h, H), gx, gy };
}

const T = "2026-01-01T12:00:00Z";
const track = (id: string, title: string, artist: string, by: string) =>
  ({ id, source: "youtube" as const, external_id: "", url: "", title, artist, cover_url: null, requested_by: by, status: "queued", created_at: T, started_at: null, ended_at: null, mine: false });
const names = ["Айгерим", "Нұрлан", "dana_live", "Ержан", "Мадина", "TimurKZ", "Әлия", "Саша", "Бекзат", "Kamila"];
const goal: Goal = { id: "sample", title: "Новый микрофон", target_minor: 15_000_000, offset_minor: 0, current_minor: 9_300_000, percent: 62, featured: true, started_at: T, completed_at: null, archived_at: null };

/** Illustrative content for the editor canvas only. The editor labels it as sample data. */
export function sampleData(elements: SceneElement[]): Pick<Snapshot, "leaderboards" | "goals" | "music" | "recent"> {
  const board = Array.from({ length: 50 }, (_, i) => ({ rank: i + 1, key: String(i), name: names[i % 10] + (i > 9 ? ` ${i + 1}` : ""), total_minor: Math.round(5_000_000 / (i + 1.4)) * 1 - (Math.round(5_000_000 / (i + 1.4)) % 10_000) }));
  return {
    leaderboards: Object.fromEntries(elements.filter((e) => e.type === "leaderboard").map((e) => [e.id, board.slice(0, e.props.limit)])),
    goals: [goal],
    music: { playing: track("p", "Название трека", "Исполнитель", "Айгерим"), queue: ["Первый трек", "Второй трек", "Третий трек", "Четвёртый трек", "Пятый трек"].map((t, i) => track(String(i), t, "Исполнитель", names[i + 1])), enabled: true, paused: false, system_paused: false, volume: 0, max_track_seconds: 360 },
    recent: [{ id: "s", donor_name: "Айгерим", message: "", amount_minor: 500_000, confirmed_at: T, aired_at: T }],
  };
}

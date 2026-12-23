import { AnimatePresence, motion } from "framer-motion";
import type { CSSProperties, ReactNode } from "react";
import { safeFont } from "../lib/fonts";
import { money } from "../lib/format";
import type { Goal, Leader, MusicState, SceneElement, Track, AirDonation } from "../lib/types";
import { FONTS } from "./model";

/* Overlays use inline styles only: Browser Sources may run an old Chromium that lacks
   the CSS features the admin UI relies on. */
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const line: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 };
const face = (el: SceneElement, text: string) => safeFont(text, FONTS[el.style.font].css);
const spring = { type: "spring", stiffness: 210, damping: 26 } as const;

export function Shell({ el, children, pad = 0.045 }: { el: SceneElement; children: ReactNode; pad?: number }) {
  const s = el.style, p = Math.min(el.w, el.h * 2) * pad;
  return (
    <div style={{ boxSizing: "border-box", width: el.w, height: el.h, padding: p, overflow: "hidden", color: s.text, fontFamily: FONTS[s.font].css, borderRadius: s.radius, background: rgba(s.background, s.background_opacity), border: s.background_opacity > 0.05 ? `1px solid ${rgba(s.text, 0.13)}` : "none", display: "flex", flexDirection: "column", justifyContent: "center" }}>
      {children}
    </div>
  );
}
const Head = ({ el, size }: { el: SceneElement; size: number }) => el.props.title
  ? <div style={{ ...line, flex: "none", fontFamily: face(el, el.props.title), fontSize: size, fontWeight: 600, marginBottom: size * 0.7, color: el.style.accent }}>{el.props.title}</div> : null;

export function Leaderboard({ el, rows }: { el: SceneElement; rows: Leader[] }) {
  const { accent, text, scale } = el.style;
  // Rows shrink to fit, and beyond a readable minimum the list flows into columns.
  const top = (el.props.title ? 62 : 0) + 40, limit = el.props.limit;
  const cols = Math.max(1, Math.min(Math.floor(el.w / 240) || 1, Math.ceil((limit * 34) / Math.max(60, el.h - top))));
  const perCol = Math.ceil(limit / cols);
  const row = Math.min(72, (el.h - top) / perCol);
  const size = Math.min(row * 0.44, 30) * scale;
  if (limit === 1) return <Champion el={el} leader={rows[0]} />;
  return (
    <Shell el={el}>
      <Head el={el} size={27 * scale} />
      <div style={{ flex: 1, minHeight: 0, columnCount: cols, columnGap: 24, columnFill: "auto" }}>
        {!rows.length && <div style={{ opacity: 0.7, fontSize: 22 * scale }}>Станьте первым в рейтинге</div>}
        <AnimatePresence initial={false}>
          {rows.map((r) => {
            const lead = r.rank === 1;
            return (
              <motion.div key={r.key} layout="position" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={spring}
                style={{ boxSizing: "border-box", breakInside: "avoid", height: row - 6, marginBottom: 6, padding: `0 ${size * 0.6}px`, display: "flex", alignItems: "center", gap: size * 0.6, fontSize: size, borderRadius: Math.min(14, el.style.radius), background: lead ? accent : rgba(text, r.rank <= 3 ? 0.1 : 0.045), color: lead ? "#0b0d10" : text, fontWeight: r.rank <= 3 ? 650 : 450, boxShadow: lead ? `0 0 ${size}px ${rgba(accent, 0.45)}` : "none" }}>
                <span style={{ width: size * 1.65, flex: "none", fontVariantNumeric: "tabular-nums", opacity: lead ? 1 : 0.65 }}>{r.rank}</span>
                <span style={{ ...line, flex: 1, fontFamily: face(el, r.name) }}>{r.name}</span>
                <AnimatePresence>{!!r.change && <motion.span initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} style={{ flex: "none", fontSize: size * 0.72, fontWeight: 700, color: lead ? "#0b0d10" : r.change > 0 ? "#56e39f" : "#ff7a7a" }}>{r.change > 0 ? "▲" : "▼"}{Math.abs(r.change)}</motion.span>}</AnimatePresence>
                {el.props.show_amounts && <motion.span key={r.total_minor} initial={{ scale: 1.25 }} animate={{ scale: 1 }} style={{ flex: "none", fontVariantNumeric: "tabular-nums" }}>{money(r.total_minor)}</motion.span>}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Shell>
  );
}

function Champion({ el, leader }: { el: SceneElement; leader?: Leader }) {
  const u = Math.min(el.h, el.w / 2) * el.style.scale;
  return (
    <Shell el={el}>
      <Head el={el} size={Math.max(16, u * 0.1)} />
      <AnimatePresence mode="wait">
        <motion.div key={leader?.key ?? "none"} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}>
          <div style={{ ...line, fontFamily: face(el, leader?.name ?? ""), fontWeight: 750, fontSize: Math.min(u * 0.26, (el.w * 1.5) / Math.max(6, (leader?.name ?? "Место свободно").length)), color: el.style.accent }}>{leader?.name ?? "Место свободно"}</div>
          {leader && el.props.show_amounts && <div style={{ fontSize: u * 0.17, fontWeight: 600 }}>{money(leader.total_minor)}</div>}
        </motion.div>
      </AnimatePresence>
    </Shell>
  );
}

export function GoalWidget({ el, goals, celebrate }: { el: SceneElement; goals: Goal[]; celebrate: string | null }) {
  const g = el.props.goal_id ? goals.find((x) => x.id === el.props.goal_id) : goals.find((x) => x.featured) ?? goals[0];
  const { accent, text, scale } = el.style, u = Math.min(el.h, el.w / 3.2) / 100 * scale;
  if (!g) return null;
  const done = g.percent >= 100, party = celebrate === g.id;
  return (
    <motion.div animate={party ? { scale: [1, 1.05, 0.98, 1.03, 1] } : { scale: 1 }} transition={{ duration: 1.1 }} style={{ position: "relative", width: el.w, height: el.h }}>
      <Shell el={el}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 * u, fontSize: 19 * u, fontWeight: 650 }}>
          <span style={{ ...line, fontFamily: face(el, el.props.title || g.title) }}>{done ? `Цель достигнута: ${g.title}` : el.props.title || g.title}</span>
          <span style={{ color: accent, fontVariantNumeric: "tabular-nums" }}>{Math.floor(g.percent)}%</span>
        </div>
        <div style={{ position: "relative", height: 20 * u, margin: `${9 * u}px 0`, borderRadius: 10 * u, background: rgba(text, 0.14), overflow: "hidden" }}>
          <motion.div initial={false} animate={{ width: `${Math.min(100, g.percent)}%` }} transition={{ type: "spring", stiffness: 45, damping: 14 }} style={{ position: "relative", height: "100%", borderRadius: 10 * u, background: accent, overflow: "hidden", boxShadow: `0 0 ${14 * u}px ${rgba(accent, 0.6)}` }}>
            <motion.div style={{ position: "absolute", top: 0, bottom: 0, width: "30%", background: "linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent)" }} animate={{ left: ["-30%", "110%"] }} transition={{ duration: 1.8, repeat: Infinity, repeatDelay: 2 }} />
          </motion.div>
        </div>
        {el.props.show_amounts && <div style={{ fontSize: 15 * u, fontVariantNumeric: "tabular-nums" }}>{money(g.current_minor)} <span style={{ opacity: 0.65 }}>из {money(g.target_minor)}</span></div>}
      </Shell>
      <AnimatePresence>
        {party && Array.from({ length: 36 }, (_, i) => {
          const a = (i / 36) * 6.283, d = el.w * (0.25 + (i % 5) * 0.07);
          return <motion.i key={i} style={{ position: "absolute", left: "50%", top: "50%", width: 9 * u, height: 9 * u, borderRadius: i % 2 ? "50%" : 2, background: i % 3 ? accent : text }} initial={{ x: 0, y: 0, opacity: 1, scale: 0 }} animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.55, opacity: 0, scale: 1.6, rotate: 260 }} exit={{ opacity: 0 }} transition={{ duration: 1.9, delay: (i % 6) * 0.12, ease: "easeOut" }} />;
        })}
      </AnimatePresence>
    </motion.div>
  );
}

export function Recent({ el, donation: d }: { el: SceneElement; donation?: AirDonation }) {
  const u = Math.min(el.h, el.w / 4) * el.style.scale;
  if (!d) return null;
  return (
    <Shell el={el}>
      <Head el={el} size={Math.max(13, u * 0.17)} />
      <AnimatePresence mode="wait">
        <motion.div key={d.id} initial={{ opacity: 0, y: u * 0.3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -u * 0.3 }} transition={{ duration: 0.35 }} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 20, fontSize: u * 0.3, fontWeight: 650 }}>
          <span style={{ ...line, fontFamily: face(el, d.donor_name) }}>{d.donor_name}</span>
          {el.props.show_amounts && <span style={{ color: el.style.accent, flex: "none" }}>{money(d.amount_minor)}</span>}
        </motion.div>
      </AnimatePresence>
    </Shell>
  );
}

const Cover = ({ t, size, accent }: { t: Track; size: number; accent: string }) => t.cover_url
  ? <img src={t.cover_url} alt="" style={{ width: size, height: size, flex: "none", objectFit: "cover", borderRadius: size * 0.2 }} />
  : <div style={{ width: size, height: size, flex: "none", borderRadius: size * 0.2, background: rgba(accent, 0.22), display: "grid", placeItems: "center", color: accent, fontSize: size * 0.5 }}>♪</div>;

export function MusicQueue({ el, music }: { el: SceneElement; music: MusicState | null }) {
  const rows = (music?.queue ?? []).slice(0, el.props.limit), top = (el.props.title ? 62 : 0) + 40;
  const row = Math.min(92, Math.max(38, (el.h - top) / Math.min(el.props.limit, 10))), size = row * 0.27 * el.style.scale;
  return (
    <Shell el={el}>
      <Head el={el} size={27 * el.style.scale} />
      <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
        {!rows.length && <div style={{ opacity: 0.7, fontSize: 22 * el.style.scale }}>Очередь пуста</div>}
        <AnimatePresence initial={false}>
          {rows.map((t) => (
            <motion.div key={t.id} layout initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={spring} style={{ height: row, display: "flex", alignItems: "center", gap: row * 0.2 }}>
              <Cover t={t} size={row * 0.72} accent={el.style.accent} />
              <div style={{ minWidth: 0 }}><div style={{ ...line, fontFamily: face(el, t.title), fontSize: size, fontWeight: 600 }}>{t.title}</div><div style={{ ...line, fontFamily: face(el, t.requested_by), fontSize: size * 0.82, opacity: 0.72 }}>{t.requested_by}</div></div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Shell>
  );
}

/** `screen` is the official embedded player. It stays visible: YouTube's rules forbid hiding it. */
export function MusicPlayer({ el, music, screen }: { el: SceneElement; music: MusicState | null; screen: (t: Track) => ReactNode }) {
  const t = music?.playing, size = Math.min(el.w / 22, 34) * el.style.scale;
  return (
    <AnimatePresence>
      {t && (
        <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={{ duration: 0.5 }}>
          <Shell el={el} pad={0.025}>
            <div style={{ flex: 1, minHeight: 200, borderRadius: Math.max(0, el.style.radius - 8), overflow: "hidden", background: "#000" }}>{screen(t)}</div>
            <div style={{ flex: "none", padding: `${size * 0.5}px ${size * 0.3}px 0` }}>
              <div style={{ ...line, fontFamily: face(el, t.title), fontSize: size, fontWeight: 650 }}>{t.title}</div>
              <div style={{ ...line, fontFamily: face(el, t.artist + t.requested_by), fontSize: size * 0.78 }}>{t.artist && <span style={{ opacity: 0.75 }}>{t.artist}, </span>}<span style={{ color: el.style.accent }}>заказ: {t.requested_by}</span></div>
            </div>
          </Shell>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

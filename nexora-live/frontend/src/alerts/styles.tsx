import { motion, type Transition } from "framer-motion";
import type { CSSProperties, ReactNode } from "react";
import { safeFont } from "../lib/fonts";
import { money } from "../lib/format";
import type { Alert } from "./logic";

/** Each scene receives `u`: 1% of the alert box, in px. All sizes derive from it, so an
 *  alert looks the same at any source size. Colours belong to the style, not the theme. */
interface P { a: Alert; u: number; w: number; h: number }
const F = {
  display: '"Unbounded Variable", sans-serif', ui: '"Onest Variable", sans-serif',
  mono: '"JetBrains Mono Variable", "Onest Variable", monospace', serif: '"Playfair Display Variable", "Onest Variable", serif',
};
const abs: CSSProperties = { position: "absolute", left: "50%", top: "50%" };
const center: CSSProperties = { position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" };
const fit = (text: string, max: number, room: number) => Math.min(max, room / Math.max(1, text.length));
const plus = (minor: number) => `+\u00a0${money(minor)}`;
const pop: Transition = { type: "spring", stiffness: 260, damping: 17 };

function Message({ text, size, u, style, delay }: { text: string; size: number; u: number; style?: CSSProperties; delay: number }) {
  if (!text) return null;
  return (
    <motion.div initial={{ opacity: 0, y: 2 * u }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.5 }}
      style={{ fontFamily: F.ui, fontSize: size * u * (text.length > 120 ? 0.78 : 1), lineHeight: 1.32, maxWidth: 80 * u, marginTop: 2.6 * u, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden", ...style }}>
      {text}
    </motion.div>
  );
}

function Kicker({ u, color, delay, font = F.ui, left }: { u: number; color: string; delay: number; font?: string; left?: boolean }) {
  return (
    <motion.div initial={{ opacity: 0, letterSpacing: "0.02em" }} animate={{ opacity: 1, letterSpacing: "0.2em" }} transition={{ delay, duration: 0.7, ease: "easeOut" }}
      style={{ fontFamily: font, fontWeight: 600, fontSize: 2.5 * u, lineHeight: 1.6, color, whiteSpace: "nowrap", marginRight: left ? 0 : "-0.2em" }}>НОВЫЙ ДОНАТ</motion.div>
  );
}

function Neon({ a: { donation: d, intensity }, u }: P) {
  const W = 88 * u, H = 44 * u, sum = plus(d.amount_minor);
  const glow = (c: string) => `0 0 ${0.6 * u}px ${c}, 0 0 ${2 * u}px ${c}, 0 0 ${5 * u}px ${c}88`;
  return (
    <>
      {[0, 1, 2].map((i) => (
        <motion.div key={i} style={{ ...abs, width: W, height: H, marginLeft: -W / 2, marginTop: -H / 2, borderRadius: 7 * u, border: `${0.4 * u}px solid ${i % 2 ? "#ff3dcb" : "#39ffce"}` }}
          initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: [0, 0.8 * intensity, 0], scale: [0.98, 1.12] }} transition={{ duration: 2.1, delay: 0.5 + i * 0.7, repeat: Infinity, ease: "easeOut" }} />
      ))}
      <motion.div style={{ ...abs, width: W, height: H, marginLeft: -W / 2, marginTop: -H / 2, borderRadius: 7 * u, background: "radial-gradient(120% 140% at 50% 0%, #0d2b2ef2, #0a0714f2)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} />
      <svg width={W + 8 * u} height={H + 8 * u} style={{ ...abs, marginLeft: -W / 2 - 4 * u, marginTop: -H / 2 - 4 * u, overflow: "visible", filter: `drop-shadow(0 0 ${1.2 * u}px #39ffce)` }}>
        {["#39ffce", "#ff3dcb"].map((c, i) => (
          <motion.rect key={c} x={4 * u + i * 1.5 * u} y={4 * u + i * 1.5 * u} width={W - i * 3 * u} height={H - i * 3 * u} rx={(7 - i * 1.3) * u} fill="none" stroke={c} strokeWidth={(0.7 - i * 0.35) * u}
            initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.9, delay: i * 0.2, ease: "easeInOut" }} />
        ))}
      </svg>
      <div style={center}>
        <Kicker u={u} color="#8ff7dd" delay={0.45} />
        {/* A tube that flickers before it catches. */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0.15, 1, 0.4, 1] }} transition={{ duration: 0.6, delay: 0.5 }}
          style={{ fontFamily: safeFont(d.donor_name, F.display), fontWeight: 600, fontSize: fit(d.donor_name, 6, 100) * u, color: "#eafffa", textShadow: glow("#39ffce") }}>{d.donor_name}</motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...pop, delay: 0.75 }}
          style={{ fontFamily: F.display, fontWeight: 800, fontSize: fit(sum, 11, 98) * u, lineHeight: 1.25, color: "#fff0fb", textShadow: glow("#ff3dcb") }}>{sum}</motion.div>
        <Message text={d.message} size={3.5} u={u} delay={1} style={{ color: "#d6f5ee", maxWidth: 74 * u, marginTop: 1.2 * u }} />
      </div>
    </>
  );
}

function Glitch({ children, style, u }: { children: string; style: CSSProperties; u: number }) {
  const layer = (c: string, dx: number, clip: string[]) => (
    <motion.span aria-hidden style={{ position: "absolute", inset: 0, color: c }} animate={{ x: [0, dx, -dx, dx / 2, 0, 0], clipPath: clip, opacity: [1, 1, 1, 1, 0, 0] }}
      transition={{ duration: 0.5, repeat: Infinity, repeatDelay: 1.1, ease: "linear" }}>{children}</motion.span>
  );
  return (
    <div style={{ position: "relative", whiteSpace: "nowrap", ...style }}>
      {children}
      {layer("#ff2d55", 1.4 * u, ["inset(10% 0 60% 0)", "inset(60% 0 12% 0)", "inset(30% 0 40% 0)", "inset(75% 0 5% 0)", "inset(0)", "inset(0)"])}
      {layer("#2de2ff", -1.4 * u, ["inset(55% 0 15% 0)", "inset(5% 0 70% 0)", "inset(65% 0 10% 0)", "inset(20% 0 50% 0)", "inset(0)", "inset(0)"])}
    </div>
  );
}

function Cyber({ a: { donation: d, intensity }, u }: P) {
  const sum = plus(d.amount_minor);
  const cut = `polygon(${3 * u}px 0, 100% 0, 100% calc(100% - ${3 * u}px), calc(100% - ${3 * u}px) 100%, 0 100%, 0 ${3 * u}px)`;
  return (
    <motion.div style={{ position: "absolute", inset: 0 }} animate={{ x: [0, -2, 2, -1.2, 0.6, 0].map((v) => v * u * intensity), y: [0, 1.2, -1.4, 0.8, -0.4, 0].map((v) => v * u * intensity) }} transition={{ duration: 0.45, delay: 0.08 }}>
      <motion.div style={{ ...abs, width: 60 * u, height: 60 * u, marginLeft: -30 * u, marginTop: -30 * u, borderRadius: "50%", background: "radial-gradient(circle, #fff, #fff04a 28%, #ff2d5588 52%, transparent 70%)" }} initial={{ scale: 0, opacity: 1 }} animate={{ scale: 2.4, opacity: 0 }} transition={{ duration: 0.65, ease: "easeOut" }} />
      {[0, 0.14].map((delay) => (
        <motion.div key={delay} style={{ ...abs, width: 40 * u, height: 40 * u, marginLeft: -20 * u, marginTop: -20 * u, borderRadius: "50%", border: `${1.2 * u}px solid #fff04a` }} initial={{ scale: 0.1, opacity: 1 }} animate={{ scale: 3.6, opacity: 0 }} transition={{ duration: 0.8, delay, ease: "easeOut" }} />
      ))}
      <div style={center}>
        <motion.div initial={{ scaleX: 0, opacity: 0 }} animate={{ scaleX: 1, opacity: 1 }} transition={{ delay: 0.2, duration: 0.22, ease: "easeOut" }} style={{ position: "relative", clipPath: cut, background: "#fff04a", padding: 0.5 * u }}>
          <div style={{ clipPath: cut, background: "repeating-linear-gradient(0deg, #0b0b0ff5 0 3px, #15151bf5 3px 5px)", padding: `${4 * u}px ${7 * u}px`, minWidth: 66 * u }}>
            <Kicker u={u} color="#fff04a" delay={0.25} font={F.mono} />
            <Glitch u={u} style={{ fontFamily: safeFont(d.donor_name, F.mono), fontWeight: 700, fontSize: fit(d.donor_name, 5.6, 122) * u, color: "#fff" }}>{d.donor_name}</Glitch>
            <Glitch u={u} style={{ fontFamily: F.display, fontWeight: 900, fontSize: fit(sum, 12, 98) * u, lineHeight: 1.2, color: "#fff04a", letterSpacing: "-.03em" }}>{sum}</Glitch>
          </div>
        </motion.div>
        {d.message && (
          <motion.div initial={{ x: -30 * u, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.5, ...pop }} style={{ background: "#ff2d55", marginTop: 1.6 * u, padding: `${1.6 * u}px ${3 * u}px`, clipPath: `polygon(0 0, 100% 0, calc(100% - ${2 * u}px) 100%, 0 100%)` }}>
            <Message text={d.message} size={3.4} u={u} delay={0.55} style={{ color: "#fff", fontWeight: 600, marginTop: 0, maxWidth: 74 * u }} />
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}

const gold: CSSProperties = { backgroundImage: "linear-gradient(100deg, #b9771e 0%, #ffe9a8 22%, #ffc857 40%, #fffbe9 50%, #ffc857 60%, #ffe9a8 78%, #b9771e 100%)", backgroundSize: "220% 100%", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" };

function Royal({ a: { donation: d, intensity }, u }: P) {
  const sum = plus(d.amount_minor), R = 120 * u;
  return (
    <>
      <motion.div style={{ ...abs, width: R, height: R, marginLeft: -R / 2, marginTop: -R / 2, borderRadius: "50%", background: "repeating-conic-gradient(#ffc85766 0 7deg, transparent 7deg 20deg)", WebkitMaskImage: "radial-gradient(circle, #000 10%, transparent 62%)", maskImage: "radial-gradient(circle, #000 10%, transparent 62%)" }}
        initial={{ opacity: 0, scale: 0.4, rotate: 0 }} animate={{ opacity: 0.75 * intensity, scale: 1, rotate: 90 }} transition={{ opacity: { duration: 0.8 }, scale: { duration: 1 }, rotate: { duration: 18, ease: "linear" } }} />
      <motion.div style={{ ...abs, width: 96 * u, height: 58 * u, marginLeft: -48 * u, marginTop: -26 * u, background: "radial-gradient(closest-side, #1c0f05f5 45%, #1c0f05cc 70%, transparent)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }} />
      <div style={center}>
        <motion.svg viewBox="0 0 120 74" style={{ width: 25 * u, filter: `drop-shadow(0 ${0.6 * u}px ${1.6 * u}px #ffc85799)` }} initial={{ y: -34 * u, opacity: 0, rotate: -14 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 170, damping: 11, delay: 0.25 }}>
          <defs><linearGradient id="nx-crown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff1bf" /><stop offset=".5" stopColor="#ffc857" /><stop offset="1" stopColor="#b9771e" /></linearGradient></defs>
          <path d="M14 58 6 20l28 18L60 6l26 32 28-18-8 38z" fill="url(#nx-crown)" stroke="#fff1bf" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="14" y="61" width="92" height="9" rx="3" fill="url(#nx-crown)" />
          {[[6, 18, 5], [60, 6, 6], [114, 18, 5]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#fff1bf" />)}
          <path d="m60 34 7 9-7 9-7-9z" fill="#c3203f" /><circle cx="34" cy="48" r="3.6" fill="#1f8a70" /><circle cx="86" cy="48" r="3.6" fill="#1f8a70" />
        </motion.svg>
        <Kicker u={u} color="#ffc857" delay={0.5} />
        <motion.div initial={{ opacity: 0, y: 2 * u }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.65, duration: 0.6 }} style={{ fontFamily: safeFont(d.donor_name, F.serif), fontWeight: 700, fontStyle: "italic", fontSize: fit(d.donor_name, 7, 150) * u, color: "#fff3d0", marginTop: 1.4 * u, textShadow: `0 ${0.3 * u}px ${1.4 * u}px #000` }}>{d.donor_name}</motion.div>
        <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.85, duration: 0.7 }} style={{ width: 46 * u, height: 0.35 * u, margin: `${1.2 * u}px 0`, background: "linear-gradient(90deg, transparent, #ffc857, transparent)" }} />
        <motion.div initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...pop, delay: 0.9 }}>
          <motion.div style={{ ...gold, fontFamily: F.serif, fontVariantNumeric: "lining-nums", fontWeight: 900, fontSize: fit(sum, 14, 130) * u, lineHeight: 1.15 }} animate={{ backgroundPosition: ["120% 0", "-60% 0"] }} transition={{ duration: 2.6, delay: 1.1, repeat: Infinity, repeatDelay: 0.8 }}>{sum}</motion.div>
        </motion.div>
        <Message text={d.message} size={3.7} u={u} delay={1.25} style={{ color: "#ffeec2", maxWidth: 70 * u, marginTop: 1.6 * u, textShadow: `0 0 ${1.2 * u}px #000` }} />
      </div>
    </>
  );
}

function Portal({ a: { donation: d, intensity }, u }: P) {
  const sum = plus(d.amount_minor);
  /* Rings stay inside the box: 100u is its full width. */
  const ring = (size: number, bg: string, spin: number, delay: number, thick: number) => (
    <motion.div style={{ ...abs, width: size * u, height: size * u, marginLeft: (-size * u) / 2, marginTop: (-size * u) / 2, scaleY: 0.62 }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 1.12, 1], opacity: 1 }} transition={{ duration: 1, delay, ease: "easeOut" }}>
      <motion.div style={{ width: "100%", height: "100%", borderRadius: "50%", background: bg, WebkitMaskImage: `radial-gradient(circle closest-side, transparent ${thick}%, #000 ${thick + 7}%, #000 90%, transparent 100%)`, maskImage: `radial-gradient(circle closest-side, transparent ${thick}%, #000 ${thick + 7}%, #000 90%, transparent 100%)` }} animate={{ rotate: spin > 0 ? 360 : -360 }} transition={{ duration: Math.abs(spin) / intensity, repeat: Infinity, ease: "linear" }} />
    </motion.div>
  );
  return (
    <>
      <motion.div style={{ ...abs, width: 90 * u, height: 58 * u, marginLeft: -45 * u, marginTop: -29 * u, borderRadius: "50%", background: "radial-gradient(closest-side, #05020ffa 58%, #2a1a78cc 78%, transparent)" }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.8, ease: [0.2, 1.3, 0.4, 1] }} />
      {ring(99, "conic-gradient(#8f7bff, transparent 18%, #4cc9ff 34%, transparent 52%, #ff8ae2 70%, transparent 86%, #8f7bff)", 7, 0, 74)}
      {ring(88, "conic-gradient(#4cc9ffcc, transparent 30%, #e6e0ff 48%, transparent 70%, #8f7bffcc)", -4.5, 0.12, 80)}
      <div style={center}>
        {/* Text arrives from the depth of the portal. */}
        <motion.div initial={{ scale: 0.05, opacity: 0, filter: "blur(12px)" }} animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ delay: 0.85, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}>
          <Kicker u={u} color="#b9a9ff" delay={0.9} />
          <div style={{ fontFamily: F.ui, fontWeight: 600, fontSize: fit(d.donor_name, 5.8, 108) * u, color: "#e6e0ff" }}>{d.donor_name}</div>
          <div style={{ fontFamily: F.display, fontWeight: 700, fontSize: fit(sum, 10.5, 84) * u, lineHeight: 1.25, backgroundImage: "linear-gradient(90deg, #a9e6ff, #fff 45%, #ffb9ee)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", filter: `drop-shadow(0 0 ${2.4 * u}px #8f7bff)` }}>{sum}</div>
        </motion.div>
        <Message text={d.message} size={3.3} u={u} delay={1.4} style={{ color: "#dcd6ff", maxWidth: 58 * u, marginTop: 1 * u }} />
      </div>
    </>
  );
}

function Minimal({ a: { donation: d }, u }: P) {
  const sum = plus(d.amount_minor), initial = [...d.donor_name][0]?.toUpperCase();
  return (
    <div style={center}>
      <motion.div initial={{ opacity: 0, y: 6 * u, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        style={{ position: "relative", overflow: "hidden", maxWidth: 92 * u, padding: `${3.4 * u}px ${5 * u}px ${3.4 * u}px ${3.4 * u}px`, borderRadius: 6 * u, background: "linear-gradient(160deg, #1b1f26f2, #0e1115f2)", border: `${Math.max(1, 0.18 * u)}px solid #ffffff2b`, boxShadow: `0 ${3 * u}px ${8 * u}px #0009` }}>
        <motion.div style={{ position: "absolute", top: 0, bottom: 0, width: 24 * u, background: "linear-gradient(90deg, transparent, #ffffff1f, transparent)", transform: "skewX(-18deg)" }} initial={{ left: "-40%" }} animate={{ left: "130%" }} transition={{ duration: 1.3, delay: 0.6 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 3.4 * u, textAlign: "left" }}>
          <div style={{ width: 13 * u, height: 13 * u, flex: "none", borderRadius: 3.6 * u, background: "#c8ff4d", color: "#0b0d10", display: "grid", placeItems: "center", fontFamily: safeFont(initial ?? "", F.display), fontWeight: 700, fontSize: 5.6 * u }}>{initial}</div>
          <div style={{ minWidth: 0 }}>
            <Kicker u={u} color="#c8ff4d" delay={0.3} left />
            <div style={{ fontFamily: F.ui, fontWeight: 500, fontSize: fit(d.donor_name, 4.4, 116) * u, color: "#c3cad5" }}>{d.donor_name}</div>
            <div style={{ fontFamily: F.display, fontWeight: 600, fontSize: fit(sum, 8, 90) * u, lineHeight: 1.2, color: "#fff", letterSpacing: "-.02em" }}>{sum}</div>
          </div>
        </div>
        <Message text={d.message} size={3.7} u={u} delay={0.45} style={{ color: "#e4e8ee", textAlign: "left", maxWidth: 78 * u, marginLeft: 0.4 * u }} />
      </motion.div>
    </div>
  );
}

export const SCENES: Record<Alert["style"], (p: P) => ReactNode> = { neon: Neon, cyber: Cyber, royal: Royal, portal: Portal, minimal: Minimal };

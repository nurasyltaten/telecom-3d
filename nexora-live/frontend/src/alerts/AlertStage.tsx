import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import type { Alert } from "./logic";
import { runParticles } from "./particles";
import { play } from "./sound";
import { SCENES } from "./styles";

function Playing({ alert, w, h, onDone, mute }: { alert: Alert; w: number; h: number; onDone: () => void; mute?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!mute) {
      try { play(alert.sound, alert.volume); } catch { /* no audio device: the visual still runs */ }
    }
    const stop = runParticles(canvas.current!, Math.round(w), Math.round(h), alert.style, alert.intensity);
    const t = setTimeout(() => done.current(), alert.duration_ms);
    return () => { stop(); clearTimeout(t); };
  }, []);
  const Scene = SCENES[alert.style];
  return (
    <motion.div style={{ position: "absolute", inset: 0 }} exit={{ opacity: 0, scale: 0.94, filter: "blur(6px)" }} transition={{ duration: 0.45, ease: "easeIn" }}>
      {alert.style !== "minimal" && <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: w, height: h }} />}
      <Scene a={alert} u={Math.min(w, h * 1.4) / 100} w={w} h={h} />
      {alert.style === "minimal" && <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: w, height: h }} />}
    </motion.div>
  );
}

/** Shows one alert at a time; the next starts only after the previous has left. */
export function AlertStage({ alert, w, h, onDone, mute }: { alert: Alert | null; w: number; h: number; onDone: () => void; mute?: boolean }) {
  return (
    <div style={{ position: "relative", width: w, height: h, overflow: "hidden" }}>
      <AnimatePresence mode="wait">{alert && <Playing key={alert.key} alert={alert} w={w} h={h} onDone={onDone} mute={mute} />}</AnimatePresence>
    </div>
  );
}

import { MotionConfig } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { AlertStage } from "../alerts/AlertStage";
import { SeenDonations, toAlert, type Alert } from "../alerts/logic";
import { api, ApiError } from "../lib/api";
import { LiveSocket, type ServerEvent } from "../lib/socket";
import type { Snapshot } from "../lib/types";
import { ElementView } from "./ElementView";
import { Player } from "./players";

/** Browser Source. Problems are never drawn on air: a broken overlay is an empty one. */
export default function OverlayPage() {
  const { token = "" } = useParams();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [queue, setQueue] = useState<Alert[]>([]);
  const [party, setParty] = useState<string | null>(null);
  const [box, setBox] = useState({ w: innerWidth, h: innerHeight });
  const seen = useRef(new SeenDonations());
  const playing = useRef("");
  const latest = useRef<Snapshot | null>(null);

  const push = useCallback((a: Alert) => setQueue((q) => [...q, a]), []);

  useEffect(() => {
    document.body.style.background = "transparent";
    document.body.style.overflow = "hidden";
    const onResize = () => setBox({ w: innerWidth, h: innerHeight });
    addEventListener("resize", onResize);
    let dead = false, retry = 0, loading = false, again = false;

    const load = async () => {
      if (loading) { again = true; return; }
      loading = true;
      try {
        let s = await api.get<Snapshot>(`/overlay/${token}`);
        if (dead) return;
        seen.current.begin(s.server_time, s.recent);
        const hasAlerts = s.scene.elements.some((e) => e.type === "alerts");
        const missed = seen.current.missed(s.recent);
        if (hasAlerts && s.alerts.enabled) missed.forEach((d) => push(toAlert(d, s.alerts)));
        const old = latest.current;
        // On pause the picture freezes; money that arrives meanwhile appears after RESUME.
        if (s.paused && old) s = { ...s, leaderboards: { ...s.leaderboards, ...old.leaderboards }, goals: old.goals.length ? old.goals : s.goals, recent: old.recent };
        latest.current = s;
        setSnap(s);
      } catch (e) {
        if (dead) return;
        if (e instanceof ApiError && e.status === 404) { setSnap(null); setQueue([]); console.warn(e.message); }
        else { clearTimeout(retry); retry = window.setTimeout(load, 5000); }
      } finally {
        loading = false;
        if (again && !dead) { again = false; void load(); }
      }
    };

    const onEvent = ({ type, data }: ServerEvent) => {
      const s = latest.current, alerts = s?.scene.elements.some((e) => e.type === "alerts");
      if (type === "control.changed" && s) { latest.current = { ...s, paused: data.paused }; setSnap(latest.current); }
      if (type === "donation.confirmed") { if (s && alerts && seen.current.take(data) && s.alerts.enabled) push(toAlert(data, s.alerts)); return; }
      if (type === "alert.replay") { if (s && alerts) push(toAlert(data, s.alerts, `${data.id}-${Date.now()}`)); return; }
      if (type === "alert.test") { if (s && alerts) push({ key: `test-${Date.now()}`, donation: data, style: data.style, sound: data.sound, duration_ms: data.duration_ms, intensity: 1.2, volume: s.alerts.volume }); return; }
      if (type === "alert.skip") { setQueue((q) => q.slice(1)); return; }
      if (type === "goal.completed" && !s?.paused) { setParty(data.id); setTimeout(() => setParty(null), 4500); }
      if ((type === "overlay.changed" || type === "overlay.revoked") && data.scene_id !== s?.scene.id) return;
      void load();
    };
    const sock = new LiveSocket("/ws/overlay", { event: onEvent, status: (st) => st === "denied" && (setSnap(null), setQueue([])), ready: () => void load() }, { token }).start();
    // Day and week ratings roll over at midnight without any event.
    const tick = setInterval(load, 5 * 60_000);
    return () => { dead = true; removeEventListener("resize", onResize); clearTimeout(retry); clearInterval(tick); sock.stop(); };
  }, [token, push]);

  const report = useCallback(async (id: string, event: "ended" | "failed") => {
    for (let i = 0; i < 6; i++) {
      try { await api.post(`/overlay/${token}/player`, { request_id: id, event }); return; }
      catch (e) {
        if (e instanceof ApiError && e.status === 404) return;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
      }
    }
  }, [token]);

  if (!snap) return null;
  // An alert already on screen finishes; the next one waits for RESUME.
  const head = queue[0], onAir = head && (!snap.paused || playing.current === head.key) ? head : null;
  if (onAir) playing.current = onAir.key;
  const { scene, music } = snap, scale = Math.min(box.w / scene.width, box.h / scene.height);
  return (
    <MotionConfig reducedMotion="never">
      <div style={{ position: "fixed", left: 0, top: 0, width: scene.width, height: scene.height, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        {scene.elements.map((el) => (
          <div key={el.id} style={{ position: "absolute", left: el.x, top: el.y, width: el.w, height: el.h, opacity: el.style.opacity }}>
            <ElementView el={el} data={snap} celebrate={party}
              alerts={<AlertStage alert={onAir} w={el.w} h={el.h} onDone={() => setQueue((q) => q.slice(1))} />}
              screen={(t) => <Player key={t.id} track={t} paused={!!(music?.paused || music?.system_paused)} volume={music?.volume ?? 0} maxSeconds={music?.max_track_seconds ?? 360} onEnd={(e) => report(t.id, e)} />} />
          </div>
        ))}
      </div>
    </MotionConfig>
  );
}

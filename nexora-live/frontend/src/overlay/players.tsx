import { useEffect, useRef, useState } from "react";
import type { Track } from "../lib/types";

/* Playback goes through the platforms' own embedded players only. */
declare global { interface Window { YT?: any; SC?: any; onYouTubeIframeAPIReady?: () => void } }

const loading = new Map<string, Promise<void>>();
function script(src: string, ready: () => boolean): Promise<void> {
  if (ready()) return Promise.resolve();
  let p = loading.get(src);
  if (!p) {
    p = new Promise<void>((ok, fail) => {
      const s = document.createElement("script");
      s.src = src;
      s.onerror = () => { s.remove(); loading.delete(src); fail(new Error("load")); };
      document.head.append(s);
      const started = Date.now();
      const poll = setInterval(() => {
        if (ready()) { clearInterval(poll); ok(); }
        else if (Date.now() - started > 15_000) { clearInterval(poll); loading.delete(src); fail(new Error("timeout")); }
      }, 100);
    });
    loading.set(src, p);
  }
  return p;
}

interface Props { track: Track; paused: boolean; volume: number; maxSeconds: number; onEnd: (e: "ended" | "failed") => void }
interface Controls { play(): void; pause(): void; volume(v: number): void; destroy(): void }

export function Player({ track, paused, volume, maxSeconds, onEnd }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const ctl = useRef<Controls | null>(null);
  const latest = useRef({ paused, volume, maxSeconds, onEnd });
  latest.current = { paused, volume, maxSeconds, onEnd };
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let dead = false, sent = false, timer = 0, retry = 0;
    const end = (e: "ended" | "failed") => { if (!dead && !sent) { sent = true; latest.current.onEnd(e); } };
    const watch = (seconds: () => number) => { timer = window.setInterval(() => { if (seconds() >= latest.current.maxSeconds) end("ended"); }, 1000); };
    const host = document.createElement("div");
    box.current!.replaceChildren(host);
    setProblem("");

    const start = async () => {
      if (track.source === "youtube") {
        await script("https://www.youtube.com/iframe_api", () => !!window.YT?.Player);
        if (dead) return;
        const p = new window.YT.Player(host, {
          width: "100%", height: "100%", videoId: track.external_id,
          playerVars: { autoplay: latest.current.paused ? 0 : 1, playsinline: 1, rel: 0, origin: location.origin },
          events: {
            onReady: () => {
              p.setVolume(latest.current.volume);
              ctl.current = { play: () => p.playVideo(), pause: () => p.pauseVideo(), volume: (v) => p.setVolume(v), destroy: () => p.destroy() };
              if (!latest.current.paused) p.playVideo();
              watch(() => p.getCurrentTime?.() ?? 0);
            },
            onStateChange: (e: any) => { if (e.data === 0) end("ended"); },
            onError: (e: any) => {
              // 100/101/150: this video is gone or not embeddable. Anything else is about the
              // setup, and skipping would silently burn the whole queue.
              if ([5, 100, 101, 150].includes(e.data)) end("failed");
              else setProblem(`YouTube отклонил воспроизведение (код ${e.data})`);
            },
          },
        });
      } else {
        await script("https://w.soundcloud.com/player/api.js", () => !!window.SC?.Widget);
        if (dead) return;
        const f = document.createElement("iframe");
        f.allow = "autoplay";
        f.title = track.title;
        f.style.cssText = "width:100%;height:100%;border:0";
        f.src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(track.url)}&auto_play=${!latest.current.paused}&visual=true&show_comments=false`;
        host.replaceWith(f);
        const w = window.SC.Widget(f), E = window.SC.Widget.Events;
        let pos = 0;
        w.bind(E.READY, () => {
          w.setVolume(latest.current.volume);
          ctl.current = { play: () => w.play(), pause: () => w.pause(), volume: (v) => w.setVolume(v), destroy: () => f.remove() };
        });
        w.bind(E.PLAY_PROGRESS, (e: any) => { pos = e.currentPosition / 1000; });
        w.bind(E.FINISH, () => end("ended"));
        w.bind(E.ERROR, () => end("failed"));
        watch(() => pos);
      }
    };
    start().catch(() => {
      if (dead) return;
      setProblem("Плеер не загрузился, пробуем снова");
      retry = window.setTimeout(() => setAttempt((n) => n + 1), 10_000);
    });
    return () => {
      dead = true;
      clearInterval(timer);
      clearTimeout(retry);
      try { ctl.current?.destroy(); } catch { /* already gone */ }
      ctl.current = null;
      box.current?.replaceChildren();
    };
  }, [track.id, attempt]);

  useEffect(() => { if (paused) ctl.current?.pause(); else ctl.current?.play(); }, [paused]);
  useEffect(() => { ctl.current?.volume(volume); }, [volume]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={box} style={{ width: "100%", height: "100%" }} />
      {problem && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 20, textAlign: "center", fontSize: 20, color: "#fff", background: "#000c" }}>{problem}</div>}
    </div>
  );
}

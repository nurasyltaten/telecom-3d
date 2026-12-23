import { motion } from "framer-motion";
import { BarChart3, ExternalLink, HandCoins, Layers, LayoutDashboard, LogOut, Menu, MonitorSmartphone, Music2, Pause, Play, Plug, Radio, Settings, Target, Trophy, WifiOff, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, NavLink, useLocation, useOutlet } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { duration } from "../lib/format";
import type { Overview } from "../lib/types";
import { Button, cx, ErrorState, Modal, Text, useConfirm } from "../ui";
import { desktop } from "../lib/device";
import { LiveProvider, sendCommand, useAction, useControl, useMe, useSocketStatus } from "./live";
import { useQuery } from "@tanstack/react-query";

const NAV = [
  ["/app", "Обзор", LayoutDashboard], ["/app/donations", "Донаты", HandCoins], ["/app/leaderboard", "Рейтинг", Trophy],
  ["/app/music", "Музыка", Music2], ["/app/overlays", "Overlay Studio", Layers], ["/app/goals", "Цели", Target],
  ["/app/analytics", "Аналитика", BarChart3], ["/app/devices", "Устройства", MonitorSmartphone], ["/app/integrations", "Интеграции", Plug], ["/app/settings", "Настройки", Settings],
] as const;

export const Logo = () => (
  <span className="flex items-center gap-2.5 font-display text-[15px] font-semibold tracking-[-.01em]">
    <img src="/favicon.svg" alt="" className="h-8 w-8" />NEXORA<span className="-ml-1 text-lime">LIVE</span>
  </span>
);
export const useOverview = () => useQuery({ queryKey: ["overview"], queryFn: () => api.get<Overview>("/overview"), refetchInterval: 120_000 });

export default function Shell() {
  const me = useMe();
  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/login" replace />;
  if (me.data) return <LiveProvider><Frame /></LiveProvider>;
  if (me.error) return <div className="grid min-h-dvh place-items-center"><ErrorState error={me.error} retry={() => me.refetch()} /></div>;
  return null;
}

function Frame() {
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation(), page = useOutlet(), status = useSocketStatus();
  const channel = useMe().data!.channel, o = useOverview().data;
  const control = useControl();
  const badges: Record<string, number | undefined> = { "/app/donations": (o?.pending_donations ?? 0) + (control.data?.signals.total ?? 0), "/app/music": o?.music.pending };
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [pathname]);
  const logout = useAction(() => api.post("/auth/logout"), { onDone: () => location.assign("/login") });
  return (
    <div className="lg:pl-[248px]">
      {menu && <button aria-label="Закрыть меню" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMenu(false)} />}
      <aside className={cx("fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-white/[.07] bg-[#0d1013] p-4 transition-transform duration-300 lg:visible lg:translate-x-0", menu ? "translate-x-0" : "invisible -translate-x-full")}>
        <div className="flex h-10 items-center justify-between px-1.5"><Logo /><Button variant="ghost" size="sm" className="lg:hidden" aria-label="Закрыть меню" onClick={() => setMenu(false)} icon={<X size={18} />} /></div>
        <nav aria-label="Разделы" className="mt-6 flex flex-1 flex-col gap-0.5 overflow-y-auto">
          {NAV.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === "/app"} className={({ isActive }) => cx("relative flex h-[42px] items-center gap-3 rounded-[11px] px-3 text-[15px] transition-colors", isActive ? "font-medium text-ink" : "text-muted hover:bg-white/[.04] hover:text-ink")}>
              {({ isActive }) => <>
                {isActive && <motion.span layoutId="nav" className="absolute inset-0 rounded-[11px] border border-white/[.08] bg-white/[.08]" transition={{ type: "spring", stiffness: 480, damping: 40 }} />}
                <Icon size={18} className={cx("relative", isActive && "text-lime")} /><span className="relative flex-1">{label}</span>
                {!!badges[to] && <span aria-label={`Ждут решения: ${badges[to]}`} className="num relative grid h-[22px] min-w-[22px] place-items-center rounded-full bg-gold px-1.5 text-[12.5px] font-semibold text-bg">{badges[to]}</span>}
              </>}
            </NavLink>
          ))}
        </nav>
        <a href={`/c/${channel.slug}`} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-3 rounded-[11px] border border-white/[.08] p-3 hover:bg-white/[.04]">
          <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-medium">{channel.name}</span><span className="block truncate text-[13px] text-muted">Страница для зрителей</span></span><ExternalLink size={16} className="text-muted" />
        </a>
        <button type="button" onClick={() => logout.mutate()} className="mt-1 flex h-10 items-center gap-3 rounded-[11px] px-3 text-[14.5px] text-muted hover:text-ink"><LogOut size={17} />Выйти</button>
      </aside>
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-white/[.06] bg-bg/80 px-4 backdrop-blur-lg sm:px-8">
        <Button variant="ghost" className="-ml-2 lg:hidden" aria-label="Открыть меню" onClick={() => setMenu(true)} icon={<Menu size={20} />} />
        <LiveControl live={o?.live ?? null} ready={!!o} />
        <span className="ml-auto" />
        {status === "lost" && <span role="status" className="flex items-center gap-2 text-[14px] text-gold"><WifiOff size={16} /><span className="hidden sm:inline">Связь потеряна, переподключаемся</span></span>}
        <SystemSwitch live={!!o?.live} />
      </header>
      <main className="mx-auto max-w-[1320px] px-4 py-7 sm:px-8">
        <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: "easeOut" }}>{page}</motion.div>
      </main>
    </div>
  );
}

/** PAUSE stops everything on air at once; donations keep arriving and wait. */
function SystemSwitch({ live }: { live: boolean }) {
  const c = useControl().data?.control, status = useSocketStatus();
  const run = useAction((kind: "pause" | "resume") => sendCommand(kind), { refresh: ["control", "music"] });
  useEffect(() => { if (c) desktop?.status({ paused: c.paused, connected: status === "open", live }); }, [c?.paused, status, live]);
  useEffect(() => desktop?.onCommand((k) => run.mutate(k)), []);
  if (!c) return null;
  return (
    <div className="flex shrink-0 items-center gap-3">
      <span className={cx("hidden items-center gap-2 text-[13px] font-semibold tracking-wide md:flex", c.paused ? "text-gold" : "text-ok")}><span className={cx("h-2 w-2 rounded-full", c.paused ? "bg-gold" : "bg-ok")} />{c.paused ? `PAUSED${c.waiting_alerts ? `, ждут: ${c.waiting_alerts}` : ""}` : "ACTIVE"}</span>
      <Button size="sm" variant={c.paused ? "primary" : "default"} busy={run.isPending} aria-label={c.paused ? "Возобновить систему" : "Поставить систему на паузу"} icon={c.paused ? <Play size={16} /> : <Pause size={16} />} onClick={() => run.mutate(c.paused ? "resume" : "pause")}><span className="hidden sm:inline">{c.paused ? "Возобновить" : "Пауза"}</span></Button>
    </div>
  );
}

function LiveControl({ live, ready }: { live: Overview["live"]; ready: boolean }) {
  const [open, setOpen] = useState(false), [title, setTitle] = useState(""), confirm = useConfirm();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const refresh = ["overview", "leaderboard", "streams", "analytics"];
  const start = useAction((t: string) => api.post("/streams/start", { title: t }), { done: "Эфир начат. Новые донаты пойдут в его рейтинг.", refresh, onDone: () => { setOpen(false); setTitle(""); } });
  const stop = useAction(() => api.post("/streams/stop"), { done: "Эфир завершён и сохранён в истории", refresh });
  if (!ready) return null;
  if (live) return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-danger/15 px-3 py-1 text-[13px] font-semibold text-danger"><span className="h-2 w-2 animate-pulse rounded-full bg-danger" />В эфире</span>
      <span className="hidden min-w-0 truncate text-[15px] sm:inline"><span className="font-medium">{live.title}</span><span className="num text-muted"> {duration(live.started_at, null)}</span></span>
      <Button size="sm" busy={stop.isPending} onClick={async () => { if (await confirm({ title: "Завершить учёт эфира?", text: "Рейтинг «За эфир» обнулится, итоги останутся в истории. На трансляцию в TikTok это не влияет.", action: "Завершить" })) stop.mutate(); }}>Завершить</Button>
    </div>
  );
  return (
    <>
      <Button size="sm" variant="primary" icon={<Radio size={16} />} onClick={() => setOpen(true)}>Начать эфир</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Начать эфир">
        <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) start.mutate(title); }}>
          <Text label="Название" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} autoFocus placeholder="Вечерний эфир" hint="Включает рейтинг и статистику эфира в NEXORA. Саму трансляцию запускайте в TikTok LIVE Studio или OBS." />
          <div className="mt-6 flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Отмена</Button><Button type="submit" variant="primary" busy={start.isPending} disabled={!title.trim()}>Начать</Button></div>
        </form>
      </Modal>
    </>
  );
}

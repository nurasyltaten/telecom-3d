import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, Reorder, useDragControls } from "framer-motion";
import { Check, ChevronDown, ChevronUp, ExternalLink, GripVertical, ListMusic, Pause, Play, Plus, SkipForward, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAction, useChannel } from "../app/live";
import { api } from "../lib/api";
import { dateTime, plural } from "../lib/format";
import type { MusicState, Paged, Scene, Track } from "../lib/types";
import { Badge, Button, CopyButton, Empty, Load, Note, PageHead, Panel, Range } from "../ui";

type State = MusicState & { pending: Track[] };
const REFRESH = ["music", "overview"];

export const TrackLine = ({ t, children, lead }: { t: Track; children?: ReactNode; lead?: ReactNode }) => (
  <div className="flex items-center gap-3 py-2">
    {lead}
    {t.cover_url ? <img src={t.cover_url} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-white/[.07]"><ListMusic size={18} /></span>}
    <div className="min-w-0 flex-1"><a href={t.url} target="_blank" rel="noreferrer" className="block truncate font-medium hover:text-lime">{t.title}</a><div className="truncate text-[14px] text-muted">{[t.artist, `заказ: ${t.requested_by}`].filter(Boolean).join(", ")}</div></div>
    <div className="flex shrink-0 gap-1">{children}</div>
  </div>
);

export default function Music() {
  const q = useQuery({ queryKey: ["music"], queryFn: () => api.get<State>("/music") });
  const scenes = useQuery({ queryKey: ["overlays"], queryFn: () => api.get<{ scenes: Scene[] }>("/overlays") }).data?.scenes;
  const connected = scenes?.some((s) => s.connected && s.elements.some((e) => e.type === "music_player"));
  const slug = useChannel().slug, [url, setUrl] = useState("");
  const add = useAction(() => api.post<Track>("/music", { url }), { done: "Трек добавлен", refresh: REFRESH, onDone: () => setUrl("") });
  const act = useAction((a: { id: string; do: string }) => api.post(`/music/${a.id}/${a.do}`), { refresh: REFRESH });
  return (
    <>
      <PageHead title="Музыка" note="Треки играют в официальном плеере YouTube или SoundCloud внутри вашего оверлея."><CopyButton value={`${location.origin}/c/${slug}?tab=music`} label="Ссылка для заказов" /></PageHead>
      <Load q={q}>{(m) => (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]">
          <div className="flex min-w-0 flex-col gap-5">
            {!connected && scenes && <Note tone="warn"><b>Плеер не подключён.</b> Музыка зазвучит, когда вы добавите сцену «Music Player» в OBS или TikTok LIVE Studio. <Link className="text-lime" to="/app/overlays">Открыть сцены</Link></Note>}
            <Now m={m} />
            <Panel title={`Очередь${m.queue.length ? `, ${plural(m.queue.length, "трек", "трека", "треков")}` : ""}`}><Queue queue={m.queue} remove={(id) => act.mutate({ id, do: "remove" })} /></Panel>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <Panel title="Добавить трек"><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (url.trim()) add.mutate(); }}><input aria-label="Ссылка на трек" className="field" value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} placeholder="Ссылка YouTube или SoundCloud" /><Button type="submit" variant="primary" aria-label="Добавить" busy={add.isPending} disabled={!url.trim()} icon={<Plus size={18} />} /></form></Panel>
            <Panel title="Ждут одобрения" action={m.pending.length > 0 && <Badge tone="warn">{m.pending.length}</Badge>}>
              {m.pending.length ? <ul><AnimatePresence initial={false}>{m.pending.map((t) => <motion.li key={t.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 30 }}><TrackLine t={t}><Button size="sm" variant="primary" aria-label={`Одобрить ${t.title}`} title="Одобрить" icon={<Check size={16} />} onClick={() => act.mutate({ id: t.id, do: "approve" })} /><Button size="sm" aria-label={`Отклонить ${t.title}`} title="Отклонить" icon={<X size={16} />} onClick={() => act.mutate({ id: t.id, do: "reject" })} /></TrackLine></motion.li>)}</AnimatePresence></ul>
                : <p className="text-[14.5px] text-muted">Новых заказов нет. {m.enabled ? "" : "Приём заказов выключен. "}<Link className="text-lime" to="/app/settings?tab=music">Правила заказов</Link></p>}
            </Panel>
            <PlayHistory />
          </div>
        </div>)}</Load>
    </>
  );
}

function Now({ m }: { m: State }) {
  const t = m.playing, [vol, setVol] = useState(m.volume), sent = useRef(m.volume);
  useEffect(() => { setVol(m.volume); sent.current = m.volume; }, [m.volume]);
  const next = useAction(() => api.post("/music/next"), { refresh: REFRESH });
  const player = useAction((b: { paused?: boolean; volume?: number }) => api.put("/music/player", b), { refresh: REFRESH });
  return (
    <Panel className="relative overflow-hidden">
      {t?.cover_url && <img src={t.cover_url} alt="" className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-[.18] blur-2xl" />}
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        {t?.cover_url ? <motion.img key={t.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} src={t.cover_url} alt="" className="h-32 w-32 rounded-2xl object-cover shadow-2xl" /> : <div className="grid h-32 w-32 shrink-0 place-items-center rounded-2xl bg-white/[.06] text-faint"><ListMusic size={34} /></div>}
        <div className="min-w-0 flex-1">
          <div className="text-[14px] text-muted">{t ? (m.system_paused ? "Система на паузе" : m.paused ? "На паузе" : "Сейчас играет") : "Тишина"}</div>
          <div className="truncate text-xl font-semibold">{t?.title ?? "Ничего не играет"}</div>
          {t && <div className="flex items-center gap-2 truncate text-[15px] text-muted">{[t.artist, `заказ: ${t.requested_by}`].filter(Boolean).join(", ")}<a href={t.url} target="_blank" rel="noreferrer" aria-label="Открыть источник"><ExternalLink size={14} /></a></div>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {t && <Button busy={player.isPending} icon={m.paused ? <Play size={16} /> : <Pause size={16} />} onClick={() => player.mutate({ paused: !m.paused })}>{m.paused ? "Продолжить" : "Пауза"}</Button>}
            <Button variant={t ? "default" : "primary"} busy={next.isPending} disabled={!t && !m.queue.length} icon={t ? <SkipForward size={16} /> : <Play size={16} />} onClick={() => next.mutate()}>{t ? "Пропустить" : "Включить очередь"}</Button>
            <div className="min-w-[150px] flex-1 sm:max-w-[220px] sm:pl-3"><Range label="Громкость" unit="%" min={0} max={100} value={vol} onChange={setVol} onCommit={() => { if (vol !== sent.current) { sent.current = vol; player.mutate({ volume: vol }); } }} /></div>
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Queue({ queue, remove }: { queue: Track[]; remove: (id: string) => void }) {
  const [items, setItems] = useState(queue), dragging = useRef(false), current = useRef(items);
  current.current = items;
  useEffect(() => { if (!dragging.current) setItems(queue); }, [queue]);
  const save = useAction((ids: string[]) => api.put("/music/order", { ids }), { refresh: REFRESH });
  const shift = (i: number, d: number) => { const n = [...items]; [n[i], n[i + d]] = [n[i + d], n[i]]; setItems(n); save.mutate(n.map((t) => t.id)); };
  if (!items.length) return <Empty icon={<ListMusic size={22} />} title="Очередь пуста">Добавьте трек или дождитесь заказов зрителей.</Empty>;
  return (
    <Reorder.Group axis="y" values={items} onReorder={setItems}>
      {items.map((t, i) => <Row key={t.id} t={t} start={() => { dragging.current = true; }} end={() => { dragging.current = false; save.mutate(current.current.map((x) => x.id)); }}>
        <Button size="sm" variant="ghost" aria-label={`Поднять ${t.title}`} disabled={!i} icon={<ChevronUp size={16} />} onClick={() => shift(i, -1)} />
        <Button size="sm" variant="ghost" aria-label={`Опустить ${t.title}`} disabled={i === items.length - 1} icon={<ChevronDown size={16} />} onClick={() => shift(i, 1)} />
        <Button size="sm" variant="ghost" aria-label={`Удалить ${t.title}`} icon={<Trash2 size={15} />} onClick={() => remove(t.id)} />
      </Row>)}
    </Reorder.Group>
  );
}
function Row({ t, children, start, end }: { t: Track; children: ReactNode; start: () => void; end: () => void }) {
  const c = useDragControls();
  return <Reorder.Item value={t} dragListener={false} dragControls={c} onDragStart={start} onDragEnd={end} className="relative rounded-xl" whileDrag={{ backgroundColor: "#1a1e25", boxShadow: "0 12px 30px #000a", zIndex: 1 }}><TrackLine t={t} lead={<span aria-hidden onPointerDown={(e) => c.start(e)} className="hidden cursor-grab touch-none text-faint sm:block"><GripVertical size={17} /></span>}>{children}</TrackLine></Reorder.Item>;
}

const DONE: Record<string, string> = { played: "сыграл", skipped: "пропущен", failed: "ошибка плеера" };
function PlayHistory() {
  const [limit, setLimit] = useState(8);
  const q = useQuery({ queryKey: ["music", "history", limit], queryFn: () => api.get<Paged<Track>>(`/music/history?limit=${limit}`), placeholderData: (p) => p });
  return <Panel title="История"><Load q={q}>{({ items, total }) => items.length ? <><ul className="space-y-3">{items.map((t) => <li key={t.id} className="text-[14.5px]"><a href={t.url} target="_blank" rel="noreferrer" className="block truncate hover:text-lime">{t.title}</a><span className="text-[13.5px] text-muted">{DONE[t.status]}, {dateTime(t.ended_at!)}</span></li>)}</ul>{total > limit && limit < 100 && <Button size="sm" variant="ghost" className="mt-3 -ml-3" onClick={() => setLimit(Math.min(100, limit + 20))}>Показать ещё</Button>}</> : <p className="text-[14.5px] text-muted">Сыгранные треки появятся здесь.</p>}</Load></Panel>;
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ExternalLink, HandCoins, ListMusic, Music2, Search, SearchX, Trophy, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useAction } from "../app/live";
import { api, ApiError } from "../lib/api";
import { displayFont } from "../lib/fonts";
import { money, parseTenge, plural, shortMoney } from "../lib/format";
import { LiveSocket } from "../lib/socket";
import type { Intent, PublicChannel, Track } from "../lib/types";
import { Badge, Button, CopyButton, cx, Empty, ErrorState, Note, Panel, Progress, Segmented, Skeleton, Text, Toggle } from "../ui";

const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } } };

export default function Viewer() {
  const { slug = "" } = useParams(), qc = useQueryClient(), [params, setParams] = useSearchParams(), tab = params.get("tab") ?? "donate";
  const q = useQuery({ queryKey: ["public", slug], queryFn: () => api.get<PublicChannel>(`/public/${slug}`), refetchInterval: 60_000 });
  const found = !!q.data;
  useEffect(() => {
    if (!found) return;
    let t = 0;
    // Spread refetches so a popular stream does not hit the server all at once.
    const refresh = () => { clearTimeout(t); t = window.setTimeout(() => { void qc.invalidateQueries({ queryKey: ["public", slug] }); void qc.invalidateQueries({ queryKey: ["intent"] }); }, 150 + Math.random() * 1200); };
    const s = new LiveSocket(`/ws/public/${slug}`, { event: refresh, status: () => undefined, ready: (again) => again && refresh() }).start();
    return () => { clearTimeout(t); s.stop(); };
  }, [slug, found, qc]);
  if (q.error && !q.data) return <div className="grid min-h-dvh place-items-center">{q.error instanceof ApiError && q.error.status === 404 ? <Empty icon={<SearchX />} title="Канал не найден">Проверьте ссылку в профиле стримера.</Empty> : <ErrorState error={q.error} retry={() => q.refetch()} />}</div>;
  if (!q.data) return <div className="mx-auto max-w-[1000px] p-5"><Skeleton className="h-[70vh]" /></div>;
  const c = q.data;
  return (
    <div className="mx-auto max-w-[1040px] px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
      <header className="mb-8"><div className="mb-3 h-6">{c.live && <Badge tone="bad"><span className="h-2 w-2 animate-pulse rounded-full bg-danger" />В эфире: {c.live}</Badge>}</div><h1 style={displayFont(c.name)} className="font-display text-[clamp(30px,7vw,52px)] font-semibold leading-[1.05] tracking-[-.035em] [overflow-wrap:anywhere]">{c.name}</h1></header>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.45fr_1fr]">
        <div className="min-w-0"><div className="mb-4 flex"><Segmented label="Что сделать" value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} options={[["donate", "Поддержать"], ["music", "Заказать музыку"]]} /></div>
          <AnimatePresence mode="wait"><motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>{tab === "music" ? <Music c={c} /> : <Donate c={c} />}</motion.div></AnimatePresence></div>
        <aside className="flex min-w-0 flex-col gap-5">
          {c.goals.map((g) => <Panel key={g.id}><div className="flex justify-between gap-3"><span className="min-w-0 truncate font-medium">{g.title}</span><span className="num font-semibold">{Math.floor(g.percent)}%</span></div><div className="my-3"><Progress percent={g.percent} done={g.percent >= 100} /></div><p className="num text-[14.5px] text-muted">{money(g.current_minor)} из {money(g.target_minor)}</p></Panel>)}
          <Panel title={c.leaderboard.period === "stream" ? "ТОП эфира" : "ТОП донатеров"}>{c.leaderboard.items.length ? <ol className="space-y-2.5">{c.leaderboard.items.map((l) => <li key={l.rank} className="flex items-center gap-3"><span className={cx("num w-6 font-semibold", l.rank === 1 ? "text-gold" : "text-faint")}>{l.rank}</span><span className="min-w-0 flex-1 truncate">{l.name}</span><span className="num text-muted">{money(l.total_minor)}</span></li>)}</ol> : <Empty icon={<Trophy size={20} />} title="Место лидера свободно" />}</Panel>
        </aside>
      </div>
    </div>
  );
}

function Donate({ c }: { c: PublicChannel }) {
  const key = `nx-intent-${c.slug}`, [id, setId] = useState(() => store.get(key));
  const keep = (v: string | null) => { store.set(key, v); setId(v); };
  if (id) return <Pay c={c} id={id} again={() => keep(null)} />;
  if (!c.donations.enabled) return <Panel><Empty icon={<HandCoins size={22} />} title="Донаты сейчас выключены">Загляните позже.</Empty></Panel>;
  return <DonateForm c={c} done={(i) => keep(i.id)} />;
}

function DonateForm({ c, done }: { c: PublicChannel; done: (i: Intent) => void }) {
  const d = c.donations, [name, setName] = useState(store.get("nx-name") ?? ""), [anon, setAnon] = useState(false), [msg, setMsg] = useState(""), [sum, setSum] = useState("");
  const amount = parseTenge(sum), low = amount !== null && amount < d.min_amount_minor;
  const go = useAction(() => api.post<Intent>(`/public/${c.slug}/donations`, { donor_name: anon ? "" : name, anonymous: anon, message: msg, amount_minor: amount }), { onDone: (i) => { if (!anon) store.set("nx-name", name); done(i); } });
  return (
    <Panel><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
      <div><Text label="Сумма, ₸" inputMode="decimal" className="!text-2xl font-semibold" value={sum} onChange={(e) => setSum(e.target.value)} placeholder="1 000" error={sum && !amount ? "Введите сумму, например 1500" : low ? `Минимум ${money(d.min_amount_minor)}` : undefined} />
        <div className="mt-3 flex flex-wrap gap-2">{d.quick_amounts_minor.map((a) => <Button key={a} size="sm" aria-pressed={amount === a} variant={amount === a ? "primary" : "default"} onClick={() => setSum(String(a / 100))}>{a >= 1_000_000 ? `${shortMoney(a)} ₸` : money(a)}</Button>)}</div></div>
      {!anon && <Text label="Ваше имя в эфире" value={name} maxLength={40} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />}
      <Toggle label="Остаться анонимным" hint="Сумма засчитается, но в рейтинг вы не попадёте" checked={anon} onChange={setAnon} />
      <Text label="Сообщение стримеру" value={msg} maxLength={300} hint="Покажем в эфире" onChange={(e) => setMsg(e.target.value)} />
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={go.isPending} disabled={!amount || low || (!anon && !name.trim())}>Получить код для перевода</Button>
    </form></Panel>
  );
}

function Pay({ c, id, again }: { c: PublicChannel; id: string; again: () => void }) {
  const q = useQuery({ queryKey: ["intent", c.slug, id], queryFn: () => api.get<Intent>(`/public/${c.slug}/donations/${id}`), refetchInterval: (x) => (x.state.data?.status === "pending" ? 20_000 : false) });
  if (q.error && !q.data) return <Panel><ErrorState error={q.error} retry={() => q.refetch()} /><div className="flex justify-center"><Button variant="ghost" onClick={again}>Создать новую заявку</Button></div></Panel>;
  if (!q.data) return <Skeleton className="h-72" />;
  const i = q.data;
  if (i.status === "confirmed") return <Panel><motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring" }}><Empty icon={<Check size={26} className="text-ok" />} title="Донат получен, спасибо!" action={<Button variant="primary" onClick={again}>Отправить ещё</Button>}>{i.donor_name}, {money(i.amount_minor)} уже в эфире.</Empty></motion.div></Panel>;
  if (i.status !== "pending") return <Panel><Empty icon={<X size={24} />} title={i.status === "expired" ? "Срок заявки истёк" : i.status === "reversed" ? "Донат отменён" : "Стример отклонил заявку"} action={<Button variant="primary" onClick={again}>Новая заявка</Button>}>{i.status === "expired" ? "Если вы уже перевели деньги, стример всё ещё может их зачислить." : "Если вы перевели деньги, напишите стримеру."}</Empty></Panel>;
  return (
    <Panel><div className="space-y-6">
      <div><p className="text-muted">Переведите в Kaspi</p><p className="font-display text-4xl font-semibold tracking-[-.03em]">{money(i.amount_minor)}</p></div>
      <div className="rounded-2xl border border-lime/30 bg-lime/[.06] p-5"><p className="text-[14.5px] text-muted">Укажите этот код в комментарии к переводу</p><div className="mt-2 flex flex-wrap items-center justify-between gap-3"><span className="font-mono text-[34px] font-semibold tracking-[.08em]">{i.code}</span><CopyButton value={i.code} label="Скопировать код" /></div></div>
      {c.donations.instructions && <p className="[overflow-wrap:anywhere]">{c.donations.instructions}</p>}
      {c.donations.kaspi_link ? <a href={c.donations.kaspi_link} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-[11px] bg-lime font-semibold text-bg hover:bg-[#d8ff80]">Открыть Kaspi<ExternalLink size={17} /></a> : !c.donations.instructions && <Note tone="warn">Стример ещё не указал, куда переводить. Спросите реквизиты в чате эфира.</Note>}
      <div className="flex items-center gap-3 text-[15px]"><span className="relative flex h-3 w-3"><span className="absolute h-full w-full animate-ping rounded-full bg-gold/60" /><span className="h-3 w-3 rounded-full bg-gold" /></span><span role="status">Ждём подтверждения поступления</span></div>
      <p className="text-[14px] text-muted">Страница обновится сама. Скриншот присылать не нужно: стример видит перевод в своём Kaspi. Код действует {plural(c.donations.ttl_hours, "час", "часа", "часов")}.</p>
      <Button variant="ghost" className="-ml-4" onClick={again}>Начать заново</Button>
    </div></Panel>
  );
}

const ST: Record<string, ["ok" | "warn" | "bad" | "plain" | "info", string]> = { pending: ["warn", "На проверке"], queued: ["info", "В очереди"], playing: ["ok", "Играет"], played: ["plain", "Сыграл"], skipped: ["plain", "Пропущен"], failed: ["bad", "Не воспроизвёлся"], rejected: ["bad", "Отклонён"], removed: ["plain", "Удалён"] };
const Song = ({ t, right }: { t: Pick<Track, "title" | "artist" | "cover_url"> & { requested_by?: string }; right?: React.ReactNode }) => <div className="flex items-center gap-3">{t.cover_url ? <img src={t.cover_url} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-white/[.07]"><Music2 size={18} /></span>}<div className="min-w-0 flex-1"><div className="truncate font-medium">{t.title}</div><div className="truncate text-[14px] text-muted">{[t.artist, t.requested_by && `заказ: ${t.requested_by}`].filter(Boolean).join(", ")}</div></div>{right}</div>;

function Music({ c }: { c: PublicChannel }) {
  const [url, setUrl] = useState(""), [name, setName] = useState(store.get("nx-name") ?? ""), [found, setFound] = useState<(Track & { url: string }) | null>(null);
  const look = useAction(() => api.post<Track>(`/public/${c.slug}/music/preview`, { url }), { onDone: setFound });
  const send = useAction(() => api.post<Track>(`/public/${c.slug}/music`, { url: found!.url, requested_by: name }), { done: "Заказ отправлен", refresh: ["public"], onDone: () => { store.set("nx-name", name); setFound(null); setUrl(""); } });
  const active = c.my_requests.filter((r) => ["pending", "queued", "playing"].includes(r.status)).length, full = active >= c.music_limit;
  return (
    <div className="space-y-5">
      <Panel>{!c.music.enabled ? <Empty icon={<Music2 size={22} />} title="Заказ музыки выключен">Стример включит его, когда будет готов.</Empty> : full ? <Empty icon={<ListMusic size={22} />} title="Вы заказали максимум">Следующий трек можно добавить, когда сыграет один из ваших.</Empty>
        : <div className="space-y-5"><form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (url.trim()) look.mutate(); }}><div className="min-w-0 flex-1"><Text label="Ссылка на песню" value={url} maxLength={500} inputMode="url" onChange={(e) => { setUrl(e.target.value); setFound(null); }} placeholder="YouTube или SoundCloud" /></div>{!found && <Button type="submit" busy={look.isPending} disabled={!url.trim()} icon={<Search size={16} />}>Найти</Button>}</form>
          {found && <motion.form initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) send.mutate(); }}><div className="rounded-xl bg-white/[.05] p-3"><Song t={found} /></div><Text label="Ваше имя" value={name} maxLength={40} autoComplete="nickname" onChange={(e) => setName(e.target.value)} /><Button type="submit" variant="primary" size="lg" className="w-full" busy={send.isPending} disabled={!name.trim()}>Заказать</Button></motion.form>}
          <p className="text-[14px] text-muted">Можно держать {plural(c.music_limit, "активный заказ", "активных заказа", "активных заказов")} одновременно.</p></div>}</Panel>
      {c.my_requests.length > 0 && <Panel title="Мои заказы"><ul className="space-y-3">{c.my_requests.map((t) => <li key={t.id}><Song t={{ ...t, requested_by: undefined }} right={<Badge tone={ST[t.status][0]}>{ST[t.status][1]}</Badge>} /></li>)}</ul></Panel>}
      <Panel title="Очередь">{c.music.playing || c.music.queue.length ? <ul className="space-y-3">{c.music.playing && <li><Song t={c.music.playing} right={<Badge tone="ok">Играет</Badge>} /></li>}{c.music.queue.map((t, i) => <li key={t.id}><Song t={t} right={<span className="num text-faint">{i + 1}</span>} /></li>)}</ul> : <Empty icon={<ListMusic size={22} />} title="Очередь пуста">Ваш трек может стать первым.</Empty>}</Panel>
    </div>
  );
}

import { AnimatePresence, motion } from "framer-motion";
import { Crown, HandCoins, History, Music2, Pause, Target, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useChannel } from "../app/live";
import { useOverview } from "../app/Shell";
import { displayFont } from "../lib/fonts";
import { ago, dateTime, duration, money, plural, time } from "../lib/format";
import type { Overview as O } from "../lib/types";
import { AnimatedNumber, Badge, CopyButton, Empty, Load, Panel, Progress, Skeleton } from "../ui";
import { BarChart } from "../ui/BarChart";

const more = "text-[14px] text-muted hover:text-ink";
const Stat = ({ label, children }: { label: string; children: ReactNode }) => <div className="min-w-0"><div className="text-[14px] text-muted">{label}</div><div className="mt-1 truncate text-[22px] font-semibold">{children}</div></div>;

export default function Overview() {
  return <Load q={useOverview()} skeleton={<div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-[420px] lg:col-span-2" /><Skeleton className="h-[420px]" /></div>}>{(o) => <Board o={o} />}</Load>;
}

function Board({ o }: { o: O }) {
  const link = `${location.origin}/c/${useChannel().slug}`, top = o.top.items[0], g = o.goal;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Panel className="lg:col-span-2" pad={false}>
        <div className="flex flex-wrap items-end justify-between gap-6 p-6 pb-0">
          <div>
            <h1 className="text-[15px] text-muted">{o.live ? "Собрано за этот эфир" : "Собрано за всё время"}</h1>
            <div className="mt-1 font-display text-[clamp(34px,6vw,54px)] font-semibold leading-none tracking-[-.035em]"><AnimatedNumber as="money" value={(o.stream ?? o.all).total_minor} /></div>
          </div>
          {o.pending_donations > 0 && <Link to="/app/donations?status=pending"><Badge tone="warn">{plural(o.pending_donations, "заявка ждёт", "заявки ждут", "заявок ждут")} проверки</Badge></Link>}
        </div>
        <div className="grid grid-cols-2 gap-5 p-6 sm:grid-cols-4">
          {o.stream
            ? <><Stat label="Донатов за эфир"><AnimatedNumber value={o.stream.donations} /></Stat><Stat label="Донатеров за эфир"><AnimatedNumber value={o.stream.donors} /></Stat><Stat label="Всего собрано"><AnimatedNumber as="money" value={o.all.total_minor} /></Stat><Stat label="Всего донатеров"><AnimatedNumber value={o.all.donors} /></Stat></>
            : <><Stat label="Донатов"><AnimatedNumber value={o.all.donations} /></Stat><Stat label="Донатеров"><AnimatedNumber value={o.all.donors} /></Stat></>}
        </div>
        <div className="px-6 pb-5"><h2 className="mb-6 text-[15px] font-medium">Активность за сутки</h2>
          <BarChart title="Сумма донатов по часам за последние 24 часа" every={4} data={o.activity.map((a) => ({ key: a.at, label: time(a.at), value: a.total_minor, tip: money(a.total_minor), sub: plural(a.count, "донат", "доната", "донатов") }))} />
        </div>
      </Panel>

      <div className="flex flex-col gap-5">
        <Panel className="relative overflow-hidden">
          <div className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-gold/15 blur-3xl" />
          <div className="flex items-center gap-2 text-[14px] text-gold"><Crown size={17} />{o.top.period === "stream" ? "Лидер эфира" : "Лидер за всё время"}</div>
          <AnimatePresence mode="wait">
            <motion.div key={top?.key ?? "none"} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              {top ? <><div style={displayFont(top.name)} className="mt-3 truncate font-display text-2xl font-semibold tracking-[-.02em]">{top.name}</div><div className="mt-1 text-lg text-muted"><AnimatedNumber as="money" value={top.total_minor} /></div></>
                : <p className="mt-3 text-[15px] text-muted">Место свободно. Первый подтверждённый донат займёт его.</p>}
            </motion.div>
          </AnimatePresence>
          {o.top.items.length > 1 && <ol className="mt-4 space-y-2 border-t border-white/[.07] pt-4 text-[14.5px]">{o.top.items.slice(1, 4).map((l) => <li key={l.key} className="flex gap-3"><span className="num w-4 text-faint">{l.rank}</span><span className="min-w-0 flex-1 truncate">{l.name}</span><span className="num text-muted">{money(l.total_minor)}</span></li>)}</ol>}
          <Link to="/app/leaderboard" className={`mt-4 inline-flex items-center gap-1.5 ${more}`}><Trophy size={15} />Весь рейтинг</Link>
        </Panel>
        <Panel title="Цель эфира" action={<Link to="/app/goals" className={more}>Все цели</Link>} className="flex-1">
          {g ? <><div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{g.title}</span><span className="num font-display text-xl font-semibold">{Math.floor(g.percent)}%</span></div>
            <div className="my-3"><Progress percent={g.percent} done={!!g.completed_at} /></div>
            <div className="num text-[14.5px] text-muted"><span className="text-ink">{money(g.current_minor)}</span> из {money(g.target_minor)}</div></>
            : <Empty icon={<Target size={22} />} title="Цели пока нет" action={<Link to="/app/goals" className="font-medium text-lime">Создать цель</Link>}>Зрители охотнее поддерживают, когда видят, на что идёт сбор.</Empty>}
        </Panel>
      </div>

      <Panel title="Последние донаты" action={<Link to="/app/donations" className={more}>Все донаты</Link>} className="lg:col-span-2">
        {o.recent.length ? (
          <ul className="-mx-2">
            <AnimatePresence initial={false}>
              {o.recent.map((d) => (
                <motion.li key={d.id} layout initial={{ opacity: 0, y: -14, backgroundColor: "#c8ff4d33" }} animate={{ opacity: 1, y: 0, backgroundColor: "#c8ff4d00" }} exit={{ opacity: 0 }} transition={{ backgroundColor: { duration: 2 } }} className="flex items-center gap-4 rounded-xl px-2 py-2.5">
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{d.donor_name}</div>{d.message && <div className="truncate text-[14px] text-muted">{d.message}</div>}</div>
                  <div className="text-right"><div className="num font-semibold">{money(d.amount_minor)}</div><div className="text-[13px] text-faint">{ago(d.confirmed_at)}</div></div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        ) : <Empty icon={<HandCoins size={22} />} title="Донатов ещё не было" action={<CopyButton value={link} label="Скопировать ссылку для зрителей" variant="primary" />}>Разместите ссылку в профиле TikTok. Заявки зрителей появятся в разделе «Донаты».</Empty>}
      </Panel>

      <Panel title="Музыка" action={<Link to="/app/music" className={more}>Очередь</Link>}>
        {o.music.playing || o.music.queued || o.music.pending ? <>
          {o.music.playing && <div className="mb-4 flex items-center gap-3 rounded-xl bg-white/[.05] p-3">
            {o.music.playing.cover_url && <img src={o.music.playing.cover_url} alt="" className="h-12 w-12 rounded-lg object-cover" />}
            <div className="min-w-0"><div className="truncate font-medium">{o.music.playing.title}</div><div className="flex items-center gap-1.5 text-[14px] text-muted">{o.music.paused ? <><Pause size={13} />На паузе</> : `Заказ: ${o.music.playing.requested_by}`}</div></div></div>}
          <ol className="space-y-2.5 text-[14.5px]">{o.music.queue.map((t, i) => <li key={t.id} className="flex gap-3"><span className="num text-faint">{i + 1}</span><span className="min-w-0 truncate">{t.title}</span></li>)}</ol>
          <p className="mt-4 text-[14px] text-muted">{plural(o.music.queued, "трек", "трека", "треков")} в очереди{o.music.pending > 0 && <>, <Link className="text-gold" to="/app/music">{plural(o.music.pending, "ждёт", "ждут", "ждут")} одобрения</Link></>}</p>
        </> : <Empty icon={<Music2 size={22} />} title="Очередь пуста">Заказы зрителей и ваши треки появятся здесь.</Empty>}
      </Panel>

      <Panel title="Предыдущие эфиры" action={<Link to="/app/analytics" className={more}>Аналитика</Link>} className="lg:col-span-3">
        {o.streams.length ? <ul className="divide-y divide-white/[.06]">{o.streams.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
            <span className="min-w-[180px] flex-1 font-medium">{s.title}</span><span className="text-[14.5px] text-muted">{dateTime(s.started_at)}, {duration(s.started_at, s.ended_at)}</span>
            <span className="text-[14.5px] text-muted sm:w-32 sm:text-right">{plural(s.donations, "донат", "доната", "донатов")}</span><span className="num font-semibold sm:w-36 sm:text-right">{money(s.total_minor)}</span>
          </li>))}</ul>
          : <Empty icon={<History size={22} />} title="Истории пока нет">Нажмите «Начать эфир» вверху. После завершения итоги сохранятся здесь.</Empty>}
      </Panel>
    </div>
  );
}

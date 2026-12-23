import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, BarChart3 } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { dateTime, dayMonth, duration, money, plural } from "../lib/format";
import type { Report } from "../lib/types";
import { AnimatedNumber, Empty, Load, PageHead, Panel, Segmented } from "../ui";
import { BarChart } from "../ui/BarChart";

function Delta({ now, before }: { now: number; before: number }) {
  if (!before) return <span className="text-[14px] text-faint">нет данных для сравнения</span>;
  const p = Math.round(((now - before) / before) * 100), up = p >= 0;
  return <span className={`inline-flex items-center gap-1 text-[14px] ${up ? "text-ok" : "text-danger"}`}>{up ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}{Math.abs(p)}% к прошлому периоду</span>;
}

export default function Analytics() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["analytics", days], queryFn: () => api.get<Report>(`/analytics?days=${days}`), placeholderData: (p) => p });
  return (
    <>
      <PageHead title="Аналитика" note="Только подтверждённые донаты."><Segmented label="Период" value={days} onChange={setDays} options={[[7, "7 дней"], [30, "30 дней"], [90, "90 дней"]]} /></PageHead>
      <Load q={q}>{(r) => (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Panel className="lg:col-span-3">
            <div className="mb-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <div><div className="text-[14px] text-muted">Собрано</div><div className="my-1 font-display text-[28px] font-semibold tracking-[-.03em]"><AnimatedNumber as="money" value={r.totals.total_minor} /></div><Delta now={r.totals.total_minor} before={r.previous.total_minor} /></div>
              <div><div className="text-[14px] text-muted">Донатов</div><div className="my-1 text-[26px] font-semibold"><AnimatedNumber value={r.totals.donations} /></div><Delta now={r.totals.donations} before={r.previous.donations} /></div>
              <div><div className="text-[14px] text-muted">Донатеров</div><div className="my-1 text-[26px] font-semibold"><AnimatedNumber value={r.totals.donors} /></div><Delta now={r.totals.donors} before={r.previous.donors} /></div>
              <div><div className="text-[14px] text-muted">Средний донат</div><div className="my-1 text-[26px] font-semibold"><AnimatedNumber as="money" value={r.average_minor} /></div><span className="text-[14px] text-muted">крупнейший {money(r.largest_minor)}</span></div>
            </div>
            <h2 className="mb-6 font-semibold">По дням</h2>
            <BarChart title={`Сумма донатов по дням за ${r.days} дней`} height={240} every={r.days === 7 ? 1 : r.days === 30 ? 7 : 21} data={r.daily.map((d) => ({ key: d.date, label: dayMonth(d.date), value: d.total_minor, tip: money(d.total_minor), sub: plural(d.count, "донат", "доната", "донатов") }))} />
          </Panel>
          <Panel title="В какие часы донатят" className="lg:col-span-1"><div className="pt-5"><BarChart title="Сумма донатов по часу суток" every={6} data={r.by_hour.map((v, h) => ({ key: String(h), label: `${String(h).padStart(2, "0")}:00`, value: v, tip: money(v) }))} /></div></Panel>
          <Panel title="Эфиры" className="lg:col-span-2">
            {r.streams.length ? <div className="overflow-x-auto"><table className="w-full min-w-[540px] text-[14.5px]"><thead className="text-left text-[13.5px] text-muted"><tr><th className="pb-2 font-normal">Эфир</th><th className="pb-2 font-normal">Начало</th><th className="pb-2 font-normal">Длился</th><th className="pb-2 text-right font-normal">Донатеров</th><th className="pb-2 text-right font-normal">Собрано</th></tr></thead>
              <tbody className="divide-y divide-white/[.06]">{r.streams.map((s) => <tr key={s.id}><td className="max-w-[220px] truncate py-3 pr-4 font-medium">{s.title}</td><td className="pr-4 text-muted">{dateTime(s.started_at)}</td><td className="pr-4 text-muted">{s.ended_at ? duration(s.started_at, s.ended_at) : "идёт"}</td><td className="num text-right">{s.donors}</td><td className="num text-right font-semibold">{money(s.total_minor)}</td></tr>)}</tbody></table></div>
              : <Empty icon={<BarChart3 size={22} />} title="Эфиров ещё не было">Начните первый эфир кнопкой вверху.</Empty>}
          </Panel>
        </div>)}</Load>
    </>
  );
}

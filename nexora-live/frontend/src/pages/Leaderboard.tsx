import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Crown, Trophy } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { displayFont } from "../lib/fonts";
import { plural } from "../lib/format";
import type { Leader, Period } from "../lib/types";
import { PERIODS } from "../overlay/model";
import { AnimatedNumber, cx, Empty, Load, PageHead, Panel, Segmented } from "../ui";

export default function Leaderboard() {
  const [period, setPeriod] = useState<Period>("all"), [limit, setLimit] = useState(10);
  const q = useQuery({ queryKey: ["leaderboard", period, limit], queryFn: () => api.get<{ items: Leader[]; live: boolean }>(`/leaderboard?period=${period}&limit=${limit}`), refetchInterval: 300_000, placeholderData: (p) => p });
  return (
    <>
      <PageHead title="Рейтинг донатеров" note="Обновляется сразу после подтверждения доната. Анонимные донаты в рейтинг не входят.">
        <Link to="/app/overlays" className="text-[15px] font-medium text-lime">Вывести в эфир</Link>
      </PageHead>
      <div className="mb-5 flex flex-wrap gap-3">
        <Segmented label="Период" value={period} onChange={setPeriod} options={Object.entries(PERIODS) as [Period, string][]} />
        <Segmented label="Размер" value={limit} onChange={setLimit} options={[[3, "ТОП-3"], [10, "ТОП-10"], [50, "ТОП-50"]]} />
      </div>
      <Load q={q}>{({ items, live }) => !items.length
        ? <Panel><Empty icon={<Trophy size={22} />} title={period === "stream" && !live ? "Эфир не идёт" : "За этот период донатов нет"}>{period === "stream" && !live ? "Начните эфир, и рейтинг пойдёт с нуля." : "Рейтинг появится после первого подтверждённого доната."}</Empty></Panel>
        : <Panel pad={false} className="overflow-hidden p-2">
          <ol>
            <AnimatePresence initial={false}>
              {items.map((l) => (
                <motion.li key={l.key} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 30 }}
                  className={cx("flex items-center gap-4 rounded-xl px-4", l.rank === 1 ? "mb-1 bg-gradient-to-r from-gold/20 to-gold/[.03] py-5" : l.rank <= 3 ? "py-3.5" : "py-2.5")}>
                  <span className={cx("num w-8 font-display font-semibold", l.rank === 1 ? "text-gold" : l.rank <= 3 ? "text-ink" : "text-faint")}>{l.rank === 1 ? <Crown size={24} aria-label="1" /> : l.rank}</span>
                  <span style={displayFont(l.name)} className={cx("min-w-0 flex-1 truncate", l.rank === 1 ? "font-display text-xl font-semibold" : l.rank <= 3 ? "text-[17px] font-medium" : "")}>{l.name}</span>
                  {!!l.change && <span title="За последние 10 минут" className={cx("num text-[13.5px] font-semibold", l.change > 0 ? "text-ok" : "text-danger")}>{l.change > 0 ? "▲" : "▼"}{Math.abs(l.change)}</span>}
                  <span className="hidden text-[14px] text-muted sm:block">{plural(l.count ?? 0, "донат", "доната", "донатов")}</span>
                  <span className={cx("text-right font-semibold sm:min-w-[130px]", l.rank === 1 && "text-xl")}><AnimatedNumber as="money" value={l.total_minor} /></span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </Panel>}</Load>
    </>
  );
}

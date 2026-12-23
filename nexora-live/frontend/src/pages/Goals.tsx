import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Archive, Pencil, Plus, Star, Target, Trash2 } from "lucide-react";
import { useState } from "react";
import { useAction } from "../app/live";
import { api } from "../lib/api";
import { dateTime, money, parseTenge } from "../lib/format";
import type { Goal } from "../lib/types";
import { AnimatedNumber, Badge, Button, Empty, Load, Modal, PageHead, Panel, Progress, Segmented, Text, useConfirm } from "../ui";

export default function Goals() {
  const [archived, setArchived] = useState(0), [edit, setEdit] = useState<Goal | "new" | null>(null), confirm = useConfirm();
  const q = useQuery({ queryKey: ["goals", archived], queryFn: () => api.get<Goal[]>(`/goals?archived=${!!archived}`) });
  const refresh = ["goals", "overview"];
  const feature = useAction((id: string) => api.post(`/goals/${id}/feature`), { done: "Теперь это главная цель", refresh });
  const archive = useAction((id: string) => api.post(`/goals/${id}/archive`), { done: "Цель в архиве", refresh });
  const remove = useAction((id: string) => api.del(`/goals/${id}`), { done: "Цель удалена", refresh });
  return (
    <>
      <PageHead title="Цели" note="Каждый подтверждённый донат пополняет все активные цели. Главная цель видна на обзоре и в оверлее."><Button variant="primary" icon={<Plus size={17} />} onClick={() => setEdit("new")}>Новая цель</Button></PageHead>
      <div className="mb-5"><Segmented label="Список" value={archived} onChange={setArchived} options={[[0, "Активные"], [1, "Архив"]]} /></div>
      <Load q={q}>{(goals) => !goals.length
        ? <Panel><Empty icon={<Target size={22} />} title={archived ? "Архив пуст" : "Нет активных целей"} action={!archived && <Button variant="primary" onClick={() => setEdit("new")}>Создать цель</Button>}>{archived ? "Сюда попадут цели, которые вы завершите." : "Например, «Новый микрофон» или «Призы для розыгрыша»."}</Empty></Panel>
        : <div className="grid gap-5 md:grid-cols-2"><AnimatePresence initial={false}>{goals.map((g) => (
          <motion.div key={g.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
            <Panel className="h-full">
              <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{g.title}</h2><div className="flex shrink-0 gap-2">{g.completed_at && <Badge tone="ok">Достигнута</Badge>}{g.featured && <Badge tone="warn"><Star size={13} />Главная</Badge>}</div></div>
              <div className="mt-5 flex items-end justify-between gap-3"><div className="font-display text-[26px] font-semibold tracking-[-.02em]"><AnimatedNumber as="money" value={g.current_minor} /></div><div className="num text-lg text-muted">{Math.floor(g.percent)}%</div></div>
              <div className="my-3"><Progress percent={g.percent} done={!!g.completed_at} /></div>
              <p className="text-[14.5px] text-muted">Цель {money(g.target_minor)}, с {dateTime(g.started_at)}{g.archived_at && ` по ${dateTime(g.archived_at)}`}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                {!g.archived_at && <>
                  {!g.featured && <Button size="sm" icon={<Star size={15} />} onClick={() => feature.mutate(g.id)}>Сделать главной</Button>}
                  <Button size="sm" icon={<Pencil size={15} />} onClick={() => setEdit(g)}>Изменить</Button>
                  <Button size="sm" variant="ghost" icon={<Archive size={15} />} onClick={async () => { if (await confirm({ title: "Завершить цель?", text: "Она перестанет пополняться и исчезнет из оверлея. Итог останется в архиве.", action: "В архив" })) archive.mutate(g.id); }}>В архив</Button>
                </>}
                {g.archived_at && <Button size="sm" variant="danger" icon={<Trash2 size={15} />} onClick={async () => { if (await confirm({ title: "Удалить цель?", text: "Донаты не изменятся, но сама цель исчезнет навсегда.", action: "Удалить", danger: true })) remove.mutate(g.id); }}>Удалить</Button>}
              </div>
            </Panel>
          </motion.div>))}</AnimatePresence></div>}</Load>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Новая цель" : "Изменить цель"}>{edit && <Form goal={edit === "new" ? null : edit} close={() => setEdit(null)} />}</Modal>
    </>
  );
}

function Form({ goal, close }: { goal: Goal | null; close: () => void }) {
  const [title, setTitle] = useState(goal?.title ?? ""), [target, setTarget] = useState(goal ? String(goal.target_minor / 100) : ""), [offset, setOffset] = useState(goal?.offset_minor ? String(goal.offset_minor / 100) : "");
  const t = parseTenge(target), o = offset.trim() === "" || offset.trim() === "0" ? 0 : parseTenge(offset);
  const save = useAction(() => { const b = { title, target_minor: t, offset_minor: o }; return goal ? api.put(`/goals/${goal.id}`, b) : api.post(`/goals`, b); }, { done: goal ? "Цель сохранена" : "Цель создана", refresh: ["goals", "overview"], onDone: close });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Text label="На что собираем" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} autoFocus />
      <Text label="Сумма, ₸" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} error={target && !t ? "Введите сумму больше нуля" : undefined} />
      <Text label="Уже собрано вне платформы, ₸" inputMode="decimal" value={offset} onChange={(e) => setOffset(e.target.value)} placeholder="0" error={o === null ? "Введите сумму или оставьте пустым" : undefined} hint="Прибавится к донатам" />
      <div className="flex justify-end gap-2 pt-2"><Button onClick={close}>Отмена</Button><Button type="submit" variant="primary" busy={save.isPending} disabled={!title.trim() || !t || o === null}>Сохранить</Button></div>
    </form>
  );
}

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Download, HandCoins, History, Pencil, Plus, RotateCcw, Search, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAction } from "../app/live";
import { api } from "../lib/api";
import { dateTime, money, parseTenge } from "../lib/format";
import { Operator } from "../app/Operator";
import { Signals, SongLink } from "../app/Signals";
import type { Donation, Paged } from "../lib/types";
import { Badge, Button, Empty, Load, Modal, Note, PageHead, Panel, Segmented, Skeleton, Text, Toggle, useConfirm } from "../ui";

const REFRESH = ["donations", "overview", "leaderboard", "goals", "analytics"];
const STATUS: Record<Donation["status"], ["ok" | "warn" | "bad" | "plain", string]> = {
  pending: ["warn", "Ждёт проверки"], confirmed: ["ok", "Подтверждён"], rejected: ["bad", "Отклонён"], reversed: ["bad", "Отменён"], expired: ["plain", "Истёк"],
};
const PROVIDER: Record<string, string> = { kaspi_manual: "вручную", kaspi_pay: "Kaspi Pay" };
const SIZE = 25;
type Dialog = { kind: "confirm" | "reject" | "reverse" | "edit" | "history"; d: Donation } | { kind: "add" } | null;

export default function Donations() {
  const [params, setParams] = useSearchParams(), status = params.get("status") ?? "";
  const [typed, setTyped] = useState(""), [q, setQ] = useState(""), [page, setPage] = useState(0), [dialog, setDialog] = useState<Dialog>(null);
  useEffect(() => { const t = setTimeout(() => { setQ(typed.trim()); setPage(0); }, 300); return () => clearTimeout(t); }, [typed]);
  const filter = new URLSearchParams({ ...(status && { status }), ...(q && { q }) });
  const list = useQuery({ queryKey: ["donations", status, q, page], queryFn: () => api.get<Paged<Donation>>(`/donations?${filter}&limit=${SIZE}&offset=${page * SIZE}`), placeholderData: (p) => p });
  const alert = useAction((d: Donation) => api.post(`/donations/${d.id}/alert`), { done: "Алерт отправлен в оверлей", refresh: ["donations", "overview"] });
  const close = () => setDialog(null);
  return (
    <>
      <PageHead title="Донаты" note="Подтверждайте заявку только после того, как увидели деньги в своём приложении Kaspi. Скриншот от зрителя не доказательство.">
        <a href={`/api/donations/export.csv?${filter}`} className="inline-flex h-[42px] items-center gap-2 rounded-[11px] border border-white/10 bg-white/[.07] px-4 text-[15px] hover:bg-white/[.12]"><Download size={16} />CSV</a>
        <Button variant="primary" icon={<Plus size={17} />} onClick={() => setDialog({ kind: "add" })}>Добавить донат</Button>
      </PageHead>
      <div className="mb-5 space-y-5 empty:hidden"><Operator onlyMissing /><Signals /></div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented label="Статус" value={status} onChange={(s) => { setParams(s ? { status: s } : {}, { replace: true }); setPage(0); }} options={[["", "Все"], ["pending", "Ждут"], ["confirmed", "Подтверждены"], ["held", "Алерт удержан"], ["rejected", "Отклонены"], ["reversed", "Отменены"], ["expired", "Истекли"]]} />
        <label className="relative min-w-[220px] flex-1 sm:max-w-[320px]"><span className="sr-only">Поиск</span><Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" /><input className="field pl-10" type="search" placeholder="Имя, код или квитанция" value={typed} maxLength={60} onChange={(e) => setTyped(e.target.value)} /></label>
      </div>
      <Panel pad={false} className="overflow-hidden">
        <Load q={list} skeleton={<Skeleton className="m-5 h-72" />}>{({ items, total }) => !items.length
          ? <Empty icon={<HandCoins size={22} />} title={q || status ? "Ничего не найдено" : "Донатов пока нет"}>{q || status ? "Измените фильтр или поиск." : "Заявки зрителей появятся здесь сами. Донат можно добавить и вручную."}</Empty>
          : <>
            <ul className="divide-y divide-white/[.06]"><AnimatePresence initial={false}>{items.map((d) => {
              const [tone, label] = STATUS[d.status];
              return (
                <motion.li key={d.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 hover:bg-white/[.02]">
                  <div className="min-w-[200px] flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-medium [overflow-wrap:anywhere]">{d.donor_name}</span><Badge tone={tone}>{label}</Badge>{d.alert_paused && <Badge tone="info">Алерт ждёт конца паузы</Badge>}{d.alert_held && <Badge tone="info">Алерт удержан</Badge>}</div>
                    {d.message && <p className="mt-1 text-[14.5px] text-muted [overflow-wrap:anywhere]">{d.message}</p>}
                    {d.music_url && <SongLink url={d.music_url} />}
                    <p className="num mt-1 text-[13.5px] text-faint">Код {d.code}, {dateTime(d.confirmed_at ?? d.created_at)}{d.provider && `, ${PROVIDER[d.provider] ?? d.provider}`}{d.external_id && `, № ${d.external_id}`}</p>
                  </div>
                  <div className="num text-lg font-semibold">{money(d.amount_minor)}</div>
                  <div className="flex gap-1.5">
                    {(d.status === "pending" || d.status === "expired") && <><Button size="sm" variant="primary" icon={<Check size={16} />} onClick={() => setDialog({ kind: "confirm", d })}>Подтвердить</Button><Button size="sm" aria-label="Отклонить" title="Отклонить" icon={<X size={16} />} onClick={() => setDialog({ kind: "reject", d })} /></>}
                    {d.status === "confirmed" && <Button size="sm" busy={alert.isPending && alert.variables?.id === d.id} disabled={d.alert_paused} variant={d.alert_held ? "primary" : "default"} icon={<Sparkles size={15} />} onClick={() => alert.mutate(d)}>{d.alert_held ? "Показать" : "Повторить алерт"}</Button>}
                    {d.status === "confirmed" && <Button size="sm" variant="ghost" aria-label="Отменить донат" title="Отменить донат" icon={<RotateCcw size={16} />} onClick={() => setDialog({ kind: "reverse", d })} />}
                    <Button size="sm" variant="ghost" aria-label="Изменить имя и сообщение" title="Изменить" icon={<Pencil size={15} />} onClick={() => setDialog({ kind: "edit", d })} />
                    <Button size="sm" variant="ghost" aria-label="История операций" title="История" icon={<History size={16} />} onClick={() => setDialog({ kind: "history", d })} />
                  </div>
                </motion.li>);
            })}</AnimatePresence></ul>
            {total > SIZE && <div className="flex items-center justify-between gap-3 border-t border-white/[.06] px-5 py-3 text-[14.5px] text-muted"><span className="num">{page * SIZE + 1}–{Math.min(total, (page + 1) * SIZE)} из {total}</span><div className="flex gap-2"><Button size="sm" disabled={!page} onClick={() => setPage(page - 1)}>Назад</Button><Button size="sm" disabled={(page + 1) * SIZE >= total} onClick={() => setPage(page + 1)}>Дальше</Button></div></div>}
          </>}</Load>
      </Panel>
      <Modal open={dialog?.kind === "add"} onClose={close} title="Добавить донат"><Add close={close} /></Modal>
      <Modal open={dialog?.kind === "confirm"} onClose={close} title="Подтвердить поступление">{dialog?.kind === "confirm" && <Confirm d={dialog.d} close={close} />}</Modal>
      <Modal open={dialog?.kind === "reject"} onClose={close} title="Отклонить заявку">{dialog?.kind === "reject" && <WithReason d={dialog.d} close={close} path="reject" text="Заявка не попадёт в рейтинг, зритель увидит статус «Отклонён»." action="Отклонить" done="Заявка отклонена" />}</Modal>
      <Modal open={dialog?.kind === "reverse"} onClose={close} title="Отменить донат">{dialog?.kind === "reverse" && <WithReason d={dialog.d} close={close} path="reverse" text="Сумма уйдёт из рейтинга, целей и статистики. Деньги в Kaspi это не возвращает: возврат сделайте в приложении сами." action="Отменить донат" done="Донат отменён" />}</Modal>
      <Modal open={dialog?.kind === "edit"} onClose={close} title="Имя и сообщение">{dialog?.kind === "edit" && <Edit d={dialog.d} close={close} />}</Modal>
      <Modal open={dialog?.kind === "history"} onClose={close} title="История операций">{dialog?.kind === "history" && <Log d={dialog.d} />}</Modal>
    </>
  );
}

const receiptHint = "Номер из чека Kaspi. Одну квитанцию нельзя зачислить дважды.";
const receiptOk = (r: string) => !r || /^[0-9A-Za-z-]{3,40}$/.test(r);

function Confirm({ d, close }: { d: Donation; close: () => void }) {
  const [sum, setSum] = useState(String(d.amount_minor / 100).replace(".", ",")), [receipt, setReceipt] = useState("");
  const amount = parseTenge(sum);
  const go = useAction(() => api.post(`/donations/${d.id}/confirm`, { amount_minor: amount, receipt: receipt || null }), { refresh: REFRESH, onDone: close });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
      <Note tone="warn">Найдите в Kaspi перевод с кодом <b className="num">{d.code}</b> от <b>{d.donor_name}</b>. Если денег ещё нет, не подтверждайте.</Note>
      <Text label="Сколько пришло, ₸" inputMode="decimal" value={sum} onChange={(e) => setSum(e.target.value)} error={amount ? undefined : "Введите сумму больше нуля"} />
      <Text label="Номер квитанции (желательно)" value={receipt} onChange={(e) => setReceipt(e.target.value.trim())} hint={receiptHint} error={receiptOk(receipt) ? undefined : "От 3 цифр или латинских букв"} />
      <div className="flex justify-end gap-2 pt-2"><Button onClick={close}>Отмена</Button><Button type="submit" variant="primary" busy={go.isPending} disabled={!amount || !receiptOk(receipt)}>Деньги пришли</Button></div>
    </form>
  );
}

function Add({ close }: { close: () => void }) {
  const [f, setF] = useState({ name: "", message: "", sum: "", receipt: "", anonymous: false }), confirm = useConfirm();
  const amount = parseTenge(f.sum);
  const send = (allow_duplicate: boolean) => api.post("/donations", { donor_name: f.anonymous ? "" : f.name, anonymous: f.anonymous, message: f.message, amount_minor: amount, receipt: f.receipt || null, allow_duplicate });
  const go = useAction((dup: boolean) => send(dup), { refresh: REFRESH, onDone: () => { setF({ name: "", message: "", sum: "", receipt: "", anonymous: false }); close(); }, onError: (e) => {
    if (e.code !== "possible_duplicate") return false;
    void confirm({ title: "Похоже на повтор", text: `${e.message}. Зачислить ещё раз, если это отдельный перевод?`, action: "Это новый перевод" }).then((y) => { if (y) go.mutate(true); });
    return true;
  } });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.mutate(false); }}>
      <Note>Для переводов без заявки. Донат сразу попадёт в рейтинг и покажет алерт.</Note>
      <Toggle label="Анонимно" checked={f.anonymous} onChange={(anonymous) => setF({ ...f, anonymous })} />
      {!f.anonymous && <Text label="Имя отправителя" value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} />}
      <Text label="Сумма, ₸" inputMode="decimal" value={f.sum} onChange={(e) => setF({ ...f, sum: e.target.value })} error={f.sum && !amount ? "Введите сумму больше нуля" : undefined} />
      <Text label="Сообщение" hint="Ссылка на YouTube или SoundCloud поставит песню в очередь" value={f.message} maxLength={300} onChange={(e) => setF({ ...f, message: e.target.value })} />
      <Text label="Номер квитанции (желательно)" value={f.receipt} hint={receiptHint} onChange={(e) => setF({ ...f, receipt: e.target.value.trim() })} error={receiptOk(f.receipt) ? undefined : "От 3 цифр или латинских букв"} />
      <div className="flex justify-end gap-2 pt-2"><Button onClick={close}>Отмена</Button><Button type="submit" variant="primary" busy={go.isPending} disabled={!amount || (!f.anonymous && !f.name.trim()) || !receiptOk(f.receipt)}>Зачислить</Button></div>
    </form>
  );
}

function WithReason({ d, close, path, text, action, done }: { d: Donation; close: () => void; path: string; text: string; action: string; done: string }) {
  const [reason, setReason] = useState("");
  const go = useAction(() => api.post(`/donations/${d.id}/${path}`, { reason }), { done, refresh: REFRESH, onDone: close });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
      <p className="text-muted"><b className="font-medium text-ink">{d.donor_name}, {money(d.amount_minor)}.</b> {text}</p>
      <Text label="Причина (видите только вы)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      <div className="flex justify-end gap-2 pt-2"><Button onClick={close}>Не менять</Button><Button type="submit" variant="danger" busy={go.isPending}>{action}</Button></div>
    </form>
  );
}

function Edit({ d, close }: { d: Donation; close: () => void }) {
  const [name, setName] = useState(d.donor_name), [message, setMessage] = useState(d.message);
  const go = useAction(() => api.patch(`/donations/${d.id}`, { donor_name: name, message }), { done: "Сохранено", refresh: REFRESH, onDone: close });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
      <Text label="Имя в эфире" value={name} maxLength={40} disabled={d.anonymous} hint={d.anonymous ? "Анонимный донат" : "Донаты с одинаковым именем складываются в рейтинге"} onChange={(e) => setName(e.target.value)} />
      <Text label="Сообщение" value={message} maxLength={300} onChange={(e) => setMessage(e.target.value)} />
      <div className="flex justify-end gap-2 pt-2"><Button onClick={close}>Отмена</Button><Button type="submit" variant="primary" busy={go.isPending} disabled={!name.trim()}>Сохранить</Button></div>
    </form>
  );
}

const ACTION: Record<string, string> = { created: "Заявка создана", confirmed: "Подтверждён", rejected: "Отклонён", reversed: "Отменён", expired: "Срок истёк", edited: "Изменён", alert_replayed: "Алерт повторён", alert_released: "Алерт показан", song_added: "Песня добавлена", song_refused: "Песня не добавлена" };
const ACTOR: Record<string, string> = { viewer: "зритель", streamer: "стример", kaspi_pay: "Kaspi Pay", system: "система" };
function Log({ d }: { d: Donation }) {
  const q = useQuery({ queryKey: ["donations", "history", d.id], queryFn: () => api.get<{ action: string; actor: string; detail: string; at: string }[]>(`/donations/${d.id}/history`) });
  return <Load q={q}>{(rows) => <ol className="space-y-4 border-l border-white/12 pl-5">{rows.map((r, i) => <li key={i} className="relative"><span className="absolute -left-[25px] top-2 h-2.5 w-2.5 rounded-full bg-lime" /><div className="font-medium">{ACTION[r.action] ?? r.action}</div><div className="text-[14px] text-muted">{ACTOR[r.actor] ?? r.actor}, {dateTime(r.at)}{r.detail && `. ${r.detail}`}</div></li>)}</ol>}</Load>;
}

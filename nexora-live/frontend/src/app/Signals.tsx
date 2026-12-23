import { AnimatePresence, motion } from "framer-motion";
import { Music2 } from "lucide-react";
import { useState } from "react";
import { dateTime, money } from "../lib/format";
import type { Signal } from "../lib/types";
import { Badge, Button, Modal, Note, Panel, Select, Text, Toggle } from "../ui";
import { sendCommand, useAction, useControl } from "./live";

const REFRESH = ["control", "signals", "donations", "overview", "leaderboard", "goals"];

export const SongLink = ({ url }: { url: string }) => <a href={url} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1.5 text-[14px] text-lime"><Music2 size={14} className="shrink-0" /><span className="truncate">{url.replace("https://www.", "").replace("https://", "")}</span></a>;

/** Kaspi notifications waiting for a human. They count for nothing until confirmed. */
export function Signals() {
  const s = useControl().data?.signals, [open, setOpen] = useState<Signal | null>(null);
  const hide = useAction((id: string) => sendCommand("signal_dismiss", { id }), { done: "Уведомление скрыто", refresh: REFRESH });
  if (!s?.total) return null;
  return (
    <Panel title={<span className="flex items-center gap-3">Уведомления Kaspi <Badge tone="warn">UNVERIFIED: {s.total}</Badge></span>}>
      <p className="mb-2 text-[14.5px] text-muted">Телефон увидел уведомления. Это не доказательство оплаты: найдите перевод в Kaspi и только потом подтверждайте.</p>
      <ul className="divide-y divide-white/[.06]"><AnimatePresence initial={false}>{s.items.map((i) => (
        <motion.li key={i.id} layout="position" exit={{ opacity: 0 }} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-3.5">
          <div className="min-w-[180px] flex-1"><div className="font-medium">{i.sender_name ?? "Отправитель не указан"}</div><div className="num text-[13.5px] text-faint">{dateTime(i.posted_at)}, {i.device_name}{i.matches[0] && `. Похоже на заявку ${i.matches[0].code}`}</div>{i.music_url && <SongLink url={i.music_url} />}</div>
          <span className="num text-lg font-semibold">{money(i.amount_minor)}</span>
          <div className="flex gap-1.5"><Button size="sm" variant="primary" onClick={() => setOpen(i)}>Проверить</Button><Button size="sm" variant="ghost" onClick={() => hide.mutate(i.id)}>Скрыть</Button></div>
        </motion.li>))}</AnimatePresence></ul>
      <Modal open={!!open} onClose={() => setOpen(null)} title="Проверка поступления">{open && <Check s={open} close={() => setOpen(null)} />}</Modal>
    </Panel>
  );
}

function Check({ s, close }: { s: Signal; close: () => void }) {
  const [to, setTo] = useState(s.matches[0]?.id ?? ""), [name, setName] = useState(s.sender_name ?? ""), [anonymous, setAnonymous] = useState(false), [receipt, setReceipt] = useState(""), [seen, setSeen] = useState(false);
  const badReceipt = !!receipt && !/^[0-9A-Za-z-]{3,40}$/.test(receipt);
  const go = useAction(() => sendCommand("signal_confirm", { id: s.id, checked_in_kaspi: true, receipt: receipt || null, play_music: song, ...(to ? { donation_id: to } : { donor_name: anonymous ? "" : name, anonymous }) }), { refresh: REFRESH, onDone: close });
  const [song, setSong] = useState(true);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
      <Note tone="warn">Откройте Kaspi и найдите поступление <b className="num">{money(s.amount_minor)}</b>, {dateTime(s.posted_at)}.</Note>
      {!!s.matches.length && <Select label="Кому зачислить" value={to} onChange={setTo} options={[...s.matches.map((m) => [m.id, `Заявка ${m.code}, ${m.donor_name}`] as [string, string]), ["", "Новый донат"]]} />}
      {!to && <><Toggle label="Анонимно" checked={anonymous} onChange={setAnonymous} />{!anonymous && <Text label="Имя в эфире" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}</>}
      <Text label="Номер квитанции (желательно)" value={receipt} onChange={(e) => setReceipt(e.target.value.trim())} error={badReceipt ? "От 3 цифр или латинских букв" : undefined} />
      {s.music_url && <div><Toggle label="Поставить песню в очередь" checked={song} onChange={setSong} /><SongLink url={s.music_url} /></div>}
      <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" checked={seen} onChange={(e) => setSeen(e.target.checked)} className="mt-1 h-[18px] w-[18px] accent-[#c8ff4d]" />Я вижу эти деньги в своём Kaspi</label>
      <div className="flex justify-end gap-2 pt-1"><Button onClick={close}>Отмена</Button><Button type="submit" variant="primary" busy={go.isPending} disabled={!seen || badReceipt || (!to && !anonymous && !name.trim())}>Подтвердить донат</Button></div>
    </form>
  );
}

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Check, CheckCheck, Laptop, Monitor, QrCode, Smartphone, Unplug, X } from "lucide-react";
import { create } from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { commandLabel } from "../app/commands";
import { useAction, useMe } from "../app/live";
import { api } from "../lib/api";
import { notifyOn, setNotify } from "../lib/device";
import { ago, time } from "../lib/format";
import type { Command, Device, Paged } from "../lib/types";
import { Badge, Button, cx, Empty, Load, Note, PageHead, Panel, Toggle, useConfirm, useToast } from "../ui";

const ICON = { mobile: Smartphone, desktop: Monitor, browser: Laptop };

export default function Devices() {
  const q = useQuery({ queryKey: ["devices"], queryFn: () => api.get<Device[]>("/devices"), refetchInterval: 40_000 });
  const phones = q.data?.filter((d) => d.kind === "mobile") ?? [], online = phones.filter((d) => d.online);
  return (
    <>
      <PageHead title="Устройства" note="Телефон работает как пульт: показывает эфир и отправляет команды этому компьютеру.">
        {q.data && (online.length ? <Badge tone="ok"><span className="h-2 w-2 rounded-full bg-ok" />Connected: {online.map((d) => d.name).join(", ")}</Badge> : <Badge>{phones.length ? "Телефон не в сети" : "Телефон не подключён"}</Badge>)}
      </PageHead>
      <div className="grid items-start gap-5 xl:grid-cols-[380px_1fr]">
        <div className="space-y-5"><Pairing phones={phones} /><MonitorPanel phones={phones} /><IphonePanel /><PhoneLink /><Notifications /></div>
        <div className="space-y-5"><Panel title="Подключённые устройства"><Load q={q}>{(d) => <List items={d} />}</Load></Panel><Journal /></div>
      </div>
    </>
  );
}

function Qr({ text }: { text: string }) {
  const { path, n } = useMemo(() => {
    const m = create(text, { errorCorrectionLevel: "M" }).modules;
    let path = "";
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(y, x)) path += `M${x} ${y}h1v1h-1z`;
    return { path, n: m.size };
  }, [text]);
  return <svg role="img" aria-label="QR-код для подключения телефона" viewBox={`-3 -3 ${n + 6} ${n + 6}`} shapeRendering="crispEdges" className="w-full rounded-2xl bg-white"><path d={path} fill="#0b0d10" /></svg>;
}

interface Pair { id: string; url: string; local: boolean; expires_at: string }
function Pairing({ phones }: { phones: Device[] }) {
  const [p, setP] = useState<Pair | null>(null), [left, setLeft] = useState(0), [before, setBefore] = useState<string[]>([]), toast = useToast();
  const start = useAction(() => api.post<Pair>("/pair"), { onDone: (r) => { setBefore(phones.map((d) => d.id)); setLeft(180); setP(r); } });
  const st = useQuery({ queryKey: ["pairing", p?.id], enabled: !!p, retry: false, refetchInterval: 4000, queryFn: () => api.get<{ status: string; name: string; match_code: string | null }>(`/pair/${p!.id}`) });
  const decide = useAction((ok: boolean) => api.post(`/pair/${p!.id}/${ok ? "approve" : "deny"}`), { refresh: ["pairing"], onDone: (_, ok) => { if (!ok) { setP(null); toast("Подключение отклонено"); } } });
  // Covers both ways in: approval here and signing in on the phone with the password.
  const fresh = phones.find((d) => !before.includes(d.id));
  useEffect(() => { if (p && fresh) { setP(null); toast(<><b>{fresh.name}</b> подключён</>); } }, [fresh?.id, p]);
  useEffect(() => {
    if (!p) return;
    const t = setInterval(() => { const s = Math.round((Date.parse(p.expires_at) - Date.now()) / 1000); setLeft(s); if (s <= 0) setP(null); }, 500);
    return () => clearInterval(t);
  }, [p]);
  const s = st.data;
  return (
    <Panel title="Подключить телефон">
      {!p ? <>
        <p className="mb-4 text-[15px] text-muted">Откройте NEXORA LIVE на телефоне и отсканируйте код. Он действует 3 минуты и подключает один телефон.</p>
        <Button variant="primary" icon={<QrCode size={17} />} busy={start.isPending} onClick={() => start.mutate()}>Показать QR-код</Button>
      </> : s && s.status !== "open" ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <p className="text-[15px]"><b className="font-semibold">{s.name}</b> хочет подключиться. На телефоне должен быть тот же код:</p>
          <div className="num rounded-2xl bg-bg py-5 text-center font-mono text-[44px] font-semibold tracking-[.18em] text-lime">{s.match_code}</div>
          {s.status === "claimed" ? <div className="flex gap-2"><Button variant="primary" className="flex-1" icon={<Check size={17} />} busy={decide.isPending} onClick={() => decide.mutate(true)}>Код совпадает</Button><Button icon={<X size={17} />} onClick={() => decide.mutate(false)}>Отклонить</Button></div> : <p role="status" className="text-center text-muted">Завершаем подключение…</p>}
        </motion.div>
      ) : <div className="space-y-4">
        <Qr text={p.url} />
        <div className="flex items-center justify-between text-[14.5px] text-muted"><span className="num">Действует ещё {Math.max(0, left)} с</span><Button size="sm" variant="ghost" onClick={() => setP(null)}>Скрыть</Button></div>
        {p.local && <Note tone="warn">Сервер работает на этом компьютере. Телефон подключится только в той же сети Wi-Fi, а сервер должен быть запущен с <b>--host 0.0.0.0</b>.</Note>}
        <p className="text-[13.5px] text-muted">Не показывайте код в эфире. Без вашего подтверждения здесь по нему никто не войдёт.</p>
      </div>}
    </Panel>
  );
}

function List({ items }: { items: Device[] }) {
  const confirm = useConfirm();
  const drop = useAction((id: string) => api.del(`/devices/${id}`), { done: "Устройство отключено", refresh: ["devices", "control"] });
  return (
    <ul className="divide-y divide-white/[.06]"><AnimatePresence initial={false}>{items.map((d) => {
      const Icon = ICON[d.kind];
      return (
        <motion.li key={d.id} layout="position" exit={{ opacity: 0 }} className="flex items-center gap-4 py-3.5">
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.06]"><Icon size={19} /><span className={cx("absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-panel", d.online ? "bg-ok" : "bg-faint")} /></span>
          <div className="min-w-0 flex-1"><div className="truncate font-medium">{d.name}</div><div className="text-[13.5px] text-muted">{d.current ? "Это устройство" : d.online ? "На связи" : d.seen_at ? `Был в сети ${ago(d.seen_at)}` : "Не в сети"}</div></div>
          {!d.current && <Button size="sm" variant="ghost" icon={<Unplug size={15} />} aria-label={`Отключить ${d.name}`} onClick={async () => { if (await confirm({ title: `Отключить «${d.name}»?`, text: "Устройство сразу потеряет доступ к каналу. Подключить его снова можно по новому QR-коду или паролю.", action: "Отключить", danger: true })) drop.mutate(d.id); }}><span className="hidden sm:inline">Отключить</span></Button>}
        </motion.li>);
    })}</AnimatePresence></ul>
  );
}

function MonitorPanel({ phones }: { phones: Device[] }) {
  const on = phones.filter((d) => d.monitor);
  return (
    <Panel title="Kaspi Monitor" action={on.some((d) => d.monitor!.listening) ? <Badge tone="ok">Слушает</Badge> : <Badge>Выключен</Badge>}>
      {on.map((d) => <p key={d.id} className="mb-3 text-[14.5px]"><b className="font-medium">{d.name}</b>: {d.monitor!.listening ? "доступ к уведомлениям есть" : "нет доступа к уведомлениям"}{d.monitor!.seen_at && <span className="text-muted">, связь {ago(d.monitor!.seen_at)}</span>}</p>)}
      <p className="text-[14.5px] text-muted">Android-телефон замечает уведомления Kaspi о поступлениях и присылает их сюда как UNVERIFIED. Донатом они становятся только после вашей проверки. Включается в приложении на Android. Для iPhone есть способы ниже.</p>
    </Panel>
  );
}

interface Shortcut { enabled: boolean; last_seen_at: string | null; got: number; found: number; missed: string[] }
/** iPhone → Apple Shortcuts → Wi-Fi → this server. */
function IphonePanel() {
  const q = useQuery({ queryKey: ["integrations"], queryFn: () => api.get<{ iphone: Shortcut }>("/integrations"), refetchInterval: 5_000 }), p = q.data?.iphone, [url, setUrl] = useState(""), confirm = useConfirm();
  const make = useAction(() => api.post<{ url: string }>("/integrations/iphone/key"), { refresh: ["integrations"], onDone: (r) => setUrl(r.url) });
  const stop = useAction(() => api.del("/integrations/iphone/key"), { refresh: ["integrations"], onDone: () => setUrl("") });
  if (!p) return null;
  return (
    <Panel title="Kaspi с iPhone, по Wi-Fi" action={!p.enabled ? <Badge>Выключен</Badge> : p.last_seen_at ? <Badge tone="ok">Связь {ago(p.last_seen_at)}</Badge> : <Badge tone="warn">Ждём iPhone</Badge>}>
      <p className="mb-4 text-[14.5px] text-muted">На iOS 27 приложение Apple «Быстрые команды» само пересылает сюда уведомления Kaspi. Они приходят как UNVERIFIED: вам остаётся проверить и подтвердить.</p>
      {url && <div className="mb-4 space-y-3"><Qr text={url} /><p className="text-[14.5px]">Наведите камеру iPhone и откройте ссылку: там адрес и все шаги. Этот код секретный.</p></div>}
      <div className="flex flex-wrap gap-2"><Button variant={p.enabled ? "default" : "primary"} icon={<QrCode size={17} />} busy={make.isPending} onClick={async () => { if (!p.enabled || await confirm({ title: "Создать новый код?", text: "Старый адрес перестанет работать, и его нужно будет заменить в «Быстрых командах».", action: "Создать новый" })) make.mutate(); }}>{p.enabled ? "Новый код" : "Подключить iPhone"}</Button>
        {p.enabled && <Button variant="ghost" busy={stop.isPending} onClick={() => stop.mutate()}>Выключить</Button>}</div>
      {p.enabled && <p className="num mt-4 text-[14.5px]">Получено: {p.got}. Поступлений: {p.found}.</p>}
      {!!p.missed.length && <details className="mt-2 text-[14.5px]"><summary className="cursor-pointer text-muted">Непонятные тексты ({p.missed.length}). Здесь может быть виден баланс</summary><ul className="mt-2 space-y-2">{p.missed.map((t, i) => <li key={i} className="whitespace-pre-wrap rounded-lg bg-white/[.05] p-3 [overflow-wrap:anywhere]">{t}</li>)}</ul></details>}
    </Panel>
  );
}

interface Link { available: boolean; enabled: boolean; access: "unknown" | "allowed" | "denied" | "missing"; phone: number; kaspi: number; found: number; missed: string[] }

/** iPhone → Bluetooth → Phone Link → Windows notifications → this server. */
function PhoneLink() {
  const q = useQuery({ queryKey: ["integrations"], queryFn: () => api.get<{ phone_link: Link }>("/integrations"), refetchInterval: 5_000 }), p = q.data?.phone_link;
  const go = useAction((enabled: boolean) => api.put<Link>("/integrations/phone-link", { enabled }), { refresh: ["integrations"] });
  if (!p) return null;
  const ok = p.enabled && p.access === "allowed";
  return (
    <Panel title="Kaspi с iPhone, через Bluetooth" action={ok ? <Badge tone="ok">Слушает</Badge> : <Badge tone={p.enabled ? "warn" : undefined}>{p.enabled ? "Нет доступа" : "Выключен"}</Badge>}>
      <p className="mb-4 text-[14.5px] text-muted">iPhone сам передаёт уведомления в программу Windows «Связь с телефоном», а мы читаем их здесь. Поступления приходят как UNVERIFIED: вам остаётся проверить и подтвердить.</p>
      {!p.available ? <Note>Доступно, когда NEXORA LIVE запущен на вашем компьютере с Windows.</Note> : <div className="space-y-4">
        <ol className="list-decimal space-y-1.5 pl-5 text-[14.5px]"><li>Откройте в Windows «Связь с телефоном», выберите iPhone и отсканируйте код.</li><li>На iPhone: Настройки → Bluetooth → значок «i» у компьютера → включите «Показывать уведомления».</li><li>Включите переключатель ниже.</li></ol>
        <Toggle label="Читать уведомления Kaspi" hint="Смотрим только уведомления из «Связи с телефоном»" checked={p.enabled} disabled={go.isPending} onChange={(v) => go.mutate(v)} />
        {p.enabled && !ok && <Note tone="warn">{p.access === "missing" ? "Не установлен компонент Windows. Закройте NEXORA LIVE и запустите его снова с интернетом." : "Разрешите доступ: Параметры Windows → Конфиденциальность и защита → Уведомления. Включите доступ к уведомлениям для приложений и классических приложений."}</Note>}
        {ok && <p className="num text-[14.5px]">С телефона: {p.phone}. Из них Kaspi: {p.kaspi}. Поступлений: {p.found}.</p>}
        {!!p.missed.length && <details className="text-[14.5px]"><summary className="cursor-pointer text-muted">Непонятные уведомления Kaspi ({p.missed.length}). Здесь может быть виден баланс</summary><ul className="mt-2 space-y-2">{p.missed.map((t, i) => <li key={i} className="whitespace-pre-wrap rounded-lg bg-white/[.05] p-3 [overflow-wrap:anywhere]">{t}</li>)}</ul></details>}
      </div>}
    </Panel>
  );
}

function Notifications() {
  const [on, setOn] = useState(notifyOn), toast = useToast();
  return <Panel><Toggle label="Уведомления на этом компьютере" hint="О донатах и событиях Kaspi, когда окно свёрнуто" checked={on} onChange={async (v) => { if (await setNotify(v)) setOn(v); else toast("Система не разрешила уведомления. Проверьте настройки браузера.", "error"); }} /></Panel>;
}

function Journal() {
  const [page, setPage] = useState(0), SIZE = 12, mine = useMe().data!.device.id;
  const q = useQuery({ queryKey: ["commands", page], queryFn: () => api.get<Paged<Command>>(`/control/commands?limit=${SIZE}&offset=${page * SIZE}`), placeholderData: (p) => p });
  return (
    <Panel title="История команд">
      <Load q={q}>{({ items, total }) => !items.length ? <Empty icon={<Smartphone size={22} />} title="Команд ещё не было">Здесь появится каждое действие с телефона.</Empty> : <>
        <ul className="divide-y divide-white/[.06]">{items.map((c) => (
          <li key={c.id} className="flex items-center gap-4 py-3">
            <span className="num w-12 shrink-0 text-[13.5px] text-faint">{time(c.created_at)}</span>
            <div className="min-w-0 flex-1"><div className="text-[15px]">{commandLabel(c)}</div><div className="text-[13.5px] text-muted">{c.device_id === mine ? "Это устройство" : c.device_name}{c.error && <span className="text-danger">. {c.error}</span>}</div></div>
            {c.acked_by && <span title={`Получено: ${c.acked_by}`} className="num flex items-center gap-1.5 text-[13.5px] text-ok"><CheckCheck size={16} />{c.ack_ms} мс</span>}
          </li>))}</ul>
        {total > SIZE && <div className="mt-3 flex justify-end gap-2"><Button size="sm" disabled={!page} onClick={() => setPage(page - 1)}>Новее</Button><Button size="sm" disabled={(page + 1) * SIZE >= total} onClick={() => setPage(page + 1)}>Раньше</Button></div>}
      </>}</Load>
    </Panel>
  );
}

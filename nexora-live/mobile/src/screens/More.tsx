import { useEffect, useState } from "react";
import { AppState, Platform, View } from "react-native";
import type { Command, Goal, Paged } from "../../../frontend/src/lib/types";
import { commandLabel } from "../commands";
import { clock, money, parseTenge, when } from "../format";
import { monitor, type MonitorState } from "../monitor";
import { useRemote, useSession } from "../session";
import { Bar, Btn, C, Card, Empty, Field, Icon, Row, s, Section, Sheet, Switch, T, Tag, useConfirm, Volume } from "../ui";

export function More() {
  const { run, busy, online, notify, setNotify, signOut, auth } = useSession(), r = useRemote(), confirm = useConfirm(), [goal, setGoal] = useState<Goal | "new" | null>(null);
  const goals = r.goals.filter((g) => !g.archived_at);
  return <>
    <T w="display" size={25} role="heading" style={{ marginTop: 10 }}>Управление</T>
    <Section title="Алерты"><Card>
      <Switch label="Показывать алерты" hint="Донаты учитываются и без алертов" value={r.alerts.enabled} disabled={!online || busy.has("alerts_enabled:")} onChange={(enabled) => void run("alerts_enabled", { enabled })} />
      <Volume label="Громкость алертов" value={r.alerts.volume} busy={busy.has("alerts_volume:")} onChange={(volume) => void run("alerts_volume", { volume })} />
      <Btn title="Убрать алерт с экрана" icon="x-circle" disabled={!online} busy={busy.has("alert_skip:")} onPress={() => void run("alert_skip")} style={{ marginBottom: 14 }} />
    </Card></Section>
    <Section title="Оверлеи"><Card>{!r.overlays.length ? <Empty icon="layers" title="Оверлеев нет" text="Их создают на компьютере в Overlay Studio." /> : r.overlays.map((o, i) => <Switch key={o.id} label={o.name} value={o.enabled} disabled={!online || busy.has(`overlay_enabled:${o.id}`)} onChange={(enabled) => void run("overlay_enabled", { id: o.id, enabled })} last={i === r.overlays.length - 1} />)}</Card></Section>
    <Section title="Цели эфира" right={<Btn title="Новая" icon="plus" tone="ghost" disabled={!online} onPress={() => setGoal("new")} />}><Card>{!goals.length ? <Empty icon="target" title="Целей нет" /> : goals.map((g, i) => (
      <View key={g.id} style={{ paddingVertical: 14, gap: 9, borderBottomWidth: i < goals.length - 1 ? 1 : 0, borderBottomColor: C.line }}>
        <View style={[s.row, { gap: 8 }]}><T w={500} lines={1} style={{ flex: 1 }}>{g.title}</T>{g.featured && <Tag color={C.lime}>Главная</Tag>}<T w={600}>{Math.floor(g.percent)}%</T></View><Bar percent={g.percent} />
        <View style={[s.row, { flexWrap: "wrap", gap: 6 }]}><T size={13.5} color={C.muted} style={{ flex: 1 }}>{money(g.current_minor)} из {money(g.target_minor)}</T>
          {!g.featured && <Btn title="Сделать главной" tone="ghost" disabled={!online} busy={busy.has(`goal_feature:${g.id}`)} onPress={() => void run("goal_feature", { id: g.id })} />}<Btn icon="edit-2" tone="ghost" label={`Изменить цель ${g.title}`} disabled={!online} onPress={() => setGoal(g)} /></View>
      </View>))}</Card></Section>
    <Monitor />
    <Section title="Этот телефон"><Card>
      <Switch label="Сообщать о донатах" hint="Баннер и вибрация, пока приложение открыто" value={notify} onChange={setNotify} />
      <Row last><View style={{ flex: 1 }}><T w={500}>{r.device.name}</T><T size={13.5} color={C.muted} lines={1}>{auth?.server ?? ""}</T></View><Btn title="Отключить" tone="danger" onPress={async () => { if (await confirm({ title: "Отключить телефон?", text: "Для нового подключения понадобится QR-код с компьютера.", action: "Отключить", danger: true })) void signOut(); }} /></Row>
    </Card></Section>
    <Journal />
    <Sheet open={!!goal} onClose={() => setGoal(null)} title={goal === "new" ? "Новая цель" : "Цель эфира"}>{goal && <GoalForm key={goal === "new" ? "new" : goal.id} g={goal === "new" ? null : goal} close={() => setGoal(null)} />}</Sheet>
  </>;
}

function GoalForm({ g, close }: { g: Goal | null; close: () => void }) {
  const { run, busy } = useSession(), [title, setTitle] = useState(g?.title ?? ""), [sum, setSum] = useState(g ? String(g.target_minor / 100) : ""), target = parseTenge(sum);
  return <>
    <Field label="На что собираем" value={title} onChangeText={setTitle} maxLength={60} />
    <Field label="Сумма, ₸" value={sum} onChangeText={setSum} keyboardType="decimal-pad" error={sum && !target ? "Неверная сумма" : undefined} />
    <Btn title="Сохранить" tone="primary" busy={busy.has(`goal_save:${g?.id ?? ""}`)} disabled={!title.trim() || !target} onPress={async () => { if (await run("goal_save", { ...(g ? { id: g.id, offset_minor: g.offset_minor } : {}), title: title.trim(), target_minor: target })) close(); }} />
  </>;
}

function Monitor() {
  const { call, tell, auth } = useSession(), r = useRemote(), confirm = useConfirm(), [st, setSt] = useState<MonitorState | null>(() => monitor?.status() ?? null), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!monitor) return;
    const read = () => setSt(monitor!.status()), t = setInterval(read, 3000), a = AppState.addEventListener("change", (v) => { if (v === "active") read(); });
    return () => { clearInterval(t); a.remove(); };
  }, []);
  if (!monitor || !st) return <Section title="Kaspi Monitor"><Card><Row last><Icon name="bell-off" color={C.faint} /><T size={14.5} color={C.muted} style={{ flex: 1 }}>{Platform.OS === "ios" ? "iPhone не даёт приложениям читать чужие уведомления. Нужен телефон с Android, а здесь можно проверять присланные им поступления." : "Работает только в приложении для Android."}</T></Row></Card></Section>;
  const turn = async (on: boolean) => {
    if (on && !(await confirm({ title: "Включить Kaspi Monitor?", text: "Android попросит доступ к уведомлениям. Приложение смотрит только на уведомления Kaspi и отправляет на ваш сервер сумму, имя и время. Текст остаётся на телефоне. Каждое поступление вы проверяете сами.", action: "Включить" }))) return;
    setBusy(true);
    try {
      if (on) { const { key } = await call<{ key: string }>("/monitor/key", {}); monitor!.configure(auth!.server, key); if (!monitor!.status().access) monitor!.openSettings(); }
      else { monitor!.disable(); await call("/monitor/key", undefined, "DELETE"); }
    } catch (e) { tell({ tone: "error", title: (e as Error).message }); }
    setSt(monitor!.status()); setBusy(false);
  };
  return <Section title="Kaspi Monitor" right={st.configured ? <Tag color={st.listening ? C.ok : C.pause}>{st.listening ? "Слушает" : "Не слушает"}</Tag> : undefined}><Card>
    <Switch label="Замечать поступления Kaspi" hint="Приходят как UNVERIFIED и ждут вашей проверки" value={st.configured} disabled={busy || (!st.configured && !r.channel.operator)} onChange={(v) => void turn(v)} last={!st.configured} />
    {st.configured && !st.access && <Row><T size={14.5} color={C.pause} style={{ flex: 1 }}>Нет доступа к уведомлениям</T><Btn title="Открыть настройки" onPress={() => monitor!.openSettings()} /></Row>}
    {st.configured && <>
      <Row><View style={{ flex: 1 }}><T size={14.5} color={C.muted}>{st.lastSentAt ? `Связь: ${when(new Date(st.lastSentAt).toISOString())}` : "Ещё не выходил на связь"}{st.queued ? `, ждут отправки: ${st.queued}` : ""}</T>{st.lastError && <T size={14} color={C.danger}>{st.lastError}</T>}<T size={14} color={C.faint}>Пропущено других уведомлений Kaspi: {st.ignored}</T></View></Row>
      <Switch label="Показывать пропущенные" hint="Тексты хранятся только на этом телефоне. Помогает понять, почему перевод не замечен." value={st.diagnostics} onChange={(v) => { monitor!.setDiagnostics(v); setSt(monitor!.status()); }} last={!st.samples.length} />
      {[...st.samples].reverse().map((x, i, a) => <Row key={i} last={i === a.length - 1}><T size={13.5} color={C.muted} style={{ flex: 1 }}>{x}</T></Row>)}
    </>}
  </Card></Section>;
}

function Journal() {
  const { call } = useSession(), { control } = useRemote(), [d, setD] = useState<Paged<Command> | null>(null), [n, setN] = useState(10), [open, setOpen] = useState(false);
  useEffect(() => { if (open) void call<Paged<Command>>(`/control/commands?limit=${n}`).then(setD).catch(() => undefined); }, [open, n, control.revision, call]);
  if (!open) return <Section><Btn title="История команд" icon="clock" onPress={() => setOpen(true)} /></Section>;
  return <Section title="История команд"><Card>{!d ? <T color={C.muted} style={{ paddingVertical: 16 }}>Загружаем…</T> : !d.items.length ? <Empty icon="clock" title="Команд ещё не было" /> : d.items.map((c, i) => <Row key={c.id} last={i === d.items.length - 1}><T size={13.5} color={C.faint} style={{ width: 42 }}>{clock(c.created_at)}</T><View style={{ flex: 1 }}><T size={14.5}>{commandLabel(c)}</T><T size={13} color={c.error ? C.danger : C.muted}>{c.error ?? c.device_name}</T></View>{c.ack_ms != null && <T size={13} color={C.ok}>{c.ack_ms} мс</T>}</Row>)}</Card>
    {d && d.total > n && n < 100 && <Btn title="Показать ещё" tone="ghost" onPress={() => setN(n + 20)} />}</Section>;
}

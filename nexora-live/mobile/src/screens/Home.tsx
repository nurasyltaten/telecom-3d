import { useEffect, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { clock, lasts, money, plural } from "../format";
import { useRemote, useSession } from "../session";
import { Bar, Btn, C, Card, Empty, Field, Icon, PowerButton, Row, s, Section, Sheet, T, Tag, useConfirm } from "../ui";
import type { Tab } from "../tabs";

export function Home({ go }: { go: (t: Tab) => void }) {
  const { online, run, busy, receipt } = useSession(), r = useRemote(), { width, height } = useWindowDimensions(), confirm = useConfirm();
  const [start, setStart] = useState(false), [title, setTitle] = useState(""), [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const c = r.control, pc = r.computers[0], sending = busy.has("pause:") || busy.has("resume:"), goal = r.goals.find((g) => g.featured && !g.archived_at);
  const waiting = r.signals.total + r.pending_donations.length;
  const note = !online ? "Нет связи. Переподключаемся…" : sending ? "Отправляем команду…"
    : receipt && (receipt.kind === "pause" || receipt.kind === "resume") ? `Компьютер ответил за ${receipt.ms} мс`
    : c.paused ? (c.waiting_alerts ? `${plural(c.waiting_alerts, "алерт ждёт", "алерта ждут", "алертов ждут")} продолжения` : "Донаты принимаются, но в эфир не выходят") : "Алерты, рейтинг и музыка в эфире";
  return <>
    <View style={[s.row, { gap: 10, marginTop: 6 }]}>
      <View style={{ flex: 1 }}>
        <T w={600} size={19} lines={1} role="heading">{r.channel.name}</T>
        <View style={[s.row, { gap: 7 }]}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: !online ? C.danger : pc ? C.ok : C.gold }} /><T size={13.5} color={C.muted} lines={1} style={{ flex: 1 }}>{!online ? "Нет связи с сервером" : pc ? `ПК на связи: ${pc.name}` : "Компьютер не в сети"}</T></View>
      </View>
      {r.live ? <Btn title={`В эфире ${lasts(r.live.started_at)}`} icon="square" label="Завершить эфир" busy={busy.has("stream_stop:")} disabled={!online} onPress={async () => { if (await confirm({ title: "Завершить эфир?", text: "Итоги сохранятся. Донаты и музыка продолжат работать.", action: "Завершить", danger: true })) void run("stream_stop"); }} />
        : <Btn title="Начать эфир" icon="radio" disabled={!online} onPress={() => setStart(true)} />}
    </View>

    <View style={{ alignItems: "center", marginTop: height < 720 ? 4 : 18 }}>
      <PowerButton paused={c.paused} busy={sending} disabled={!online} size={Math.min(width * 0.54, 230, height * 0.29)} onPress={() => void run(c.paused ? "resume" : "pause")} />
      <T w={600} size={14} color={c.paused ? C.pause : C.ok} style={{ letterSpacing: 3 }}>{c.paused ? "PAUSED" : "ACTIVE"}</T>
      <T size={14.5} color={online ? C.muted : C.danger} style={{ textAlign: "center", marginTop: 4, minHeight: 21 }}>{note}</T>
      {c.paused && <T size={13} color={C.faint}>{`${c.changed_by}, ${clock(c.changed_at)}`}</T>}
    </View>

    {!!waiting && <Pressable role="button" onPress={() => go("donations")} style={[s.row, { marginTop: 20, gap: 12, padding: 16, borderRadius: 18, backgroundColor: `${C.gold}1c` }]}>
      <Icon name="inbox" color={C.gold} /><T w={600} style={{ flex: 1 }}>{`${plural(waiting, "поступление ждёт", "поступления ждут", "поступлений ждут")} проверки`}</T><Icon name="chevron-right" color={C.muted} />
    </Pressable>}

    <View style={{ marginTop: 26 }}>
      <T size={14} color={C.muted}>{r.stream_totals ? "Собрано за эфир" : "Собрано сегодня"}</T>
      <T w="display" size={35} lines={1}>{money((r.stream_totals ?? r.today).total_minor)}</T>
      <View style={[s.row, { gap: 22, marginTop: 8, flexWrap: "wrap" }]}>
        <T size={14.5} color={C.muted}>{plural((r.stream_totals ?? r.today).donations, "донат", "доната", "донатов")}</T>
        {r.stream_totals && <T size={14.5} color={C.muted}>Сегодня {money(r.today.total_minor)}</T>}<T size={14.5} color={C.muted}>Всего {money(r.totals.total_minor)}</T>
      </View>
      {goal && <View style={{ marginTop: 20, gap: 8 }}><View style={s.row}><T w={500} lines={1} style={{ flex: 1 }}>{goal.title}</T><T w={600}>{Math.floor(goal.percent)}%</T></View><Bar percent={goal.percent} /></View>}
    </View>

    <Section title="Последние донаты" right={<Link onPress={() => go("donations")} />}>
      <Card>{!r.recent.length ? <Empty icon="heart" title="Донатов ещё не было" /> : r.recent.slice(0, 4).map((d, i, a) => <DonationRow key={d.id} d={d} last={i === a.length - 1} />)}</Card>
    </Section>
    <Section title="Лидеры" right={<Link onPress={() => go("top")} />}>
      <Card>{!r.top.items.length ? <Empty icon="award" title="Рейтинг пуст" /> : r.top.items.slice(0, 3).map((l, i, a) => <Row key={l.key ?? l.name} last={i === a.length - 1}><T w="display" size={16} color={l.rank === 1 ? C.gold : C.faint} style={{ width: 24 }}>{String(l.rank)}</T><T w={500} lines={1} style={{ flex: 1 }}>{l.name}</T><T w={600}>{money(l.total_minor)}</T></Row>)}</Card>
    </Section>
    <Section title="Музыка" right={<Link onPress={() => go("music")} />}>
      <Card><Row last><Icon name="music" color={C.cyan} /><View style={{ flex: 1 }}><T w={500} lines={1}>{r.music.playing?.title ?? "Сейчас тишина"}</T><T size={13.5} color={C.muted}>{r.music.queue.length ? `В очереди: ${r.music.queue.length}` : "Очередь пуста"}</T></View>{!!r.music.pending.length && <Tag color={C.gold}>{`Ждут: ${r.music.pending.length}`}</Tag>}</Row></Card>
    </Section>

    <Sheet open={start} onClose={() => setStart(false)} title="Новый эфир">
      <Field label="Название" value={title} onChangeText={setTitle} maxLength={60} autoFocus placeholder="Вечерний эфир" />
      <Btn title="Начать эфир" tone="primary" busy={busy.has("stream_start:")} disabled={!title.trim()} onPress={async () => { if (await run("stream_start", { title: title.trim() })) { setStart(false); setTitle(""); } }} />
    </Sheet>
  </>;
}

const Link = ({ onPress }: { onPress: () => void }) => <Pressable role="button" onPress={onPress} hitSlop={12}><T size={14.5} w={500} color={C.lime}>Все</T></Pressable>;
export const DonationRow = ({ d, last }: { d: { donor_name: string; message: string; amount_minor: number; confirmed_at: string | null }; last?: boolean }) => (
  <Row last={last}><View style={{ flex: 1 }}><T w={500} lines={1}>{d.donor_name}</T>{!!d.message && <T size={13.5} color={C.muted} lines={2}>{d.message}</T>}</View><View style={{ alignItems: "flex-end" }}><T w={600}>{money(d.amount_minor)}</T>{d.confirmed_at && <T size={12.5} color={C.faint}>{clock(d.confirmed_at)}</T>}</View></Row>
);

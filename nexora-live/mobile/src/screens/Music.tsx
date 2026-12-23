import { Image, View } from "react-native";
import type { Track } from "../../../frontend/src/lib/types";
import { plural } from "../format";
import { useRemote, useSession } from "../session";
import { Btn, C, Card, Empty, Icon, Row, s, Section, T, useConfirm, Volume } from "../ui";

const Cover = ({ t, size }: { t: Track; size: number }) => t.cover_url ? <Image source={{ uri: t.cover_url }} style={{ width: size, height: size, borderRadius: size * 0.22 }} /> : <View style={{ width: size, height: size, borderRadius: size * 0.22, backgroundColor: C.raised, alignItems: "center", justifyContent: "center" }}><Icon name="music" size={size * 0.4} color={C.muted} /></View>;
const Info = ({ t }: { t: Track }) => <View style={{ flex: 1 }}><T w={500} lines={1}>{t.title}</T><T size={13.5} color={C.muted} lines={1}>{t.requested_by ? `Заказ: ${t.requested_by}` : t.artist}</T></View>;

export function Music() {
  const { run, busy, online } = useSession(), r = useRemote(), m = r.music, p = m.playing, confirm = useConfirm();
  return <>
    <T w="display" size={25} role="heading" style={{ marginTop: 10 }}>Музыка</T>
    <Card style={{ marginTop: 18, paddingVertical: 18 }}>
      {p ? <View style={[s.row, { gap: 16 }]}><Cover t={p} size={84} /><View style={{ flex: 1 }}><T size={13.5} color={m.system_paused ? C.pause : C.muted}>{m.system_paused ? "Система на паузе" : m.paused ? "На паузе" : "Сейчас играет"}</T><T w={600} size={18} lines={2}>{p.title}</T><T size={14} color={C.muted} lines={1}>{p.artist}</T></View></View>
        : <Empty icon="music" title="Сейчас тишина" text={m.queue.length ? "Нажмите «Включить», чтобы запустить очередь." : "Треки заказывают зрители на странице канала."} />}
      <View style={[s.row, { gap: 10, marginTop: 16 }]}>
        {p && <Btn title={m.paused ? "Играть" : "Стоп"} icon={m.paused ? "play" : "pause"} busy={busy.has("music_pause:")} disabled={!online || m.system_paused} onPress={() => void run("music_pause", { paused: !m.paused })} style={{ flex: 1 }} />}
        {(p || !!m.queue.length) && <Btn title={p ? "Следующий" : "Включить"} icon={p ? "skip-forward" : "play"} tone={p ? "plain" : "primary"} busy={busy.has("music_next:")} disabled={!online} onPress={() => void run("music_next")} style={{ flex: 1 }} />}
      </View>
      <Volume label="Громкость музыки" value={Math.round(m.volume)} busy={busy.has("music_volume:")} onChange={(volume) => void run("music_volume", { volume })} />
    </Card>
    {!!m.pending.length && <Section title="Ждут решения"><Card>{m.pending.map((t, i) => <Row key={t.id} last={i === m.pending.length - 1}><Cover t={t} size={44} /><Info t={t} />
      <Btn icon="x" label={`Отклонить ${t.title}`} disabled={!online} busy={busy.has(`music_reject:${t.id}`)} onPress={() => void run("music_reject", { id: t.id })} /><Btn icon="check" tone="primary" label={`Одобрить ${t.title}`} disabled={!online} busy={busy.has(`music_approve:${t.id}`)} onPress={() => void run("music_approve", { id: t.id })} /></Row>)}</Card></Section>}
    <Section title="Очередь" right={<T size={14} color={C.muted}>{plural(m.queue.length, "трек", "трека", "треков")}</T>}><Card>{!m.queue.length ? <Empty icon="list" title="Очередь пуста" /> : m.queue.map((t, i) => <Row key={t.id} last={i === m.queue.length - 1}><T color={C.faint} style={{ width: 20 }}>{i + 1}</T><Cover t={t} size={44} /><Info t={t} />
      <Btn icon="trash-2" tone="ghost" label={`Убрать ${t.title}`} disabled={!online} busy={busy.has(`music_remove:${t.id}`)} onPress={async () => { if (await confirm({ title: "Убрать трек?", text: t.title, action: "Убрать", danger: true })) void run("music_remove", { id: t.id }); }} /></Row>)}</Card></Section>
  </>;
}

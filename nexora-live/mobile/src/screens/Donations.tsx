import { useState } from "react";
import { View } from "react-native";
import type { Donation, Signal } from "../../../frontend/src/lib/types";
import { money, parseTenge, when } from "../format";
import { useRemote, useSession } from "../session";
import { Btn, C, Card, Empty, Field, s, Section, Sheet, Switch, T, Tag, useConfirm } from "../ui";
import { DonationRow } from "./Home";

export function Donations() {
  const { run, busy, online } = useSession(), r = useRemote(), confirm = useConfirm(), [signal, setSignal] = useState<Signal | null>(null), [intent, setIntent] = useState<Donation | null>(null), [adding, setAdding] = useState(false);
  return <>
    <T w="display" size={25} role="heading" style={{ marginTop: 10 }}>Донаты</T>
    {!r.channel.operator && <Card style={{ marginTop: 18, paddingVertical: 14 }}><T w={600}>Приём денег не включён</T><T size={14.5} color={C.muted}>Владелец канала должен подтвердить возраст и право принимать платежи. Это делается на компьютере: Настройки, раздел «Донаты».</T></Card>}
    {r.channel.operator && <Btn title="Добавить донат" icon="plus" disabled={!online} onPress={() => setAdding(true)} style={{ marginTop: 16 }} />}
    {!!r.signals.total && <Section title="Уведомления Kaspi" right={<Tag color={C.pause}>UNVERIFIED</Tag>}>
      <T size={14} color={C.muted} style={{ marginBottom: 10 }}>Уведомление не доказывает оплату. Сначала найдите перевод в Kaspi.</T>
      <View style={{ gap: 10 }}>{r.signals.items.map((i) => <Card key={i.id} style={{ paddingVertical: 14, gap: 12 }}>
        <View style={s.row}><View style={{ flex: 1 }}><T w={600} lines={1}>{i.sender_name ?? "Отправитель не указан"}</T><T size={13.5} color={C.muted}>{when(i.posted_at)}{i.matches[0] ? `, похоже на ${i.matches[0].code}` : ""}</T>{!!i.music_url && <T size={13.5} color={C.lime} lines={1}>♪ {short(i.music_url)}</T>}</View><T w={600} size={18}>{money(i.amount_minor)}</T></View>
        <View style={[s.row, { gap: 10 }]}><Btn title="Проверить" tone="primary" disabled={!online} onPress={() => setSignal(i)} style={{ flex: 1 }} /><Btn title="Скрыть" busy={busy.has(`signal_dismiss:${i.id}`)} disabled={!online} onPress={() => void run("signal_dismiss", { id: i.id })} style={{ flex: 1 }} /></View>
      </Card>)}</View>
    </Section>}
    {!!r.pending_donations.length && <Section title="Заявки зрителей">
      <View style={{ gap: 10 }}>{r.pending_donations.map((d) => <Card key={d.id} style={{ paddingVertical: 14, gap: 12 }}>
        <View style={s.row}><View style={{ flex: 1 }}><T w={600} lines={1}>{d.donor_name}</T><T size={13.5} color={C.muted}>Код {d.code}, {when(d.created_at)}</T></View><T w={600} size={18}>{money(d.amount_minor)}</T></View>
        {!!d.message && <T size={14.5} color={C.muted}>{d.message}</T>}
        {!!d.music_url && <T size={13.5} color={C.lime} lines={1}>♪ {short(d.music_url)}</T>}
        <View style={[s.row, { gap: 10 }]}><Btn title="Проверить" tone="primary" disabled={!online} onPress={() => setIntent(d)} style={{ flex: 1 }} /><Btn title="Отклонить" disabled={!online} busy={busy.has(`donation_reject:${d.id}`)} style={{ flex: 1 }}
          onPress={async () => { if (await confirm({ title: "Отклонить заявку?", text: `${d.donor_name}, ${money(d.amount_minor)}. Делайте это, только если денег в Kaspi нет.`, action: "Отклонить", danger: true })) void run("donation_reject", { id: d.id }); }} /></View>
      </Card>)}</View>
    </Section>}
    <Section title="Подтверждённые"><Card>{!r.recent.length ? <Empty icon="heart" title="Донатов ещё не было" text="Здесь появятся подтверждённые поступления." /> : r.recent.map((d, i, a) => <DonationRow key={d.id} d={d} last={i === a.length - 1} />)}</Card>
      {r.recent.length === 10 && <T size={13.5} color={C.faint} style={{ marginTop: 10 }}>Показаны последние 10. Вся история на компьютере.</T>}</Section>
    <Sheet open={!!signal} onClose={() => setSignal(null)} title="Проверка поступления">{signal && <CheckSignal key={signal.id} i={signal} close={() => setSignal(null)} />}</Sheet>
    <Sheet open={adding} onClose={() => setAdding(false)} title="Добавить донат">{adding && <AddDonation close={() => setAdding(false)} />}</Sheet>
    <Sheet open={!!intent} onClose={() => setIntent(null)} title="Подтверждение доната">{intent && <CheckIntent key={intent.id} d={intent} close={() => setIntent(null)} />}</Sheet>
  </>;
}

const short = (u: string) => u.replace(/^https:\/\/(www\.)?/, "");
const badReceipt = (v: string) => !!v && !/^[0-9A-Za-z-]{3,40}$/.test(v);
const Receipt = ({ value, set }: { value: string; set: (v: string) => void }) => <Field label="Номер квитанции (желательно)" value={value} onChangeText={(v) => set(v.trim())} autoCapitalize="none" autoCorrect={false} error={badReceipt(value) ? "От 3 цифр или латинских букв" : undefined} />;

function CheckSignal({ i, close }: { i: Signal; close: () => void }) {
  const { run, busy } = useSession(), m = i.matches[0], [use, setUse] = useState(!!m), [anonymous, setAnonymous] = useState(false), [name, setName] = useState(i.sender_name ?? ""), [receipt, setReceipt] = useState(""), [seen, setSeen] = useState(false), [song, setSong] = useState(true);
  const target = m && use ? { donation_id: m.id } : { donor_name: anonymous ? "" : name.trim(), anonymous };
  return <>
    <T color={C.muted}>Найдите в Kaspi поступление на <T w={600}>{money(i.amount_minor)}</T>, {when(i.posted_at)}.</T>
    {m && <Switch label={`Это заявка ${m.code}`} hint={m.donor_name} value={use} onChange={setUse} last />}
    {!(m && use) && <><Switch label="Анонимно" value={anonymous} onChange={setAnonymous} last />{!anonymous && <Field label="Имя в эфире" value={name} onChangeText={setName} maxLength={40} />}</>}
    {!!i.music_url && <Switch label="Поставить песню в очередь" hint={short(i.music_url)} value={song} onChange={setSong} last />}
    <Receipt value={receipt} set={setReceipt} />
    <Switch label="Я вижу эти деньги в своём Kaspi" value={seen} onChange={setSeen} last />
    <Btn title="Подтвердить донат" tone="primary" busy={busy.has(`signal_confirm:${i.id}`)} disabled={!seen || badReceipt(receipt) || (!(m && use) && !anonymous && !name.trim())}
      onPress={async () => { if (await run("signal_confirm", { id: i.id, checked_in_kaspi: true, receipt: receipt || null, play_music: song, ...target })) close(); }} />
  </>;
}

/** For transfers no monitor has seen: the only way on an iPhone. */
function AddDonation({ close }: { close: () => void }) {
  const { run, busy } = useSession(), [name, setName] = useState(""), [sum, setSum] = useState(""), [message, setMessage] = useState(""), [seen, setSeen] = useState(false), [failed, setFailed] = useState(false), [again, setAgain] = useState(false), amount = parseTenge(sum);
  return <>
    <Field label="Сколько пришло, ₸" value={sum} onChangeText={setSum} keyboardType="decimal-pad" error={sum && !amount ? "Неверная сумма" : undefined} />
    <Field label="Имя в эфире" value={name} onChangeText={setName} maxLength={40} />
    <Field label="Сообщение или ссылка на песню" value={message} onChangeText={setMessage} maxLength={300} autoCapitalize="none" />
    {failed && <Switch label="Это отдельный перевод" hint="Включите, если такой же донат уже зачислен, но пришёл ещё один" value={again} onChange={setAgain} last />}
    <Switch label="Я вижу эти деньги в своём Kaspi" value={seen} onChange={setSeen} last />
    <Btn title="Зачислить" tone="primary" busy={busy.has("donation_add:")} disabled={!seen || !amount || !name.trim()}
      onPress={async () => { if (await run("donation_add", { amount_minor: amount, donor_name: name.trim(), message, allow_duplicate: again })) close(); else setFailed(true); }} />
  </>;
}

function CheckIntent({ d, close }: { d: Donation; close: () => void }) {
  const { run, busy } = useSession(), [sum, setSum] = useState(String(d.amount_minor / 100)), [receipt, setReceipt] = useState(""), [seen, setSeen] = useState(false), amount = parseTenge(sum);
  return <>
    <T color={C.muted}>Найдите в Kaspi перевод с кодом <T w={600}>{d.code}</T> от {d.donor_name}.</T>
    <Field label="Сколько пришло, ₸" value={sum} onChangeText={setSum} keyboardType="decimal-pad" error={amount ? undefined : "Неверная сумма"} />
    <Receipt value={receipt} set={setReceipt} />
    <Switch label="Я вижу эти деньги в своём Kaspi" value={seen} onChange={setSeen} last />
    <Btn title="Подтвердить донат" tone="primary" busy={busy.has(`donation_confirm:${d.id}`)} disabled={!seen || !amount || badReceipt(receipt)} onPress={async () => { if (await run("donation_confirm", { id: d.id, amount_minor: amount, receipt: receipt || null })) close(); }} />
  </>;
}

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAction, useMe } from "../app/live";
import { api } from "../lib/api";
import { parseTenge } from "../lib/format";
import type { Channel, Settings as S } from "../lib/types";
import { Operator } from "../app/Operator";
import { Button, Field, PageHead, Panel, Segmented, Select, Text, Toggle } from "../ui";

const zones = [...new Set(["Asia/Almaty", "Asia/Aqtobe", "Asia/Aqtau", "Asia/Tashkent", "Asia/Bishkek", "Europe/Moscow", "Europe/Istanbul", "UTC"])];

/** Saves the whole channel; unsaved edits survive live updates from elsewhere. */
export function useChannelForm() {
  const me = useMe().data!, qc = useQueryClient();
  const [ch, setCh] = useState<Channel>(me.channel), [dirty, setDirty] = useState(false);
  const touched = useRef(new Set<string>());
  useEffect(() => { if (!dirty) setCh(me.channel); }, [me.channel, dirty]);
  const save = useAction(() => {
    // Start from the latest settings and apply only what was edited here, so a stale form
    // never undoes what a phone changed in the meantime.
    const settings = structuredClone(qc.getQueryData<typeof me>(["me"])!.channel.settings) as any;
    settings.timezone = touched.current.has("timezone") ? ch.settings.timezone : settings.timezone;
    for (const t of touched.current) { const [k, f] = t.split("."); if (f) settings[k][f] = (ch.settings as any)[k][f]; }
    return api.put("/channel", { name: ch.name, slug: ch.slug, settings });
  }, { done: "Настройки сохранены", onDone: async () => { await qc.invalidateQueries({ queryKey: ["me"] }); touched.current.clear(); setDirty(false); } });
  const edit = (f: (c: Channel) => Channel, key?: string) => { if (key) touched.current.add(key); setCh(f); setDirty(true); };
  const set = <K extends "donations" | "music" | "alerts">(k: K, v: Partial<S[K]>) => { Object.keys(v).forEach((f) => touched.current.add(`${k}.${f}`)); edit((c) => ({ ...c, settings: { ...c.settings, [k]: { ...c.settings[k], ...v } } })); };
  return { ch, edit, set, dirty, save, reset: () => { touched.current.clear(); setCh(me.channel); setDirty(false); } };
}

export default function Settings() {
  const [params, setParams] = useSearchParams(), tab = params.get("tab") ?? "channel", f = useChannelForm();
  const [quick, setQuick] = useState<string | null>(null), [min, setMin] = useState<string | null>(null);
  const { ch, set } = f, d = ch.settings.donations, m = ch.settings.music;
  const quickText = quick ?? d.quick_amounts_minor.map((a) => a / 100).join(", "), minText = min ?? String(d.min_amount_minor / 100);
  const badMin = !parseTenge(minText), quickParts = quickText.split(",").map((s) => s.trim()).filter(Boolean), badQuick = quickParts.length > 8 || quickParts.some((p) => !parseTenge(p));
  const fields = f.save.error?.fields ?? {}, err = (k: string) => Object.entries(fields).find(([p]) => p.includes(k))?.[1];
  const num = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));
  return (
    <>
      <PageHead title="Настройки" />
      <div className="mb-5"><Segmented label="Раздел настроек" value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} options={[["channel", "Канал"], ["donations", "Донаты"], ["music", "Музыка"], ["security", "Безопасность"]]} /></div>
      <form className="max-w-[720px]" onSubmit={(e) => { e.preventDefault(); if (!badMin && !badQuick) f.save.mutate(undefined, { onSuccess: () => { setQuick(null); setMin(null); } }); }}>
        {tab === "channel" && <Panel><div className="space-y-5">
          <Text label="Название канала" value={ch.name} maxLength={60} onChange={(e) => f.edit((c) => ({ ...c, name: e.target.value }))} />
          <Text label="Адрес страницы для зрителей" value={ch.slug} maxLength={32} error={err("slug") && "От 3 символов: латиница, цифры и дефис"} hint={`${location.origin}/c/${ch.slug}. После смены старая ссылка перестанет работать.`} onChange={(e) => f.edit((c) => ({ ...c, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }))} />
          <Select label="Часовой пояс" value={ch.settings.timezone} hint="По нему считаются рейтинги за день и неделю" options={(zones.includes(ch.settings.timezone) ? zones : [ch.settings.timezone, ...zones]).map((z) => [z, z] as [string, string])} onChange={(timezone) => f.edit((c) => ({ ...c, settings: { ...c.settings, timezone } }), "timezone")} />
        </div></Panel>}
        {tab === "donations" && <div className="mb-5"><Operator /></div>}
        {tab === "donations" && <Panel><div className="space-y-5">
          <Toggle label="Принимать заявки на донат" checked={d.enabled} onChange={(enabled) => set("donations", { enabled })} />
          <Text label="Ссылка на оплату Kaspi" type="url" value={d.kaspi_link} maxLength={300} placeholder="https://pay.kaspi.kz/pay/…" error={err("kaspi_link")} hint="Создайте её в приложении Kaspi. Кнопка «Открыть Kaspi» появится у зрителя." onChange={(e) => set("donations", { kaspi_link: e.target.value })} />
          <Field label="Инструкция для зрителя" hint="Например, куда вписать код заявки. Не публикуйте здесь пароли и SMS-коды.">{(id) => <textarea id={id} className="field min-h-[96px]" maxLength={400} value={d.instructions} onChange={(e) => set("donations", { instructions: e.target.value })} />}</Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Text label="Минимальная сумма, ₸" inputMode="decimal" value={minText} error={badMin ? "Введите сумму больше нуля" : undefined} onChange={(e) => { setMin(e.target.value); const v = parseTenge(e.target.value); set("donations", v ? { min_amount_minor: v } : {}); }} />
            <Text label="Заявка действует, часов" type="number" min={1} max={168} value={d.intent_ttl_hours} onChange={(e) => set("donations", { intent_ttl_hours: num(e.target.value, 1, 168) })} />
          </div>
          <Text label="Быстрые суммы, ₸" value={quickText} error={badQuick ? "До 8 сумм через запятую" : undefined} hint="Через запятую" onChange={(e) => { setQuick(e.target.value); const v = e.target.value.split(",").map((s) => s.trim()).filter(Boolean).map(parseTenge); set("donations", v.length <= 8 && v.every(Boolean) ? { quick_amounts_minor: v as number[] } : {}); }} />
          <Field label="Скрывать слова" hint="Каждое с новой строки. В именах и сообщениях заменятся звёздочками.">{(id) => <textarea id={id} className="field min-h-[96px]" value={d.blocked_words.join("\n")} onChange={(e) => set("donations", { blocked_words: e.target.value.split("\n").slice(0, 200) })} onBlur={() => set("donations", { blocked_words: d.blocked_words.map((w) => w.trim()).filter(Boolean) })} />}</Field>
          <Toggle label="Удерживать алерты автоплатежей" hint="Платёж от Kaspi Pay сразу попадёт в рейтинг, а алерт выйдет после вашей проверки." checked={d.hold_auto_alerts} onChange={(hold_auto_alerts) => set("donations", { hold_auto_alerts })} />
        </div></Panel>}
        {tab === "music" && <Panel><div className="space-y-5">
          <Toggle label="Принимать заказы музыки" checked={m.enabled} onChange={(enabled) => set("music", { enabled })} />
          <Toggle label="Одобрять автоматически" hint="Заказы попадут в эфир без вашей проверки." checked={m.auto_approve} onChange={(auto_approve) => set("music", { auto_approve })} />
          <Toggle label="Песня из сообщения к донату" hint="Ссылка на YouTube или SoundCloud в сообщении ставит песню в очередь, когда вы подтвердили донат." checked={m.from_donations} onChange={(from_donations) => set("music", { from_donations })} />
          {m.from_donations && <Text label="Песня от суммы, ₸" type="number" min={1} value={m.min_donation_minor / 100} onChange={(e) => set("music", { min_donation_minor: num(e.target.value, 1, 1_000_000) * 100 })} />}
          <Toggle label="Включать следующий трек самому" checked={m.auto_advance} onChange={(auto_advance) => set("music", { auto_advance })} />
          <div className="grid gap-5 sm:grid-cols-3">
            <Text label="Заказов на зрителя" type="number" min={1} max={20} value={m.max_active_per_viewer} onChange={(e) => set("music", { max_active_per_viewer: num(e.target.value, 1, 20) })} />
            <Text label="Треков в очереди" type="number" min={1} max={200} value={m.max_queue} onChange={(e) => set("music", { max_queue: num(e.target.value, 1, 200) })} />
            <Text label="Длина трека, мин" type="number" min={1} max={60} value={Math.round(m.max_track_seconds / 60)} hint="Дальше трек обрывается" onChange={(e) => set("music", { max_track_seconds: num(e.target.value, 1, 60) * 60 })} />
          </div>
        </div></Panel>}
        {tab !== "security" && <div className="mt-5 flex items-center gap-2"><Button type="submit" variant="primary" busy={f.save.isPending} disabled={!f.dirty || badMin || badQuick}>Сохранить</Button>{f.dirty && <Button variant="ghost" onClick={() => { f.reset(); setQuick(null); setMin(null); }}>Сбросить</Button>}</div>}
      </form>
      {tab === "security" && <Security />}
    </>
  );
}

function Security() {
  const me = useMe().data!, [cur, setCur] = useState(""), [next, setNext] = useState("");
  const go = useAction(() => api.post("/auth/password", { current: cur, new: next }), { done: "Пароль изменён. На других устройствах нужно войти заново.", onDone: () => { setCur(""); setNext(""); } });
  return (
    <Panel title="Сменить пароль" className="max-w-[720px]"><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
      <p className="text-[14.5px] text-muted">Аккаунт {me.email}</p>
      <Text label="Текущий пароль" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
      <Text label="Новый пароль" type="password" autoComplete="new-password" value={next} hint="От 10 символов" error={next && next.length < 10 ? "Слишком короткий" : undefined} onChange={(e) => setNext(e.target.value)} />
      <Button type="submit" variant="primary" busy={go.isPending} disabled={!cur || next.length < 10}>Сменить пароль</Button>
    </form></Panel>
  );
}

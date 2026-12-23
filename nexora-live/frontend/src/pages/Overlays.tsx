import { useQuery } from "@tanstack/react-query";
import { Layers, Pencil, Play, Plus, SkipForward, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertStage } from "../alerts/AlertStage";
import { SOUND_NAMES, STYLE_NAMES, STYLE_SOUND, tierFor, type Alert } from "../alerts/logic";
import { useAction } from "../app/live";
import { api } from "../lib/api";
import { money, parseTenge } from "../lib/format";
import type { AlertStyle, AlertTier, Preset, Scene, SceneBody, Sound } from "../lib/types";
import { SceneThumb } from "../overlay/SceneThumb";
import { Badge, Button, CopyButton, Empty, Load, Modal, Note, PageHead, Panel, Range, Segmented, Select, Text, Toggle, useConfirm, useToast } from "../ui";
import { useSize } from "../ui/useSize";
import { useChannelForm } from "./Settings";

const STYLES = Object.keys(STYLE_NAMES) as AlertStyle[];
export const sceneUrl = (s: Scene) => `${location.origin}/overlay/${s.token}`;

export default function Overlays() {
  const [params, setParams] = useSearchParams(), tab = params.get("tab") ?? "scenes";
  return (
    <>
      <PageHead title="Overlay Studio" note="Каждая сцена — отдельный Browser Source с прозрачным фоном." />
      <div className="mb-5"><Segmented label="Раздел" value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} options={[["scenes", "Сцены"], ["alerts", "Алерты"], ["presets", "Мои пресеты"]]} /></div>
      {tab === "alerts" ? <Alerts /> : <Scenes presets={tab === "presets"} />}
    </>
  );
}

function Scenes({ presets }: { presets: boolean }) {
  const q = useQuery({ queryKey: ["overlays"], queryFn: () => api.get<{ scenes: Scene[]; presets: Preset[] }>("/overlays") });
  const [create, setCreate] = useState(false), confirm = useConfirm(), go = useNavigate(), refresh = ["overlays"];
  const drop = useAction((id: string) => api.del(`/overlays/${id}`), { done: "Сцена удалена", refresh });
  const dropPreset = useAction((id: string) => api.del(`/presets/${id}`), { done: "Пресет удалён", refresh });
  const flip = useAction((s: Scene) => api.put(`/overlays/${s.id}/enabled`, { enabled: !s.enabled }), { refresh });
  const add = useAction((b: SceneBody) => api.post<Scene>("/overlays", b), { refresh, onDone: (s) => go(`/app/overlays/${s.id}`) });
  const body = (p: Preset): SceneBody => ({ name: p.name, width: p.width, height: p.height, elements: p.elements });
  return (
    <Load q={q}>{(d) => presets ? (!d.presets.length
      ? <Panel><Empty icon={<Layers size={22} />} title="Пресетов пока нет">Откройте сцену и нажмите «Сохранить как пресет». Из него можно быстро делать новые сцены.</Empty></Panel>
      : <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{d.presets.map((p) => <Panel key={p.id} pad={false} className="overflow-hidden"><SceneThumb scene={p} /><div className="p-5"><h2 className="truncate font-semibold">{p.name}</h2><div className="mt-4 flex gap-2"><Button size="sm" variant="primary" busy={add.isPending} onClick={() => add.mutate(body(p))}>Создать сцену</Button><Button size="sm" variant="ghost" aria-label={`Удалить пресет ${p.name}`} icon={<Trash2 size={15} />} onClick={async () => { if (await confirm({ title: "Удалить пресет?", text: "Сцены, созданные из него, останутся.", action: "Удалить", danger: true })) dropPreset.mutate(p.id); }} /></div></div></Panel>)}</div>)
      : <>
        <div className="mb-5"><Note>Скопируйте ссылку и добавьте её как «Браузер» в OBS или «Ссылка» в TikTok LIVE Studio с размером, указанным на карточке. <b>Ссылка секретная:</b> не показывайте её в эфире.</Note></div>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {d.scenes.map((s) => (
            <Panel key={s.id} pad={false} className="flex flex-col overflow-hidden"><button type="button" className="block w-full" aria-label={`Редактировать ${s.name}`} onClick={() => go(`/app/overlays/${s.id}`)}><SceneThumb scene={s} /></button>
              <div className="flex flex-1 flex-col p-5"><div className="flex items-start justify-between gap-3"><h2 className="min-w-0 truncate font-semibold">{s.name}</h2>{s.connected ? <Badge tone="ok">Открыта</Badge> : <Badge>Не открыта</Badge>}</div><p className="num mt-1 text-[14px] text-muted">{s.width} × {s.height}</p>
                <div className="mt-3"><Toggle label="Показывать в эфире" checked={s.enabled} disabled={flip.isPending} onChange={() => flip.mutate(s)} /></div><div className="mt-4 flex gap-2"><CopyButton size="sm" variant="primary" value={sceneUrl(s)} label="Ссылка" /><Button size="sm" icon={<Pencil size={15} />} onClick={() => go(`/app/overlays/${s.id}`)}>Изменить</Button><Button size="sm" variant="ghost" className="ml-auto" aria-label={`Удалить ${s.name}`} icon={<Trash2 size={15} />} onClick={async () => { if (await confirm({ title: `Удалить «${s.name}»?`, text: "Источник в OBS или LIVE Studio станет пустым. Вернуть сцену нельзя.", action: "Удалить", danger: true })) drop.mutate(s.id); }} /></div>
              </div></Panel>))}
          <button type="button" onClick={() => setCreate(true)} className="grid min-h-[260px] place-items-center rounded-[18px] border border-dashed border-white/15 text-muted transition-colors hover:border-lime/60 hover:text-ink"><span className="flex flex-col items-center gap-3"><Plus size={24} />Новая сцена</span></button>
        </div>
        <Modal open={create} onClose={() => setCreate(false)} title="Новая сцена"><NewScene busy={add.isPending} submit={(b) => add.mutate(b)} /></Modal>
      </>}</Load>
  );
}

const SIZES = { v: [1080, 1920, "Вертикальная, 1080 × 1920"], h: [1920, 1080, "Горизонтальная, 1920 × 1080"], s: [800, 600, "Виджет, 800 × 600"] } as const;
function NewScene({ submit, busy }: { submit: (b: SceneBody) => void; busy: boolean }) {
  const [name, setName] = useState(""), [size, setSize] = useState<keyof typeof SIZES>("v");
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit({ name, width: SIZES[size][0], height: SIZES[size][1], elements: [] }); }}>
    <Text label="Название" value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
    <Select label="Размер" value={size} onChange={setSize} options={(Object.keys(SIZES) as (keyof typeof SIZES)[]).map((k) => [k, SIZES[k][2]])} hint="Для TikTok обычно вертикальная" />
    <div className="flex justify-end pt-2"><Button type="submit" variant="primary" busy={busy} disabled={!name.trim()}>Создать и открыть</Button></div>
  </form>;
}

function Alerts() {
  const f = useChannelForm(), a = f.ch.settings.alerts, toast = useToast();
  const [alert, setAlert] = useState<Alert | null>(null), [style, setStyle] = useState<AlertStyle>("neon"), [sum, setSum] = useState("5000"), [name, setName] = useState("Айгерим"), [msg, setMsg] = useState("Отличный эфир!");
  const [mins, setMins] = useState<Record<number, string>>({});
  const amount = parseTenge(sum), W = 720, H = 560;
  const show = (s: AlertStyle, sound: Sound, ms = 6500, intensity = 1.2) => { setStyle(s); setAlert({ key: String(Date.now()), style: s, sound, volume: a.volume, intensity, duration_ms: ms, donation: { donor_name: name.trim() || "Имя", message: msg, amount_minor: amount ?? 500_000 } }); };
  const test = useAction(() => api.post("/alerts/test", { style, sound: STYLE_SOUND[style], donor_name: name.trim() || "Имя", message: msg, amount_minor: amount ?? 500_000 }), { done: "Тест отправлен. Он виден в открытых сценах с алертами и не попадает в статистику." });
  const skip = useAction(() => api.post("/alerts/skip"), { done: "Текущий алерт убран с экрана" });
  const tier = (i: number, v: Partial<AlertTier>) => f.set("alerts", { tiers: a.tiers.map((t, n) => (n === i ? { ...t, ...v } : t)) });
  const badTiers = Object.values(mins).some((v) => !parseTenge(v)) || new Set(a.tiers.map((t) => t.min_amount_minor)).size !== a.tiers.length;
  const save = () => { f.set("alerts", { tiers: [...a.tiers].sort((x, y) => x.min_amount_minor - y.min_amount_minor) }); f.save.mutate(undefined, { onSuccess: () => setMins({}) }); };
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.35fr_1fr]">
      <Panel pad={false} className="overflow-hidden">
        <Fit w={W} h={H}><AlertStage alert={alert} w={W} h={H} onDone={() => setAlert(null)} />{!alert && <div className="absolute inset-0 grid place-items-center"><Empty icon={<Sparkles size={22} />} title="Выберите стиль">Предпросмотр со звуком покажется здесь.</Empty></div>}</Fit>
        <div className="space-y-4 border-t border-white/[.07] p-5">
          <div className="flex flex-wrap gap-2">{STYLES.map((s) => <Button key={s} size="sm" variant={alert?.style === s ? "primary" : "default"} icon={<Play size={14} />} onClick={() => show(s, STYLE_SOUND[s])}>{STYLE_NAMES[s]}</Button>)}</div>
          <div className="grid gap-3 sm:grid-cols-[1fr_130px]"><Text label="Имя" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /><Text label="Сумма, ₸" inputMode="decimal" value={sum} onChange={(e) => setSum(e.target.value)} error={amount ? undefined : "Неверная сумма"} /></div>
          <Text label="Сообщение" value={msg} maxLength={300} onChange={(e) => setMsg(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={!amount} onClick={() => { const { tier: t, intensity } = tierFor(amount!, a.tiers); show(t.style, t.sound, t.duration_ms, intensity); toast(`${money(amount!)}: ${STYLE_NAMES[t.style]}`); }}>Как в эфире для этой суммы</Button>
            <Button busy={test.isPending} disabled={!amount} onClick={() => test.mutate()}>Тест в оверлее: {STYLE_NAMES[style]}</Button>
            <Button variant="ghost" icon={<SkipForward size={16} />} busy={skip.isPending} onClick={() => skip.mutate()}>Убрать алерт с экрана</Button>
          </div>
        </div>
      </Panel>
      <Panel title="Уровни по сумме">
        <p className="mb-4 text-[14.5px] text-muted">Чем больше донат, тем заметнее анимация. Срабатывает самый высокий подходящий уровень.</p>
        <div className="space-y-3">{a.tiers.map((t, i) => (
          <div key={i} className="rounded-xl border border-white/[.08] bg-white/[.02] p-4">
            <div className="grid grid-cols-2 gap-3">
              {i === 0 ? <div><div className="mb-1.5 text-[14px] font-medium">От суммы</div><div className="flex h-[42px] items-center text-muted">любая</div></div>
                : <Text label="От суммы, ₸" inputMode="decimal" value={mins[i] ?? String(t.min_amount_minor / 100)} error={mins[i] !== undefined && !parseTenge(mins[i]) ? "Неверная сумма" : undefined} onChange={(e) => { setMins({ ...mins, [i]: e.target.value }); const v = parseTenge(e.target.value); tier(i, v ? { min_amount_minor: v } : {}); }} />}
              <Select label="Стиль" value={t.style} onChange={(s) => tier(i, { style: s })} options={STYLES.map((s) => [s, STYLE_NAMES[s]])} />
              <Select label="Звук" value={t.sound} onChange={(s) => tier(i, { sound: s })} options={Object.entries(SOUND_NAMES) as [Sound, string][]} />
              <div className="flex items-end gap-2"><div className="min-w-0 flex-1"><Range label="Время" unit=" с" min={2} max={20} value={t.duration_ms / 1000} onChange={(v) => tier(i, { duration_ms: v * 1000 })} /></div>{i > 0 && <Button size="sm" variant="ghost" aria-label="Удалить уровень" icon={<Trash2 size={15} />} onClick={() => { setMins({}); f.set("alerts", { tiers: a.tiers.filter((_, n) => n !== i) }); }} />}</div>
            </div>
          </div>))}</div>
        {a.tiers.length < 8 && <Button size="sm" className="mt-3" icon={<Plus size={15} />} onClick={() => f.set("alerts", { tiers: [...a.tiers, { min_amount_minor: Math.max(...a.tiers.map((t) => t.min_amount_minor)) + 500_000, style: "royal", sound: "fanfare", duration_ms: 8000 }] })}>Добавить уровень</Button>}
        <div className="mt-5"><Toggle label="Показывать алерты" hint="Донаты учитываются и когда алерты выключены" checked={a.enabled} onChange={(enabled) => f.set("alerts", { enabled })} /></div>
        <div className="mt-5"><Range label="Громкость алертов" unit="%" min={0} max={100} value={Math.round(a.volume * 100)} onChange={(v) => f.set("alerts", { volume: v / 100 })} /></div>
        {badTiers && <p role="alert" className="mt-3 text-[14px] text-danger">Проверьте суммы: они должны быть разными и больше нуля.</p>}
        <div className="mt-5 flex gap-2"><Button variant="primary" busy={f.save.isPending} disabled={!f.dirty || badTiers} onClick={save}>Сохранить</Button>{f.dirty && <Button variant="ghost" onClick={() => { setMins({}); f.reset(); }}>Сбросить</Button>}</div>
      </Panel>
    </div>
  );
}

/** Scales fixed-size stage content to the available width. */
function Fit({ w, h, children }: { w: number; h: number; children: React.ReactNode }) {
  const [ref, { w: width }] = useSize<HTMLDivElement>();
  return <div ref={ref} className="relative overflow-hidden bg-[#0a0c0f]" style={{ height: (width * h) / w }}><div style={{ width: w, height: h, transform: `scale(${width / w})`, transformOrigin: "0 0", position: "relative" }}>{children}</div></div>;
}

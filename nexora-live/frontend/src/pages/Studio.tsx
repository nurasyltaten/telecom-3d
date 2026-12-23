import { useQuery } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Play, Plus, Redo2, RefreshCw, Save, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointer } from "react";
import { Link, useBlocker, useParams } from "react-router-dom";
import { AlertStage } from "../alerts/AlertStage";
import type { Alert } from "../alerts/logic";
import { useAction } from "../app/live";
import { api } from "../lib/api";
import { coversKazakh, displayFont } from "../lib/fonts";
import type { ElementType, Font, Goal, Period, Preset, Scene, SceneBody, SceneElement } from "../lib/types";
import { ElementView } from "../overlay/ElementView";
import { FONTS, move, newElement, PERIODS, resize, sampleData, TYPES, type Handle } from "../overlay/model";
import { checker, Placeholder } from "../overlay/SceneThumb";
import { Button, CopyButton, cx, Empty, Field, Load, Modal, Panel, Range, Select, Text, Toggle, useConfirm } from "../ui";
import { useSize } from "../ui/useSize";
import { sceneUrl } from "./Overlays";

export default function Studio() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["overlays"], queryFn: () => api.get<{ scenes: Scene[]; presets: Preset[] }>("/overlays") });
  return <Load q={q}>{(d) => {
    const s = d.scenes.find((x) => x.id === id);
    return s ? <Editor key={s.id} scene={s} presets={d.presets} /> : <Panel><Empty icon={<Trash2 />} title="Сцена не найдена" action={<Link className="text-lime" to="/app/overlays">Ко всем сценам</Link>}>Возможно, её удалили.</Empty></Panel>;
  }}</Load>;
}

const HANDLES: [Handle, string, string][] = [["nw", "0%", "0%"], ["n", "50%", "0%"], ["ne", "100%", "0%"], ["e", "100%", "50%"], ["se", "100%", "100%"], ["s", "50%", "100%"], ["sw", "0%", "100%"], ["w", "0%", "50%"]];
const CURSOR: Record<Handle, string> = { n: "ns", s: "ns", e: "ew", w: "ew", nw: "nwse", se: "nwse", ne: "nesw", sw: "nesw" };
const bodyOf = (s: SceneBody): SceneBody => ({ name: s.name, width: s.width, height: s.height, elements: s.elements });

function Editor({ scene, presets }: { scene: Scene; presets: Preset[] }) {
  const [body, setBody] = useState(() => bodyOf(scene)), [saved, setSaved] = useState(() => JSON.stringify(bodyOf(scene)));
  const [sel, setSel] = useState<string | null>(body.elements[0]?.id ?? null);
  const past = useRef<SceneBody[]>([]), future = useRef<SceneBody[]>([]), last = useRef({ tag: "", at: 0 });
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [alert, setAlert] = useState<Alert | null>(null), [preset, setPreset] = useState<string | null>(null);
  const [stage, box] = useSize<HTMLDivElement>(), confirm = useConfirm();
  const dirty = JSON.stringify(body) !== saved, el = body.elements.find((e) => e.id === sel) ?? null;
  const k = Math.max(0.05, Math.min((box.w - 56) / body.width, (box.h - 56) / body.height));

  /** Records history. Rapid changes with one tag (a slider, a drag) collapse into one step. */
  const change = useCallback((f: (b: SceneBody) => SceneBody, tag = "") => setBody((b) => {
    const next = f(b);
    if (next === b) return b;
    const now = Date.now();
    if (!tag || tag !== last.current.tag || now - last.current.at > 900) past.current = [...past.current.slice(-79), b];
    last.current = { tag, at: now };
    future.current = [];
    return next;
  }), []);
  const patch = useCallback((id: string, f: (e: SceneElement) => SceneElement, tag = "") => change((b) => ({ ...b, elements: b.elements.map((e) => (e.id === id ? f(e) : e)) }), tag), [change]);
  const travel = useCallback((from: typeof past, to: typeof past) => { const s = from.current.pop(); if (!s) return; to.current.push(body); last.current.tag = ""; setBody(s); }, [body]);
  const undo = useCallback(() => travel(past, future), [travel]), redo = useCallback(() => travel(future, past), [travel]);

  const save = useAction((b: SceneBody) => api.put<Scene>(`/overlays/${scene.id}`, b), { done: "Сохранено, эфир обновлён", refresh: ["overlays"], onDone: (_, b) => setSaved(JSON.stringify(b)) });
  const savePreset = useAction((name: string) => api.post("/presets", { ...body, name }), { done: "Пресет сохранён", refresh: ["overlays"], onDone: () => setPreset(null) });
  const rotate = useAction(() => api.post(`/overlays/${scene.id}/rotate`), { done: "Ссылка заменена. Обновите источник в OBS или LIVE Studio.", refresh: ["overlays"] });

  const remove = useCallback((id: string) => { change((b) => ({ ...b, elements: b.elements.filter((e) => e.id !== id) })); setSel(null); }, [change]);
  const duplicate = (e: SceneElement) => { const n = { ...e, id: newElement(e.type, 100, 100).id, x: e.x + 30, y: e.y + 30 }; change((b) => ({ ...b, elements: [...b.elements, n] })); setSel(n.id); };
  const order = (id: string, d: number) => change((b) => { const i = b.elements.findIndex((e) => e.id === id), j = i + d; if (j < 0 || j >= b.elements.length) return b; const n = [...b.elements]; [n[i], n[j]] = [n[j], n[i]]; return { ...b, elements: n }; });
  const add = (t: ElementType) => { const n = newElement(t, body.width, body.height); change((b) => ({ ...b, elements: [...b.elements, n] })); setSel(n.id); };
  const single = (t: ElementType) => (t === "alerts" || t === "music_player") && body.elements.some((e) => e.type === t);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,dialog,[role=group]")) return;
      const mod = e.ctrlKey || e.metaKey, step = e.shiftKey ? 10 : 1;
      if (mod && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.code === "KeyS") { e.preventDefault(); if (dirty) save.mutate(body); return; }
      if (!sel || mod) return;
      const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key];
      if (d) { e.preventDefault(); patch(sel, (x) => ({ ...x, x: x.x + d[0], y: x.y + d[1] }), "nudge"); }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(sel); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [sel, undo, redo, patch, remove, dirty, body]);

  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener("beforeunload", f); return () => removeEventListener("beforeunload", f); }, [dirty]);
  const blocker = useBlocker(({ currentLocation: a, nextLocation: b }) => dirty && a.pathname !== b.pathname);
  useEffect(() => { if (blocker.state === "blocked") void confirm({ title: "Уйти без сохранения?", text: "Изменения этой сцены пропадут.", action: "Уйти", danger: true }).then((y) => (y ? blocker.proceed() : blocker.reset())); }, [blocker.state]);

  const drag = (e: RPointer, target: SceneElement, handle?: Handle) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur();
    setSel(target.id);
    const x0 = e.clientX, y0 = e.clientY, tag = `drag-${Date.now()}`;
    let first = true;
    const go = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      const dx = (m.clientX - x0) / k, dy = (m.clientY - y0) / k;
      if (first && Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
      if (!first) last.current.at = Date.now(); // one gesture is one undo step, however slow
      first = false;
      if (handle) { const b = resize(target, handle, dx, dy, m.altKey ? 1 : 5); patch(target.id, (x) => ({ ...x, ...b }), tag); }
      else { const { gx, gy, ...b } = move(target, dx, dy, body.width, body.height, m.altKey ? 0 : 7 / k); setGuides({ x: gx, y: gy }); patch(target.id, (x) => ({ ...x, x: b.x, y: b.y }), tag); }
    };
    const end = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; setGuides({ x: null, y: null }); removeEventListener("pointermove", go); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); };
    addEventListener("pointermove", go); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  };

  const data = sampleData(body.elements);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link to="/app/overlays" aria-label="Ко всем сценам" className="grid h-[42px] w-[42px] place-items-center rounded-[11px] text-muted hover:bg-white/[.07] hover:text-ink"><ArrowLeft size={19} /></Link>
        <input aria-label="Название сцены" style={displayFont(body.name)} className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1 font-display text-xl font-semibold hover:bg-white/[.05] sm:max-w-[320px]" maxLength={60} value={body.name} onChange={(e) => change((b) => ({ ...b, name: e.target.value }), "name")} />
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="ghost" aria-label="Отменить" title="Отменить (Ctrl+Z)" disabled={!past.current.length} onClick={undo} icon={<Undo2 size={18} />} /><Button variant="ghost" aria-label="Вернуть" title="Вернуть (Ctrl+Shift+Z)" disabled={!future.current.length} onClick={redo} icon={<Redo2 size={18} />} />
          <Button onClick={() => setPreset(body.name)}>Сохранить как пресет</Button><CopyButton value={sceneUrl(scene)} label="Ссылка" />
          <Button variant="primary" icon={<Save size={16} />} busy={save.isPending} disabled={!dirty || !body.name.trim()} onClick={() => save.mutate(body)}>{dirty ? "Сохранить" : "Сохранено"}</Button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_330px]">
        <div className="min-w-0 self-start xl:sticky xl:top-20">
          <div className="panel relative h-[min(72vh,760px)] touch-none select-none overflow-hidden" style={checker} onPointerDown={() => setSel(null)}
            ref={stage}>
            {box.w > 0 && <div style={{ position: "absolute", left: (box.w - body.width * k) / 2, top: (box.h - body.height * k) / 2, width: body.width * k, height: body.height * k, outline: "1px solid #ffffff38", background: "#0006" }}>
              <div inert style={{ width: body.width, height: body.height, transform: `scale(${k})`, transformOrigin: "0 0", position: "relative" }}>
                {/* Reordering animations would mistake a drag for a rank change. */}
                <MotionConfig reducedMotion="always">{body.elements.map((e) => <div key={e.id} style={{ position: "absolute", left: e.x, top: e.y, width: e.w, height: e.h, opacity: e.style.opacity }}>
                  <ElementView el={e} data={data} alerts={alert ? <MotionConfig reducedMotion="never"><AlertStage alert={alert} w={e.w} h={e.h} onDone={() => setAlert(null)} /></MotionConfig> : <Placeholder label="Здесь появится алерт" h={e.h} />} screen={() => <Placeholder label="Видео плеера" h={200} />} /></div>)}</MotionConfig>
              </div>
              {body.elements.map((e) => { const on = e.id === sel; return (
                <div key={e.id} role="button" tabIndex={0} aria-label={TYPES[e.type].name} aria-pressed={on} onFocus={() => setSel(e.id)} onPointerDown={(p) => drag(p, e)} className="cursor-move outline-none" style={{ position: "absolute", left: e.x * k, top: e.y * k, width: e.w * k, height: e.h * k, boxShadow: on ? "0 0 0 2px #c8ff4d" : undefined, zIndex: on ? 2 : 1 }}>
                  {on && HANDLES.map(([h, l, t]) => <span key={h} onPointerDown={(p) => drag(p, e, h)} style={{ position: "absolute", left: l, top: t, width: 24, height: 24, margin: -12, display: "grid", placeItems: "center", cursor: `${CURSOR[h]}-resize`, touchAction: "none" }}><i style={{ width: 10, height: 10, borderRadius: 3, background: "#0b0d10", border: "2px solid #c8ff4d" }} /></span>)}
                </div>); })}
              {guides.x !== null && <i style={{ position: "absolute", left: guides.x * k, top: 0, bottom: 0, width: 1, background: "#62dcff", zIndex: 3 }} />}{guides.y !== null && <i style={{ position: "absolute", top: guides.y * k, left: 0, right: 0, height: 1, background: "#62dcff", zIndex: 3 }} />}
            </div>}
          </div>
          <p className="mt-2 text-[13.5px] text-faint">Показаны примерные данные, в эфире будут настоящие. Стрелки двигают элемент, Shift ускоряет, Alt отключает привязку.</p>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Элементы">
            <ul className="space-y-1">{[...body.elements].reverse().map((e) => <li key={e.id} className={cx("flex items-center rounded-lg", e.id === sel ? "bg-white/[.1]" : "hover:bg-white/[.05]")}><button type="button" className="min-w-0 flex-1 truncate px-3 py-2 text-left text-[15px]" onClick={() => setSel(e.id)}>{TYPES[e.type].name}</button><Button size="sm" variant="ghost" aria-label="Выше" onClick={() => order(e.id, 1)} icon={<ArrowUp size={14} />} /><Button size="sm" variant="ghost" aria-label="Ниже" onClick={() => order(e.id, -1)} icon={<ArrowDown size={14} />} /></li>)}</ul>
            {!body.elements.length && <p className="text-[14.5px] text-muted">Сцена пустая. Добавьте первый элемент.</p>}
            <div className="mt-4 flex flex-wrap gap-1.5">{(Object.keys(TYPES) as ElementType[]).map((t) => <Button key={t} size="sm" disabled={single(t) || body.elements.length >= 20} title={single(t) ? "В сцене уже есть такой элемент" : undefined} icon={<Plus size={14} />} onClick={() => add(t)}>{TYPES[t].name}</Button>)}</div>
          </Panel>
          {el ? <Inspector key={el.id} el={el} set={(f, tag) => patch(el.id, f, tag)} remove={() => remove(el.id)} duplicate={el.type === "alerts" || el.type === "music_player" ? undefined : () => duplicate(el)}
            test={() => setAlert({ key: String(Date.now()), style: "portal", sound: "none", volume: 0, intensity: 1.2, duration_ms: 6000, donation: { donor_name: "Айгерим", message: "Отличный эфир!", amount_minor: 500_000 } })} />
            : <Panel title="Сцена"><div className="space-y-4">
              <div className="grid grid-cols-2 gap-3"><Num label="Ширина" value={body.width} min={200} max={4000} set={(width) => change((b) => ({ ...b, width }), "w")} /><Num label="Высота" value={body.height} min={200} max={4000} set={(height) => change((b) => ({ ...b, height }), "h")} /></div>
              {presets.length > 0 && <Select label="Применить пресет" value="" options={[["", "Выберите"], ...presets.map((p) => [p.id, p.name] as [string, string])]} hint="Заменит элементы и размер сцены. Можно отменить." onChange={(v) => { const p = presets.find((x) => x.id === v); if (p) change((b) => ({ ...bodyOf(p), name: b.name })); }} />}
              <Button size="sm" icon={<RefreshCw size={15} />} busy={rotate.isPending} onClick={async () => { if (await confirm({ title: "Заменить ссылку?", text: "Старая ссылка сразу перестанет работать. Сделайте это, если её увидел кто-то лишний.", action: "Заменить", danger: true })) rotate.mutate(); }}>Заменить секретную ссылку</Button>
            </div></Panel>}
        </div>
      </div>
      <Modal open={preset !== null} onClose={() => setPreset(null)} title="Сохранить как пресет"><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (preset?.trim()) savePreset.mutate(preset); }}><Text label="Название пресета" value={preset ?? ""} maxLength={60} autoFocus onChange={(e) => setPreset(e.target.value)} /><div className="flex justify-end"><Button type="submit" variant="primary" busy={savePreset.isPending} disabled={!preset?.trim()}>Сохранить пресет</Button></div></form></Modal>
    </>
  );
}

/** Free typing; commits only valid values and falls back on blur. */
function Num({ label, value, set, min, max }: { label: string; value: number; set: (v: number) => void; min: number; max: number }) {
  const [t, setT] = useState<string | null>(null);
  return <Text label={label} inputMode="numeric" value={t ?? String(Math.round(value))} onChange={(e) => { setT(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() && Number.isFinite(v) && v >= min && v <= max) set(Math.round(v)); }} onBlur={() => setT(null)} />;
}
const Color = ({ label, value, set }: { label: string; value: string; set: (v: string) => void }) => <Field label={label}>{(id) => <span className="flex items-center gap-2"><input id={id} type="color" value={value.toLowerCase()} onChange={(e) => set(e.target.value)} className="h-[42px] w-full cursor-pointer rounded-[11px] border border-white/10 bg-transparent p-1" /></span>}</Field>;

function Inspector({ el, set, remove, duplicate, test }: { el: SceneElement; set: (f: (e: SceneElement) => SceneElement, tag?: string) => void; remove: () => void; duplicate?: () => void; test: () => void }) {
  const goals = useQuery({ queryKey: ["goals", 0], queryFn: () => api.get<Goal[]>("/goals?archived=false"), enabled: el.type === "goal" }).data ?? [];
  const s = el.style, p = el.props;
  const style = (v: Partial<typeof s>) => set((e) => ({ ...e, style: { ...e.style, ...v } }), Object.keys(v)[0]);
  const props = (v: Partial<typeof p>) => set((e) => ({ ...e, props: { ...e.props, ...v } }), Object.keys(v)[0]);
  const geo = (key: "x" | "y" | "w" | "h") => (v: number) => set((e) => ({ ...e, [key]: v }), key);
  return (
    <Panel title={TYPES[el.type].name} action={<div className="flex">{duplicate && <Button size="sm" variant="ghost" aria-label="Дублировать" title="Дублировать" icon={<Copy size={15} />} onClick={duplicate} />}<Button size="sm" variant="ghost" aria-label="Удалить элемент" title="Удалить" icon={<Trash2 size={15} />} onClick={remove} /></div>}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2"><Num label="X" value={el.x} min={-4000} max={8000} set={geo("x")} /><Num label="Y" value={el.y} min={-4000} max={8000} set={geo("y")} /><Num label="Ширина" value={el.w} min={60} max={8000} set={geo("w")} /><Num label="Высота" value={el.h} min={60} max={8000} set={geo("h")} /></div>
        {el.type === "alerts" ? <><p className="text-[14.5px] text-muted">Стиль, звук и цвета зависят от суммы. <Link className="text-lime" to="/app/overlays?tab=alerts">Настроить уровни</Link></p><Button size="sm" icon={<Play size={14} />} onClick={test}>Показать пример</Button></> : <>
          {el.type !== "music_player" && <Text label="Заголовок" value={p.title} maxLength={60} placeholder={el.type === "goal" ? "Название цели" : "Без заголовка"} onChange={(e) => props({ title: e.target.value })} />}
          {el.type === "leaderboard" && <Select label="Период" value={p.period} onChange={(period) => props({ period })} options={Object.entries(PERIODS) as [Period, string][]} />}
          {(el.type === "leaderboard" || el.type === "music_queue") && <Select label="Сколько строк" value={p.limit} onChange={(limit) => props({ limit })} options={(el.type === "leaderboard" ? [1, 3, 5, 10, 50] : [1, 3, 5, 10]).map((n) => [n, el.type === "leaderboard" ? `ТОП-${n}` : String(n)] as [1 | 3 | 5 | 10 | 50, string])} />}
          {el.type === "goal" && <Select label="Какая цель" value={p.goal_id ?? ""} onChange={(v) => props({ goal_id: v || null })} options={[["", "Главная цель"], ...goals.map((g) => [g.id, g.title] as [string, string]), ...(p.goal_id && !goals.some((g) => g.id === p.goal_id) ? [[p.goal_id, "Цель недоступна"] as [string, string]] : [])]} />}
          {["leaderboard", "goal", "recent"].includes(el.type) && <Toggle label="Показывать суммы" checked={p.show_amounts} onChange={(show_amounts) => props({ show_amounts })} />}
          <Select label="Шрифт" value={s.font} hint={coversKazakh(FONTS[s.font].css) ? undefined : "В нём нет букв ә, қ, ұ: такие имена выведем шрифтом Onest"} onChange={(font) => style({ font })} options={(Object.keys(FONTS) as Font[]).map((f) => [f, FONTS[f].name])} />
          <div className="grid grid-cols-3 gap-3"><Color label="Текст" value={s.text} set={(text) => style({ text })} /><Color label="Акцент" value={s.accent} set={(accent) => style({ accent })} /><Color label="Фон" value={s.background} set={(background) => style({ background })} /></div>
          <Range label="Плотность фона" unit="%" min={0} max={100} value={Math.round(s.background_opacity * 100)} onChange={(v) => style({ background_opacity: v / 100 })} />
          <Range label="Размер текста" unit="%" min={50} max={200} step={5} value={Math.round(s.scale * 100)} onChange={(v) => style({ scale: v / 100 })} />
          <Range label="Скругление" unit=" px" min={0} max={80} value={s.radius} onChange={(radius) => style({ radius })} />
        </>}
        <Range label="Непрозрачность" unit="%" min={5} max={100} value={Math.round(s.opacity * 100)} onChange={(v) => style({ opacity: v / 100 })} />
      </div>
    </Panel>
  );
}

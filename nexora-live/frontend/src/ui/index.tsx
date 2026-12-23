import { AnimatePresence, animate, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Check, Copy, Info, Loader2, X } from "lucide-react";
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode,
} from "react";
import { count, money } from "../lib/format";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------- buttons ---------- */
type Variant = "primary" | "default" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-lime text-bg font-semibold hover:bg-[#d8ff80] shadow-[0_8px_24px_-10px_#c8ff4d99]",
  default: "bg-white/[.07] text-ink border border-white/10 hover:bg-white/[.12]",
  ghost: "text-muted hover:text-ink hover:bg-white/[.07]",
  danger: "bg-danger/15 text-danger border border-danger/25 hover:bg-danger/25",
};
export function Button({ variant = "default", size = "md", busy, icon, children, className, disabled, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; busy?: boolean; icon?: ReactNode }) {
  const square = !children;
  return (
    <button type="button" {...p} disabled={disabled || busy} aria-busy={busy || undefined}
      className={cx("inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[11px] transition active:scale-[.97] disabled:opacity-45 disabled:active:scale-100",
        size === "sm" ? "h-9 text-[13.5px]" : size === "lg" ? "h-12 text-base" : "h-[42px] text-[15px]",
        square ? (size === "sm" ? "w-9" : "w-[42px]") : size === "sm" ? "px-3" : "px-4", variants[variant], className)}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

function legacyCopy(value: string) {
  const t = document.createElement("textarea");
  t.value = value; t.readOnly = true; t.style.cssText = "position:fixed;top:0;opacity:0";
  document.body.append(t); t.select(); t.setSelectionRange(0, value.length);
  const ok = document.execCommand("copy");
  t.remove();
  return ok;
}
export function CopyButton({ value, label = "Скопировать", variant, size }: { value: string; label?: string; variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  const copy = async () => {
    try {
      // The clipboard API is missing on plain http, which is how a phone opens a home server.
      if (navigator.clipboard) await navigator.clipboard.writeText(value);
      else if (!legacyCopy(value)) throw new Error();
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      toast("Браузер не дал скопировать. Выделите текст вручную.", "error");
    }
  };
  return <Button size={size} variant={variant} onClick={copy} icon={done ? <Check size={16} /> : <Copy size={16} />}>{done ? "Скопировано" : label}</Button>;
}

/* ---------- layout ---------- */
export function Panel({ title, action, children, className, pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx("panel min-w-0", className)}>
      {(title || action) && (
        <header className="flex min-h-[60px] items-center justify-between gap-3 px-5 pt-3">
          <h2 className="text-base font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className={pad ? cx("p-5", !!title && "pt-3") : ""}>{children}</div>
    </section>
  );
}

export function PageHead({ title, children, note }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="font-display text-[26px] font-semibold leading-tight tracking-[-.02em] sm:text-[30px]">{title}</h1>
        {note && <p className="mt-1.5 max-w-[62ch] text-[15px] text-muted">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div className="mb-1 grid h-12 w-12 place-items-center rounded-2xl bg-white/[.05] text-muted">{icon}</div>
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-[44ch] text-[14.5px] text-muted">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cx("animate-pulse rounded-xl bg-white/[.05]", className)} />;

export function ErrorState({ error, retry }: { error: Error; retry: () => void }) {
  return <Empty icon={<AlertTriangle size={22} />} title="Не удалось загрузить" action={<Button onClick={retry}>Повторить</Button>}>{error.message}</Empty>;
}

/** Loading / error / data for one query. */
export function Load<T>({ q, children, skeleton }: {
  q: { data?: T; error: Error | null; refetch: () => unknown }; children: (d: T) => ReactNode; skeleton?: ReactNode;
}) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  return <>{skeleton ?? <Skeleton className="h-48" />}</>;
}

type Tone = "ok" | "warn" | "bad" | "info" | "plain";
const tones: Record<Tone, string> = {
  ok: "bg-ok/12 text-ok", warn: "bg-gold/12 text-gold", bad: "bg-danger/12 text-danger", info: "bg-cyan/12 text-cyan", plain: "bg-white/[.07] text-muted",
};
export const Badge = ({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-medium", tones[tone])}>{children}</span>
);

export function Note({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  return (
    <div className={cx("flex gap-3 rounded-xl border p-3.5 text-[14.5px]", tone === "warn" ? "border-gold/25 bg-gold/[.07]" : "border-white/10 bg-white/[.03]")}>
      {tone === "warn" ? <AlertTriangle size={18} className="mt-0.5 shrink-0 text-gold" /> : <Info size={18} className="mt-0.5 shrink-0 text-cyan" />}
      <div className="min-w-0 text-muted [&_b]:font-medium [&_b]:text-ink">{children}</div>
    </div>
  );
}

/* ---------- numbers ---------- */
export function AnimatedNumber({ value, as = "count" }: { value: number; as?: "count" | "money" }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  const still = useReducedMotion();
  const show = as === "money" ? money : count;
  useEffect(() => {
    const el = ref.current!;
    if (still) { el.textContent = show(value); prev.current = value; return; }
    const c = animate(prev.current, value, {
      duration: 0.9, ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => { prev.current = v; el.textContent = show(as === "money" && v !== value ? Math.round(v / 100) * 100 : Math.round(v)); },
    });
    return () => c.stop();
  }, [value, still]);
  // Screen readers get the final value, not every frame.
  return <span className="num"><span aria-hidden ref={ref}>{show(0)}</span><span className="sr-only">{show(value)}</span></span>;
}

export function Progress({ percent, done }: { percent: number; done?: boolean }) {
  return (
    <div role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} aria-label="Прогресс цели" className="h-2.5 overflow-hidden rounded-full bg-white/[.08]">
      <motion.div className={cx("h-full rounded-full", done ? "bg-gold" : "bg-lime")} initial={false} animate={{ width: `${Math.min(100, percent)}%` }} transition={{ type: "spring", stiffness: 60, damping: 18 }} />
    </div>
  );
}

/* ---------- form ---------- */
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium">{label}</label>
      {children(id)}
      {error ? <p role="alert" className="mt-1.5 text-[13.5px] text-danger">{error}</p> : hint && <p className="mt-1.5 text-[13.5px] text-muted">{hint}</p>}
    </div>
  );
}

export function Text({ label, hint, error, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string }) {
  return <Field label={label} hint={hint} error={error}>{(id) => <input id={id} aria-invalid={!!error} className={cx("field", className)} {...p} />}</Field>;
}

export function Select<T extends string | number>({ label, value, options, onChange, hint }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; hint?: string }) {
  return (
    <Field label={label} hint={hint}>{(id) => (
      <select id={id} className="field" value={value} onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}>
        {options.map(([v, l]) => <option key={v} value={v} className="bg-raised">{l}</option>)}
      </select>
    )}</Field>
  );
}

export function Range({ label, value, min, max, step = 1, unit = "", onChange, onCommit }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; onCommit?: () => void }) {
  const id = useId();
  return (
    <div>
      <div className="flex justify-between text-[14px]"><label htmlFor={id} className="font-medium">{label}</label><span className="num text-muted">{value}{unit}</span></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} style={{ "--p": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} />
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0"><label htmlFor={id} className="text-[15px] font-medium">{label}</label>{hint && <p className="mt-0.5 text-[13.5px] text-muted">{hint}</p>}</div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-45", checked ? "bg-lime" : "bg-white/15")}>
        <span className={cx("absolute left-0.5 top-0.5 h-5 w-5 rounded-full shadow transition-transform", checked ? "translate-x-5 bg-bg" : "bg-white")} />
      </button>
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className="flex w-fit max-w-full overflow-x-auto rounded-xl border border-white/10 bg-bg/60 p-1">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx("relative whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[14px] transition-colors", v === value ? "text-ink" : "text-muted hover:text-ink")}>
          {v === value && <motion.span layoutId={id} className="absolute inset-0 rounded-lg bg-white/[.11]" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          <span className="relative">{l}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- dialog ---------- */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  // The native dialog gives us focus trapping, Escape and inert background.
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === ref.current && onClose()}
      className={cx("m-auto w-[calc(100%-24px)] rounded-[20px] border border-white/12 bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-[3px]", wide ? "max-w-[720px]" : "max-w-[460px]")}>
      {open && (
        <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2 }} className="p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 className="text-xl font-semibold">{title}</h2>
            <Button variant="ghost" size="sm" aria-label="Закрыть" onClick={onClose} icon={<X size={18} />} className="-mr-2 -mt-1" />
          </div>
          {children}
        </motion.div>
      )}
    </dialog>
  );
}

/* ---------- toasts and confirmation ---------- */
type ToastTone = "ok" | "error" | "donation";
type ToastFn = (text: ReactNode, tone?: ToastTone) => void;
interface Ask { title: string; text: ReactNode; action: string; danger?: boolean }
const Ctx = createContext<{ toast: ToastFn; confirm: (a: Ask) => Promise<boolean> }>(null!);
export const useToast = () => useContext(Ctx).toast;
export const useConfirm = () => useContext(Ctx).confirm;

export function Feedback({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; text: ReactNode; tone: ToastTone }[]>([]);
  const [ask, setAsk] = useState<(Ask & { done: (v: boolean) => void }) | null>(null);
  const n = useRef(0);
  const toast = useCallback<ToastFn>((text, tone = "ok") => {
    const id = ++n.current;
    setItems((s) => [...s.slice(-3), { id, text, tone }]);
    setTimeout(() => setItems((s) => s.filter((i) => i.id !== id)), tone === "error" ? 6000 : 3800);
  }, []);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((done) => setAsk({ ...a, done })), []);
  const answer = (v: boolean) => { ask?.done(v); setAsk(null); };
  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:items-end">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div layout key={t.id} initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
              className="flex max-w-[400px] items-center gap-3 rounded-xl border border-white/12 bg-raised px-4 py-3 text-[14.5px] shadow-2xl">
              {t.tone === "error" ? <AlertTriangle size={18} className="shrink-0 text-danger" /> : <Check size={18} className={cx("shrink-0", t.tone === "donation" ? "text-gold" : "text-ok")} />}
              <span>{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Modal open={!!ask} onClose={() => answer(false)} title={ask?.title ?? ""}>
        <div className="text-[15px] text-muted">{ask?.text}</div>
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={() => answer(false)}>Отмена</Button>
          <Button variant={ask?.danger ? "danger" : "primary"} onClick={() => answer(true)}>{ask?.action}</Button>
        </div>
      </Modal>
    </Ctx.Provider>
  );
}

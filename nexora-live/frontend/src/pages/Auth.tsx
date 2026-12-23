import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertStage } from "../alerts/AlertStage";
import { STYLE_NAMES, type Alert } from "../alerts/logic";
import { Logo } from "../app/Shell";
import { api, ApiError } from "../lib/api";
import { desktop, deviceInfo } from "../lib/device";
import type { AlertStyle } from "../lib/types";
import { Button, Text } from "../ui";

const reel: AlertStyle[] = ["neon", "royal", "portal", "minimal", "cyber"];
function Reel() {
  const [i, setI] = useState(0), style = reel[i % reel.length];
  const alert: Alert = { key: String(i), style, sound: "none", volume: 0, intensity: 1, duration_ms: 6000, donation: { donor_name: STYLE_NAMES[style], message: "", amount_minor: 500_000 } };
  return <div aria-hidden><AlertStage alert={alert} w={620} h={560} mute onDone={() => setI((n) => n + 1)} /></div>;
}

export default function Auth() {
  const status = useQuery({ queryKey: ["auth-status"], queryFn: () => api.get<{ registration_open: boolean }>("/auth/status") });
  const [mode, setMode] = useState<"login" | "register" | null>(null);
  const [f, setF] = useState({ email: "", password: "", channel_name: "", slug: "" });
  const [error, setError] = useState<ApiError | null>(null), [busy, setBusy] = useState(false);
  const qc = useQueryClient(), go = useNavigate();
  const open = status.data?.registration_open, reg = (mode ?? (open ? "register" : "login")) === "register";
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: k === "slug" ? e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") : e.target.value });
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await api.post(reg ? "/auth/register" : "/auth/login", { ...(reg ? f : { email: f.email, password: f.password }), device: deviceInfo() });
      qc.clear();
      go("/app", { replace: true });
    } catch (e) { setError(e as ApiError); } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(420px,1fr)_1.2fr]">
      <div className="flex flex-col p-6 sm:p-10">
        <Logo />
        <form className="m-auto w-full max-w-[380px] space-y-4 py-10" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="pb-2"><h1 className="font-display text-[28px] font-semibold tracking-[-.02em]">{reg ? "Создайте канал" : "С возвращением"}</h1><p className="mt-2 text-muted">{reg ? "Донаты, музыка и оверлеи для ваших эфиров в TikTok." : "Войдите, чтобы открыть панель эфира."}</p></div>
          {reg && <>
            <Text label="Название канала" value={f.channel_name} onChange={set("channel_name")} maxLength={60} required autoComplete="nickname" />
            <Text label="Адрес страницы для зрителей" value={f.slug} onChange={set("slug")} minLength={3} maxLength={32} required autoCapitalize="none" error={error?.fields.slug && "От 3 символов: латиница, цифры и дефис"} hint={`${location.host}/c/${f.slug || "mychannel"}`} />
          </>}
          <Text label="Email" type="email" value={f.email} onChange={set("email")} required autoComplete="email" error={error?.fields.email && "Проверьте email"} />
          <Text label="Пароль" type="password" value={f.password} onChange={set("password")} required minLength={reg ? 10 : 1} autoComplete={reg ? "new-password" : "current-password"} hint={reg ? "От 10 символов. Не используйте пароль от Kaspi." : undefined} />
          {error && !Object.keys(error.fields).length && <p role="alert" className="rounded-xl bg-danger/12 px-4 py-3 text-[14.5px] text-danger">{error.message}</p>}
          <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>{reg ? "Создать канал" : "Войти"}</Button>
          {open && <button type="button" className="w-full text-center text-[14.5px] text-muted hover:text-ink" onClick={() => { setMode(reg ? "login" : "register"); setError(null); }}>{reg ? "Уже есть аккаунт? Войти" : "Создать новый канал"}</button>}
          {desktop && <button type="button" className="w-full text-center text-[14.5px] text-muted hover:text-ink" onClick={() => desktop!.changeServer()}>Сервер: {location.host}. Сменить</button>}
        </form>
      </div>
      <div className="relative hidden place-items-center overflow-hidden border-l border-white/[.07] bg-[#0e1115] lg:grid"><Reel /></div>
    </div>
  );
}

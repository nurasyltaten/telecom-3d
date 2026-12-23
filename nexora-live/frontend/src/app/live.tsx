import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "../lib/api";
import { money, setZone } from "../lib/format";
import { newId, notify } from "../lib/device";
import { LiveSocket, type SocketStatus } from "../lib/socket";
import type { Command, ControlState, Me } from "../lib/types";
import { commandLabel } from "./commands";
import { useToast } from "../ui";

export const makeClient = () => new QueryClient({
  defaultOptions: { queries: {
    staleTime: 30_000,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  } },
});

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/auth/me"), retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status === 401) });
export const useChannel = () => useMe().data!.channel;

export const useControl = () => useQuery({ queryKey: ["control"], queryFn: () => api.get<ControlState>("/control/state") });
/** Remote-control command. The id makes a repeated send harmless. */
export const sendCommand = (kind: string, args: object = {}) => api.post<Command>("/control/commands", { id: newId(), kind, args });

const money_ = ["control", "overview", "donations", "leaderboard", "goals", "analytics", "streams"];
const AFFECTS: Record<string, string[]> = {
  "donations.changed": money_, "donation.confirmed": money_,
  "goal.changed": ["goals", "overview"], "goal.completed": ["goals", "overview"],
  "music.changed": ["music", "overview"], "stream.changed": money_, "settings.changed": ["me", "music"],
  "control.changed": ["control", "music", "donations"], "signals.changed": ["control", "signals"], "devices.changed": ["devices", "control"],
  "command": ["commands"], "command.ack": ["commands"], "pairing.changed": ["pairing", "devices"],
  "overlay.changed": ["overlays"], "overlay.revoked": ["overlays"], "overlay.presence": ["overlays", "integrations"],
};

const Status = createContext<SocketStatus>("connecting");
export const useSocketStatus = () => useContext(Status);

/** One socket for the whole admin app. Events only mark queries stale; data comes over HTTP. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient(), toast = useToast();
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const zone = useMe().data?.channel.settings.timezone;
  const mine = useMe().data?.device.id;
  setZone(zone);
  useEffect(() => {
    let dirty = new Set<string>(), timer = 0;
    const sock = new LiveSocket("/ws/admin", {
      status: (s) => { setStatus(s); if (s === "denied") void qc.invalidateQueries({ queryKey: ["me"] }); },
      ready: (again) => { if (again) void qc.invalidateQueries(); },
      event: ({ type, data }) => {
        if (type === "command" && data.device_id !== mine) {
          // Tell the phone that its command has reached this computer.
          if (data.id) void api.post(`/control/commands/${data.id}/ack`).catch(() => undefined);
          toast(<><b>{data.device_name}</b>: {commandLabel(data)}{data.ok ? "" : `. Не выполнено: ${data.error}`}</>, data.ok ? "ok" : "error");
        }
        if (type === "signal.received") { toast(<>Kaspi сообщил о {money(data.amount_minor)}. Проверьте и подтвердите.</>); notify("Уведомление Kaspi, не проверено", `${data.sender_name ?? "Отправитель не указан"}, ${money(data.amount_minor)}`); }
        if (type === "donation.confirmed") notify("Донат подтверждён", `${data.donor_name}, ${money(data.amount_minor)}`);
        if (type === "donation.confirmed") toast(<><b>{data.donor_name}</b> — {money(data.amount_minor)}</>, "donation");
        if (type === "song.refused") toast(<>Песня от <b>{data.donor_name}</b> не добавлена: {data.text}</>, "error");
        if (type === "goal.completed") toast(<>Цель «{data.title}» достигнута</>, "donation");
        (AFFECTS[type] ?? []).forEach((k) => dirty.add(k));
        // A burst of events becomes one refetch.
        clearTimeout(timer);
        timer = window.setTimeout(() => { dirty.forEach((k) => void qc.invalidateQueries({ queryKey: [k] })); dirty = new Set(); }, 80);
      },
    }).start();
    return () => { clearTimeout(timer); sock.stop(); };
  }, [qc, toast, mine]);
  return <Status.Provider value={status}>{children}</Status.Provider>;
}

/** Mutation with feedback: refreshes the given queries and reports the outcome. */
export function useAction<A = void, R = unknown>(fn: (a: A) => Promise<R>, o: { done?: string; refresh?: string[]; onDone?: (r: R, a: A) => void; onError?: (e: ApiError, a: A) => boolean } = {}) {
  const qc = useQueryClient(), toast = useToast();
  return useMutation<R, ApiError, A>({
    mutationFn: fn,
    onSuccess: (r, a) => {
      if (o.done) toast(o.done);
      o.refresh?.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      o.onDone?.(r, a);
    },
    onError: (e, a) => {
      if (o.onError?.(e, a)) return;
      toast(e.message, "error");
      if (e.status === 401) void qc.invalidateQueries({ queryKey: ["me"] });
      if (e.status === 409) o.refresh?.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    },
  });
}

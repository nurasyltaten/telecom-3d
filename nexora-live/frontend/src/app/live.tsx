import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "../lib/api";
import { money, setZone } from "../lib/format";
import { LiveSocket, type SocketStatus } from "../lib/socket";
import type { Me } from "../lib/types";
import { useToast } from "../ui";

export const makeClient = () => new QueryClient({
  defaultOptions: { queries: {
    staleTime: 30_000,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  } },
});

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/auth/me"), retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status === 401) });
export const useChannel = () => useMe().data!.channel;

const money_ = ["overview", "donations", "leaderboard", "goals", "analytics", "streams"];
const AFFECTS: Record<string, string[]> = {
  "donations.changed": money_, "donation.confirmed": money_,
  "goal.changed": ["goals", "overview"], "goal.completed": ["goals", "overview"],
  "music.changed": ["music", "overview"], "stream.changed": money_, "settings.changed": ["me", "music"],
  "overlay.changed": ["overlays"], "overlay.revoked": ["overlays"], "overlay.presence": ["overlays", "integrations"],
};

const Status = createContext<SocketStatus>("connecting");
export const useSocketStatus = () => useContext(Status);

/** One socket for the whole admin app. Events only mark queries stale; data comes over HTTP. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient(), toast = useToast();
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const zone = useMe().data?.channel.settings.timezone;
  setZone(zone);
  useEffect(() => {
    let dirty = new Set<string>(), timer = 0;
    const sock = new LiveSocket("/ws/admin", {
      status: (s) => { setStatus(s); if (s === "denied") void qc.invalidateQueries({ queryKey: ["me"] }); },
      ready: (again) => { if (again) void qc.invalidateQueries(); },
      event: ({ type, data }) => {
        if (type === "donation.confirmed") toast(<><b>{data.donor_name}</b> — {money(data.amount_minor)}</>, "donation");
        if (type === "goal.completed") toast(<>Цель «{data.title}» достигнута</>, "donation");
        (AFFECTS[type] ?? []).forEach((k) => dirty.add(k));
        // A burst of events becomes one refetch.
        clearTimeout(timer);
        timer = window.setTimeout(() => { dirty.forEach((k) => void qc.invalidateQueries({ queryKey: [k] })); dirty = new Set(); }, 80);
      },
    }).start();
    return () => { clearTimeout(timer); sock.stop(); };
  }, [qc, toast]);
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

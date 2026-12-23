import * as Device from "expo-device";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import type { AirDonation, Command, Device as LinkedDevice, Donation, Goal, Leader, MusicState, Paged, Period, Signal, Totals, Track } from "../../frontend/src/lib/types";
import { ApiError, newId, parsePairing, request, store, type Auth } from "./api";
import { money } from "./format";
import { monitor } from "./monitor";

export interface Remote {
  channel: { name: string; slug: string; timezone: string; operator: boolean };
  device: LinkedDevice; computers: LinkedDevice[];
  control: { paused: boolean; revision: number; changed_at: string; changed_by: string; waiting_alerts: number };
  live: { id: string; title: string; started_at: string } | null;
  totals: Totals; stream_totals: Totals | null; today: Totals;
  top: { period: Period; items: Leader[] };
  recent: AirDonation[]; pending_donations: Donation[]; signals: Paged<Signal>;
  music: MusicState & { pending: Track[] }; goals: Goal[];
  alerts: { enabled: boolean; volume: number }; overlays: { id: string; name: string; enabled: boolean }[];
}
export interface Banner { id: number; tone: "ok" | "warn" | "error"; title: string; text?: string }
export interface Receipt { kind: string; ms: number; by: string }
type Pairing = { server: string; secret: string };

interface Session {
  ready: boolean; auth: Auth | null; state: Remote | null; online: boolean; banner: Banner | null; receipt: Receipt | null;
  notify: boolean; setNotify: (on: boolean) => void; link: Pairing | null; clearLink: () => void;
  signIn: (a: Auth) => Promise<void>; signOut: () => Promise<void>; refresh: () => Promise<void>;
  /** Resolves to true once the server has executed the command. */
  run: (kind: string, args?: object) => Promise<boolean>; busy: ReadonlySet<string>;
  call: <T>(path: string, body?: unknown, method?: string) => Promise<T>; tell: (b: Omit<Banner, "id">) => void;
}
const Ctx = createContext<Session>(null!);
export const useSession = () => useContext(Ctx);
/** For screens that are only mounted when the state is loaded. */
export const useRemote = () => useContext(Ctx).state!;

export const phoneName = () => (Device.deviceName || Device.modelName || (Platform.OS === "ios" ? "iPhone" : "Телефон")).slice(0, 60);
export const phonePlatform = Platform.OS === "android" || Platform.OS === "ios" ? Platform.OS : "other";
const buzz = (t: Haptics.NotificationFeedbackType) => { if (Platform.OS !== "web") void Haptics.notificationAsync(t).catch(() => undefined); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false), [auth, setAuth] = useState<Auth | null>(null), [state, setState] = useState<Remote | null>(null);
  const [online, setOnline] = useState(false), [banner, setBanner] = useState<Banner | null>(null), [receipt, setReceipt] = useState<Receipt | null>(null);
  const [notify, setNotifyState] = useState(true), [link, setLink] = useState<Pairing | null>(null), [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const notifyRef = useRef(true), seq = useRef(0), authRef = useRef<Auth | null>(null);
  notifyRef.current = notify; authRef.current = auth;

  const tell = useCallback((b: Omit<Banner, "id">) => setBanner({ ...b, id: ++seq.current }), []);
  useEffect(() => { if (!banner) return; const t = setTimeout(() => setBanner(null), 4500); return () => clearTimeout(t); }, [banner]);

  const forget = useCallback(async (why?: string) => {
    authRef.current = null;
    setAuth(null); setState(null); setOnline(false); setReceipt(null);
    monitor?.disable();
    await store.del("auth");
    if (why) tell({ tone: "error", title: why });
  }, [tell]);
  const signIn = useCallback(async (a: Auth) => { await store.set("auth", JSON.stringify(a)); setAuth(a); }, []);
  const call = useCallback(async <T,>(path: string, body?: unknown, method?: string): Promise<T> => {
    const a = authRef.current;
    if (!a) throw new ApiError("Телефон не подключён", "signed_out", 401);
    try { return await request<T>(a.server, path, { token: a.token, body, method }); }
    catch (e) { if (e instanceof ApiError && e.status === 401 && authRef.current === a) await forget("Телефон отключён от канала"); throw e; }
  }, [forget]);
  const signOut = useCallback(async () => { await call("/auth/logout", {}).catch(() => undefined); await forget(); }, [call, forget]);

  // Requests may finish out of order: an older answer never replaces a newer one.
  const asked = useRef(0), shown = useRef(0);
  const refresh = useCallback(async () => {
    const n = ++asked.current, a = authRef.current;
    try { const s = await call<Remote>("/control/state"); if (n > shown.current && authRef.current === a) { shown.current = n; setState(s); } } catch { /* the socket shows the connection state */ }
  }, [call]);

  useEffect(() => { void (async () => {
    try {
      const [a, n] = await Promise.all([store.get("auth"), store.get("notify")]);
      if (a) setAuth(JSON.parse(a));
      if (n === "0") setNotifyState(false);
    } catch { /* unreadable storage: connect again */ }
    setReady(true);
  })(); }, []);
  useEffect(() => {
    const take = (url: string | null) => { const p = url && parsePairing(url); if (p) setLink(p); };
    void Linking.getInitialURL().then(take).catch(() => undefined);
    const s = Linking.addEventListener("url", (e) => take(e.url));
    return () => s.remove();
  }, []);

  useEffect(() => {
    if (!auth) return;
    let ws: WebSocket | null = null, dead = false, tries = 0, again: ReturnType<typeof setTimeout> | undefined, soon: ReturnType<typeof setTimeout> | undefined, heard = 0;
    const reload = () => { clearTimeout(soon); soon = setTimeout(() => void refresh(), 90); };
    const connect = () => {
      clearTimeout(again);
      if (dead || (ws && ws.readyState < 2)) return;
      const s = ws = new WebSocket(`${auth.server.replace(/^http/, "ws")}/ws/device`);
      heard = Date.now();
      s.onopen = () => s.send(JSON.stringify({ token: auth.token }));
      s.onmessage = (m) => {
        heard = Date.now();
        const { type, data } = JSON.parse(String(m.data));
        if (type === "ready") { tries = 0; setOnline(true); void refresh(); return; }
        if (type === "pong") return;
        if (type === "command.ack") setReceipt({ kind: data.kind, ms: data.ack_ms, by: data.acked_by });
        if (type === "control.changed") setState((v) => v && data.revision >= v.control.revision ? { ...v, control: { ...v.control, paused: data.paused, revision: data.revision } } : v);
        if (notifyRef.current && type === "donation.confirmed") { tell({ tone: "ok", title: `${data.donor_name}  +${money(data.amount_minor)}`, text: data.message || undefined }); buzz(Haptics.NotificationFeedbackType.Success); }
        if (notifyRef.current && type === "signal.received") { tell({ tone: "warn", title: `Kaspi: ${money(data.amount_minor)}, не проверено`, text: data.sender_name ?? undefined }); buzz(Haptics.NotificationFeedbackType.Warning); }
        if (type === "song.refused") tell({ tone: "error", title: "Песня не добавлена", text: `${data.donor_name}: ${data.text}` });
        reload();
      };
      s.onclose = (e) => {
        if (ws !== s || dead) return;
        ws = null; setOnline(false);
        if (e.code === 4401) return void forget("Телефон отключён от канала");
        again = setTimeout(connect, Math.min(15_000, 600 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
      };
    };
    const beat = setInterval(() => {
      if (ws?.readyState !== 1) return;
      // A dead mobile connection can look open for minutes; silence for two beats means it is gone.
      if (Date.now() - heard > 40_000) { const old = ws; ws = null; old.close(); setOnline(false); connect(); } else ws.send('{"type":"ping"}');
    }, 15_000);
    const app = AppState.addEventListener("change", (v) => { if (v === "active") { tries = 0; if (ws?.readyState === 1) { ws.send('{"type":"ping"}'); void refresh(); } else connect(); } });
    void refresh(); connect();
    return () => { dead = true; clearInterval(beat); clearTimeout(again); clearTimeout(soon); app.remove(); ws?.close(); };
  }, [auth, refresh, forget, tell]);

  const run = useCallback(async (kind: string, args: object = {}) => {
    const key = `${kind}:${(args as { id?: string }).id ?? ""}`, id = newId();
    setBusy((b) => new Set(b).add(key)); setReceipt(null);
    try {
      // The same id on every attempt: the server runs the command once however many copies arrive.
      for (let i = 0; ; i++) {
        try { await call<Command>("/control/commands", { id, kind, args }); break; }
        catch (e) { if (!(e instanceof ApiError && e.code === "network") || i >= 3) throw e; await wait(500 * 2 ** i); }
      }
      buzz(Haptics.NotificationFeedbackType.Success);
      await refresh();
      return true;
    } catch (e) {
      buzz(Haptics.NotificationFeedbackType.Error);
      tell({ tone: "error", title: e instanceof ApiError && e.code === "network" ? "Команда не отправлена: нет связи" : (e as Error).message });
      return false;
    } finally { setBusy((b) => { const n = new Set(b); n.delete(key); return n; }); }
  }, [call, refresh, tell]);

  const setNotify = useCallback((on: boolean) => { setNotifyState(on); void store.set("notify", on ? "1" : "0"); }, []);
  const value = useMemo<Session>(() => ({ ready, auth, state, online, banner, receipt, notify, setNotify, link, clearLink: () => setLink(null), signIn, signOut, refresh, run, busy, call, tell }),
    [ready, auth, state, online, banner, receipt, notify, setNotify, link, signIn, signOut, refresh, run, busy, call, tell]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

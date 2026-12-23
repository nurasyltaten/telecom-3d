import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) { super(message); }
}

const PRIVATE = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;
/** https anywhere, plain http only inside a private network. */
export function serverOrigin(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = (PRIVATE.test(s.split(/[:/]/)[0]) ? "http://" : "https://") + s;
  // Not the URL class: its React Native version accepts malformed addresses.
  const m = /^(https?):\/\/([a-z0-9.-]+)(:\d{1,5})?(?:[/?#].*)?$/i.exec(s);
  if (!m) return null;
  const scheme = m[1].toLowerCase(), host = m[2].toLowerCase();
  return scheme === "https" || PRIVATE.test(host) ? `${scheme}://${host}${m[3] ?? ""}` : null;
}

/** Understands both the QR address and the nexora:// link of the /pair page. */
export function parsePairing(text: string): { server: string; secret: string } | null {
  const qr = /^(https?:\/\/[^/?#]+)\/(?:pair|remote\/?)#([\w-]{20,64})$/i.exec(text.trim());
  const link = /^nexora:\/\/\/?pair\?server=([^&]+)&code=([\w-]{20,64})$/i.exec(text.trim());
  try {
    const server = serverOrigin(qr ? qr[1] : link ? decodeURIComponent(link[1]) : ""), secret = (qr ?? link)?.[2];
    return server && secret ? { server, secret } : null;
  } catch { return null; }
}

/** crypto.randomUUID is not available in React Native; collisions would only merge two commands of this phone. */
export const newId = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

// Apps keep the token in Keychain / Keystore. The browser version, served from the same origin, has only localStorage.
export const store = Platform.OS === "web"
  ? { get: async (k: string) => localStorage.getItem(k), set: async (k: string, v: string) => localStorage.setItem(k, v), del: async (k: string) => localStorage.removeItem(k) }
  : { get: (k: string) => SecureStore.getItemAsync(k), set: (k: string, v: string) => SecureStore.setItemAsync(k, v), del: (k: string) => SecureStore.deleteItemAsync(k) };

export interface Auth { server: string; token: string }

export async function request<T>(server: string, path: string, o: { token?: string; body?: unknown; method?: string } = {}): Promise<T> {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 10_000);
  let r: Response, data: any;
  try {
    r = await fetch(`${server}/api${path}`, {
      method: o.method ?? (o.body === undefined ? "GET" : "POST"), signal: abort.signal, credentials: "omit",
      headers: { ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    });
    data = await r.json().catch(() => null);
  } catch {
    throw new ApiError("Нет связи с сервером", "network", 0);
  } finally { clearTimeout(timer); }
  if (r.ok) return data as T;
  throw new ApiError(data?.error?.message ?? data?.message ?? "Сервер не смог выполнить запрос", data?.error?.code ?? data?.code ?? "error", r.status);
}

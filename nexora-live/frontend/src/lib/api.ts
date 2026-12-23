export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields: Record<string, string> = {}) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "offline", "Нет связи с сервером");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? "http", e?.message ?? `Ошибка сервера (${res.status})`, e?.fields);
  }
  return data as T;
}

export const api = {
  get: <T,>(p: string) => request<T>("GET", p),
  post: <T = { ok: true }>(p: string, body: unknown = {}) => request<T>("POST", p, body),
  put: <T = { ok: true }>(p: string, body: unknown = {}) => request<T>("PUT", p, body),
  patch: <T = { ok: true }>(p: string, body: unknown = {}) => request<T>("PATCH", p, body),
  del: <T = { ok: true }>(p: string) => request<T>("DELETE", p),
};

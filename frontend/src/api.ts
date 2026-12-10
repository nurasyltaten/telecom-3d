const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function api<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError('Backend серверіне қосылу мүмкін болмады. Сервердің іске қосылғанын тексеріңіз.', 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new CustomEvent('telecom:unauthorized'));
    const detail = data.detail;
    throw new ApiError(typeof detail === 'string' ? detail : 'Сұранымды орындау мүмкін болмады', response.status);
  }
  return data as T;
}

export const money = (value: number | null | undefined) => `${new Intl.NumberFormat('kk-KZ').format(value || 0)} ₸`;
export const compactMoney = (value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)} млн` : value >= 1000 ? `${(value / 1000).toFixed(1)} мың` : `${value}`;
export const dateShort = (value: string) => {
  if (!value) return '—';
  const d = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('kk-KZ', { day: '2-digit', month: 'short', year: 'numeric' });
};
export const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

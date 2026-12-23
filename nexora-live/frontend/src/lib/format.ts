const whole = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Money is stored in tiyn; tiyn are shown only when present. */
export const money = (minor: number) => `${minor % 100 ? exact.format(minor / 100) : whole.format(minor / 100)}\u00a0₸`;
export const count = (n: number) => whole.format(n);

export function shortMoney(minor: number): string {
  const t = minor / 100;
  if (t >= 1e6) return `${trim(t / 1e6)}\u00a0млн`;
  if (t >= 1e3) return `${trim(t / 1e3)}\u00a0тыс`;
  return whole.format(t);
}
const trim = (n: number) => n.toFixed(n < 10 ? 1 : 0).replace(/\.0$/, "").replace(".", ",");

/** "1 500,50" → 150050; null when it is not a valid positive sum. */
export function parseTenge(input: string): number | null {
  const s = input.replace(/[\s\u00a0₸]/g, "").replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const minor = Math.round(Number(s) * 100);
  return minor > 0 ? minor : null;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  const w = a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
  return `${count(n)}\u00a0${w}`;
}

let zone: string | undefined;
export const setZone = (z?: string) => { zone = z; };
const fmt = (o: Intl.DateTimeFormatOptions) => (iso: string) => new Intl.DateTimeFormat("ru-RU", { ...o, timeZone: zone }).format(new Date(iso));
export const time = (iso: string) => fmt({ hour: "2-digit", minute: "2-digit" })(iso);
export const dateTime = (iso: string) => fmt({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })(iso);
export const dayMonth = (d: string) => new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export function ago(iso: string, now = Date.now()): string {
  const m = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "только что";
  if (m < 60) return `${m} мин назад`;
  if (m < 1440) return `${Math.floor(m / 60)} ч назад`;
  return dateTime(iso);
}

export function duration(from: string, to: string | null, now = Date.now()): string {
  const m = Math.max(0, Math.floor(((to ? new Date(to).getTime() : now) - new Date(from).getTime()) / 60_000));
  return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`;
}

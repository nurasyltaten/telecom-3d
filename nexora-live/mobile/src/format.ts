const group = (n: number) => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
/** Money arrives in tiyn. */
export const money = (minor: number) => `${group(minor / 100)}${minor % 100 ? `,${String(minor % 100).padStart(2, "0")}` : ""}\u00a0₸`;
export function parseTenge(input: string): number | null {
  const s = input.replace(/[\s\u00a0₸]/g, "").replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100) || null;
}
export function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 100, b = a % 10;
  return `${group(n)}\u00a0${a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many}`;
}
const two = (n: number) => String(n).padStart(2, "0");
export const clock = (iso: string) => { const d = new Date(iso); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
export function when(iso: string): string {
  const m = Math.floor((Date.now() - Date.parse(iso)) / 60_000), d = new Date(iso);
  return m < 1 ? "только что" : m < 60 ? `${m} мин назад` : m < 1440 ? clock(iso) : `${two(d.getDate())}.${two(d.getMonth() + 1)} ${clock(iso)}`;
}
export function lasts(from: string): string {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(from)) / 60_000));
  return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`;
}

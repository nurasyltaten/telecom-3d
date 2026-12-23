/** Present only inside the Windows app; see desktop/preload.cjs. */
export interface DesktopBridge { name: string; version: string; platform: string; status: (s: { paused: boolean; connected: boolean; live: boolean }) => void; onCommand: (f: (kind: "pause" | "resume") => void) => void; changeServer: () => void }
export const desktop = (window as unknown as { nexoraDesktop?: DesktopBridge }).nexoraDesktop;
export const deviceInfo = () => desktop ? { kind: "desktop", name: desktop.name, platform: desktop.platform } : undefined;

/** crypto.randomUUID is missing on plain http in a home network; this is not. */
export const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

const NOTIFY = "nexora.notify";
export const notifyOn = () => localStorage.getItem(NOTIFY) === "1" && "Notification" in window && Notification.permission === "granted";
export async function setNotify(on: boolean): Promise<boolean> {
  if (on && (!("Notification" in window) || (await Notification.requestPermission()) !== "granted")) return false;
  localStorage.setItem(NOTIFY, on ? "1" : "0");
  return true;
}
export function notify(title: string, body: string) {
  // Only when the window is not in front: otherwise the toast is enough.
  if (notifyOn() && !document.hasFocus()) new Notification(title, { body, icon: "/favicon.svg" });
}

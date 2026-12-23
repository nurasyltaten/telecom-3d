import type { AirDonation, AlertSettings, AlertStyle, AlertTier, Sound } from "../lib/types";

export interface Alert { key: string; donation: Pick<AirDonation, "donor_name" | "message" | "amount_minor">; style: AlertStyle; sound: Sound; duration_ms: number; intensity: number; volume: number }

/** The highest tier whose threshold the sum reaches. Tiers arrive sorted. */
export function tierFor(amount: number, tiers: AlertTier[]): { tier: AlertTier; intensity: number } {
  let i = 0;
  tiers.forEach((t, n) => { if (amount >= t.min_amount_minor) i = n; });
  return { tier: tiers[i], intensity: tiers.length > 1 ? 0.6 + (i / (tiers.length - 1)) * 0.9 : 1 };
}

export function toAlert(d: AirDonation, s: AlertSettings, key = d.id): Alert {
  const { tier, intensity } = tierFor(d.amount_minor, s.tiers);
  return { key, donation: d, style: tier.style, sound: tier.sound, duration_ms: tier.duration_ms, intensity, volume: s.volume };
}

/** Remembers which donations this page has shown, so a reconnect can fill the gap
 *  without repeating anything or replaying history from before the page opened. */
export class SeenDonations {
  private seen = new Set<string>();
  private since: string | null = null;

  begin(serverTime: string, recent: AirDonation[]) {
    if (this.since !== null) return;
    this.since = serverTime;
    recent.forEach((d) => this.seen.add(d.id));
  }
  /** True the first time a donation is offered. */
  take(d: AirDonation): boolean {
    if (this.seen.has(d.id)) return false;
    this.seen.add(d.id);
    return true;
  }
  missed(recent: AirDonation[]): AirDonation[] {
    if (this.since === null) return [];
    // By air time, not payment time: an alert may have waited for a pause or a review.
    const at = (d: AirDonation) => Date.parse(d.aired_at ?? d.confirmed_at);
    return recent.filter((d) => at(d) >= Date.parse(this.since!) && this.take(d)).sort((a, b) => at(a) - at(b) || Date.parse(a.confirmed_at) - Date.parse(b.confirmed_at));
  }
}

export const STYLE_NAMES: Record<AlertStyle, string> = {
  neon: "Neon Pulse", cyber: "Cyber Explosion", royal: "Golden Royal", portal: "Space Portal", minimal: "Minimal Premium",
};
export const SOUND_NAMES: Record<Sound, string> = {
  none: "Без звука", chime: "Колокольчик", pulse: "Неоновый импульс", warp: "Портал", impact: "Удар", fanfare: "Фанфары",
};
export const STYLE_SOUND: Record<AlertStyle, Sound> = { neon: "pulse", cyber: "impact", royal: "fanfare", portal: "warp", minimal: "chime" };

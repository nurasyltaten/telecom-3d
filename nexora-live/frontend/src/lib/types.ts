export type AlertStyle = "neon" | "cyber" | "royal" | "portal" | "minimal";
export type Sound = "none" | "pulse" | "impact" | "fanfare" | "warp" | "chime";
export type Period = "stream" | "day" | "week" | "all";

export interface AlertTier { min_amount_minor: number; style: AlertStyle; sound: Sound; duration_ms: number }
export interface AlertSettings { enabled: boolean; volume: number; tiers: AlertTier[] }
export interface Settings {
  timezone: string;
  donations: {
    enabled: boolean; min_amount_minor: number; quick_amounts_minor: number[]; kaspi_link: string;
    instructions: string; intent_ttl_hours: number; hold_auto_alerts: boolean; blocked_words: string[];
  };
  alerts: AlertSettings;
  music: {
    enabled: boolean; auto_approve: boolean; auto_advance: boolean; max_active_per_viewer: number;
    max_queue: number; max_track_seconds: number; volume: number; paused: boolean;
    from_donations: boolean; min_donation_minor: number;
  };
}
export interface Channel { id: string; slug: string; name: string; settings: Settings }
export interface Me { email: string; operator_confirmed_at: string | null; device: { id: string; kind: DeviceKind; name: string }; channel: Channel }

export interface AirDonation { id: string; donor_name: string; message: string; amount_minor: number; confirmed_at: string; aired_at: string | null }
export type DonationStatus = "pending" | "confirmed" | "rejected" | "reversed" | "expired";
export interface Donation extends Omit<AirDonation, "confirmed_at" | "aired_at"> {
  code: string; anonymous: boolean; music_url: string | null; status: DonationStatus; provider: string | null; external_id: string | null;
  alert_held: boolean; alert_paused: boolean; created_at: string; confirmed_at: string | null;
}
export interface Leader { rank: number; key?: string; name: string; total_minor: number; count?: number; change?: number | null }
export interface Goal {
  id: string; title: string; target_minor: number; offset_minor: number; current_minor: number; percent: number;
  featured: boolean; started_at: string; completed_at: string | null; archived_at: string | null;
}
export interface Track {
  id: string; source: "youtube" | "soundcloud"; external_id: string; url: string; title: string; artist: string;
  cover_url: string | null; requested_by: string; status: string; created_at: string; started_at: string | null;
  ended_at: string | null; mine: boolean;
}
export interface MusicState {
  playing: Track | null; queue: Track[]; enabled: boolean; paused: boolean; system_paused: boolean; volume: number; max_track_seconds: number;
}
export interface Totals { total_minor: number; donations: number; donors: number }
export interface StreamRow extends Totals { id: string; title: string; started_at: string; ended_at: string | null }
export interface Overview {
  all: Totals; stream: Totals | null; live: { id: string; title: string; started_at: string } | null;
  top: { period: Period; items: Leader[] }; recent: AirDonation[]; pending_donations: number; goal: Goal | null;
  music: { playing: Track | null; queue: Track[]; queued: number; pending: number; paused: boolean };
  activity: { at: string; total_minor: number; count: number }[]; streams: StreamRow[];
}
export interface Report {
  days: number; totals: Totals; previous: Totals; largest_minor: number; average_minor: number;
  daily: { date: string; total_minor: number; count: number }[]; by_hour: number[]; streams: StreamRow[];
}

export type Font = "onest" | "unbounded" | "jetbrains" | "playfair" | "rubik";
export type ElementType = "alerts" | "leaderboard" | "music_player" | "music_queue" | "goal" | "recent";
export interface ElementStyle {
  font: Font; text: string; accent: string; background: string; background_opacity: number; opacity: number;
  radius: number; scale: number;
}
export interface SceneElement {
  id: string; type: ElementType; x: number; y: number; w: number; h: number; style: ElementStyle;
  props: { title: string; period: Period; limit: 1 | 3 | 5 | 10 | 50; goal_id: string | null; show_amounts: boolean };
}
export interface SceneBody { name: string; width: number; height: number; elements: SceneElement[] }
export interface Preset extends SceneBody { id: string }
export interface Scene extends Preset { token: string; enabled: boolean; connected: number }
export interface Snapshot {
  scene: Preset; paused: boolean; server_time: string; alerts: AlertSettings; leaderboards: Record<string, Leader[]>;
  goals: Goal[]; music: MusicState | null; recent: AirDonation[]; live: boolean;
}
export interface PublicChannel {
  name: string; slug: string; live: string | null;
  donations: { enabled: boolean; min_amount_minor: number; quick_amounts_minor: number[]; kaspi_link: string; instructions: string; ttl_hours: number };
  leaderboard: { period: Period; items: Leader[] };
  goals: Pick<Goal, "id" | "title" | "target_minor" | "current_minor" | "percent">[];
  music: MusicState; my_requests: Track[]; music_limit: number;
}
export interface Intent { id: string; code: string; amount_minor: number; status: DonationStatus; donor_name: string }
export interface Paged<T> { items: T[]; total: number }

export type DeviceKind = "browser" | "desktop" | "mobile";
export interface Device {
  id: string; kind: DeviceKind; name: string; platform: string; online: boolean; seen_at: string | null; created_at: string;
  current: boolean; monitor: { listening: boolean; seen_at: string | null } | null;
}
export interface Command {
  id: string; client_id: string; kind: string; args: Record<string, any>; device_id: string; device_name: string; device_kind: DeviceKind;
  ok: boolean; error: string | null; created_at: string; acked_by: string | null; ack_ms: number | null;
}
export interface Signal {
  id: string; sender_name: string | null; amount_minor: number; music_url: string | null; posted_at: string; device_name: string;
  status: "unverified" | "confirmed" | "dismissed"; donation_id: string | null; matches: { id: string; code: string; donor_name: string }[];
}
export interface ControlState {
  control: { paused: boolean; revision: number; changed_at: string; changed_by: string; waiting_alerts: number };
  signals: Paged<Signal>;
}

import type { ReactNode } from "react";
import type { SceneElement, Snapshot, Track } from "../lib/types";
import { GoalWidget, Leaderboard, MusicPlayer, MusicQueue, Recent } from "./widgets";

type Data = Pick<Snapshot, "leaderboards" | "goals" | "music" | "recent">;

/** One element of a scene. The editor and the live overlay both draw through this. */
export function ElementView({ el, data, alerts, screen, celebrate = null }: { el: SceneElement; data: Data; alerts: ReactNode; screen: (t: Track) => ReactNode; celebrate?: string | null }) {
  switch (el.type) {
    case "alerts": return <>{alerts}</>;
    case "leaderboard": return <Leaderboard el={el} rows={data.leaderboards[el.id] ?? []} />;
    case "goal": return <GoalWidget el={el} goals={data.goals} celebrate={celebrate} />;
    case "recent": return <Recent el={el} donation={data.recent[0]} />;
    case "music_queue": return <MusicQueue el={el} music={data.music} />;
    case "music_player": return <MusicPlayer el={el} music={data.music} screen={screen} />;
  }
}

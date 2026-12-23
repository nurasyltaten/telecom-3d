import type { IconName } from "./ui";
export type Tab = "home" | "donations" | "music" | "top" | "more";
export const TABS: [Tab, string, IconName][] = [["home", "Пульт", "sliders"], ["donations", "Донаты", "heart"], ["music", "Музыка", "music"], ["top", "ТОП-10", "award"], ["more", "Ещё", "menu"]];

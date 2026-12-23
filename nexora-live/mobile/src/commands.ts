import type { Command } from "../../frontend/src/lib/types";
import { money } from "./format";

const LABEL: Record<string, string | ((a: Record<string, any>) => string)> = {
  pause: "Пауза", resume: "Продолжить", stream_start: (a) => `Начать эфир «${a.title}»`, stream_stop: "Завершить эфир",
  alerts_volume: (a) => `Громкость алертов ${a.volume}%`, alerts_enabled: (a) => (a.enabled ? "Включить алерты" : "Выключить алерты"), alert_skip: "Убрать алерт с экрана",
  music_next: "Следующий трек", music_pause: (a) => (a.paused ? "Музыка на паузу" : "Продолжить музыку"), music_volume: (a) => `Громкость музыки ${a.volume}%`,
  music_approve: "Одобрить трек", music_reject: "Отклонить трек", music_remove: "Убрать трек из очереди",
  overlay_enabled: (a) => (a.enabled ? "Показать оверлей" : "Скрыть оверлей"), goal_save: (a) => `Цель «${a.title}», ${money(a.target_minor)}`, goal_feature: "Сделать цель главной",
  donation_add: (a) => `Добавить донат, ${money(a.amount_minor)}`, donation_confirm: "Подтвердить донат", donation_reject: "Отклонить заявку", signal_confirm: "Подтвердить поступление", signal_dismiss: "Скрыть уведомление Kaspi",
};
export const commandLabel = (c: Pick<Command, "kind" | "args">) => { const l = LABEL[c.kind] ?? c.kind; return typeof l === "function" ? l(c.args) : l; };

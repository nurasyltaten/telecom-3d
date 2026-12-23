import { useState } from "react";
import { api } from "../lib/api";
import { dateTime } from "../lib/format";
import { Button, Note, Panel } from "../ui";
import { useAction, useMe } from "./live";

/** Money features stay off until the owner declares the right to accept payments. */
export function Operator({ onlyMissing }: { onlyMissing?: boolean }) {
  const at = useMe().data!.operator_confirmed_at, [yes, setYes] = useState(false);
  const save = useAction(() => api.post("/channel/operator"), { done: "Приём донатов включён", refresh: ["me", "control"] });
  if (at) return onlyMissing ? null : <Note>Вы подтвердили право принимать платежи {dateTime(at)}.</Note>;
  return (
    <Panel title="Кто принимает деньги">
      <p className="text-[15px] text-muted">Донаты нельзя принять или подтвердить, пока владелец канала не заявит о своём праве принимать платежи.</p>
      <label className="mt-4 flex items-start gap-3 text-[15px]"><input type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} className="mt-1 h-[18px] w-[18px] shrink-0 accent-[#c8ff4d]" /><span>Мне исполнилось 18 лет. Счёт для донатов оформлен на меня или мою компанию, и я вправе принимать на него эти платежи.</span></label>
      <Button className="mt-4" variant="primary" disabled={!yes} busy={save.isPending} onClick={() => save.mutate()}>Включить приём донатов</Button>
    </Panel>
  );
}

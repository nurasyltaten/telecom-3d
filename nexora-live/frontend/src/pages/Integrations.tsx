import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAction } from "../app/live";
import { api } from "../lib/api";
import { ago } from "../lib/format";
import { Badge, Button, CopyButton, Load, Modal, Note, PageHead, Panel, Text, Toggle, useConfirm } from "../ui";

interface Data { kaspi_pay: { enabled: boolean; has_key: boolean; allowed_ips: string[]; last_seen_at: string | null }; overlays_connected: number }
const Row = ({ name, badge, children }: { name: string; badge: ReactNode; children: ReactNode }) => (
  <li className="grid gap-x-6 gap-y-1.5 py-4 sm:grid-cols-[210px_150px_1fr]"><span className="font-medium">{name}</span><span>{badge}</span><span className="text-[14.5px] text-muted">{children}</span></li>
);

export default function Integrations() {
  const q = useQuery({ queryKey: ["integrations"], queryFn: () => api.get<Data>("/integrations"), refetchInterval: 60_000 });
  return (
    <>
      <PageHead title="Интеграции" note="Здесь показано, что подключено на самом деле и чего официально подключить нельзя." />
      <Load q={q}>{(d) => (
        <div className="space-y-5">
          <Panel title="Приём донатов">
            <ul className="divide-y divide-white/[.06]">
              <Row name="Kaspi Monitor" badge={<Badge tone="info">Только подсказка</Badge>}>Android-телефон замечает уведомления Kaspi и присылает их на ручную проверку. Сам по себе он деньги не зачисляет. <Link className="text-lime" to="/app/devices">Статус</Link></Row>
              <Row name="Kaspi Gold, вручную" badge={<Badge tone="ok">Работает</Badge>}>Зритель переводит с кодом заявки, вы сверяете поступление в своём Kaspi и подтверждаете. У переводов между людьми нет официального API, поэтому автоматически проверить их нельзя.</Row>
            </ul>
            <Kaspi k={d.kaspi_pay} />
          </Panel>
          <Panel title="Эфир"><ul className="divide-y divide-white/[.06]">
            <Row name="OBS Studio" badge={d.overlays_connected ? <Badge tone="ok">Открыто сцен: {d.overlays_connected}</Badge> : <Badge>Сцены не открыты</Badge>}>Добавьте «Браузер» и вставьте ссылку сцены. <Link className="text-lime" to="/app/overlays">Ссылки сцен</Link></Row>
            <Row name="TikTok LIVE Studio" badge={<Badge tone="info">Через ссылку</Badge>}>Добавьте источник «Ссылка» (Link), если он есть в вашей версии. Прозрачность фона зависит от программы: проверьте до эфира. Если фон чёрный, выводите сцену через OBS и виртуальную камеру.</Row>
            <Row name="События TikTok LIVE" badge={<Badge>Недоступно</Badge>}>Подарки, лайки и чат эфира. У TikTok нет открытого официального API для них, а неофициальные клиенты нарушают правила и рискуют аккаунтом.</Row>
          </ul></Panel>
          <Panel title="Музыка"><ul className="divide-y divide-white/[.06]">
            <Row name="YouTube" badge={<Badge tone="ok">Встроено</Badge>}>Официальный IFrame Player. Видео должно оставаться видимым в кадре.</Row>
            <Row name="SoundCloud" badge={<Badge tone="ok">Встроено</Badge>}>Официальный виджет SoundCloud.</Row>
            <Row name="Spotify, Apple Music" badge={<Badge>Не поддерживается</Badge>}>Сервисы защищают музыку DRM и не разрешают воспроизводить её в публичном эфире.</Row>
          </ul><div className="mt-3"><Note tone="warn">Официальный плеер не даёт прав на трансляцию музыки. TikTok может заглушить эфир с защищённым треком, поэтому выбирайте музыку с разрешением на использование.</Note></div></Panel>
        </div>)}</Load>
    </>
  );
}

function Kaspi({ k }: { k: Data["kaspi_pay"] }) {
  const [ips, setIps] = useState(k.allowed_ips.join(", ")), [url, setUrl] = useState(""), confirm = useConfirm();
  useEffect(() => setIps(k.allowed_ips.join(", ")), [k.allowed_ips.join()]);
  const refresh = ["integrations"], list = ips.split(/[\s,;]+/).filter(Boolean);
  const save = useAction((enabled: boolean) => api.put("/integrations/kaspi-pay", { enabled, allowed_ips: list }), { done: "Настройки Kaspi Pay сохранены", refresh });
  const key = useAction(() => api.post<{ path: string }>("/integrations/kaspi-pay/key"), { refresh, onDone: (r) => setUrl(location.origin + r.path) });
  const status = !k.enabled ? <Badge>Выключено</Badge> : k.last_seen_at ? <Badge tone="ok">Запрос {ago(k.last_seen_at)}</Badge> : <Badge tone="warn">Ждём первый запрос</Badge>;
  return (
    <div className="mt-2 rounded-2xl border border-white/10 bg-white/[.02] p-5">
      <div className="flex flex-wrap items-center gap-3"><h3 className="font-semibold">Kaspi Pay, автоматически</h3>{status}</div>
      <p className="mt-2 max-w-[75ch] text-[14.5px] text-muted">Официальный партнёрский протокол check/pay: Kaspi сам сообщает о каждом платеже. Нужен договор с Kaspi Pay для ИП или ТОО. Код заявки зрителя становится лицевым счётом. С реальными серверами Kaspi адаптер ещё не проверялся, начните с маленького платежа.</p>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <Text label="IP-адреса Kaspi" value={ips} onChange={(e) => setIps(e.target.value)} hint="Запросы с других адресов отклоняются. Уточните список у менеджера Kaspi." />
          <Button size="sm" busy={save.isPending} disabled={!list.length || list.join() === k.allowed_ips.join()} onClick={() => save.mutate(k.enabled)}>Сохранить адреса</Button>
        </div>
        <div className="space-y-4">
          <div><div className="mb-1.5 text-[14px] font-medium">Секретный адрес для Kaspi</div><Button busy={key.isPending} onClick={async () => { if (!k.has_key || await confirm({ title: "Создать новый адрес?", text: "Старый перестанет работать сразу. Новый нужно передать в Kaspi.", action: "Создать новый", danger: true })) key.mutate(); }}>{k.has_key ? "Заменить адрес" : "Создать адрес"}</Button></div>
          <Toggle label="Принимать платежи" hint={k.has_key ? undefined : "Сначала создайте адрес"} checked={k.enabled} disabled={!k.has_key || save.isPending} onChange={(v) => save.mutate(v)} />
        </div>
      </div>
      <Modal open={!!url} onClose={() => setUrl("")} title="Адрес для Kaspi" wide>
        <Note tone="warn">Сохраните его сейчас: мы храним только хеш и больше не покажем адрес. Передайте его менеджеру Kaspi и никому другому.</Note>
        <code className="my-4 block break-all rounded-xl bg-bg p-4 font-mono text-[14px]">{url}</code><CopyButton value={url} variant="primary" />
      </Modal>
    </div>
  );
}

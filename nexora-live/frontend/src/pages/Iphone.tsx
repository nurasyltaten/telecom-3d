import { useState } from "react";
import { Logo } from "../app/Shell";
import { Badge, Button, CopyButton, Note, Panel } from "../ui";

const Steps = ({ children }: { children: React.ReactNode }) => <ol className="list-decimal space-y-2.5 pl-5 text-[15.5px]">{children}</ol>;

/** Opened on the iPhone from the QR code: the address for Apple's Shortcuts and how to use it. */
export default function Iphone() {
  const key = /^[\w-]{20,64}$/.test(location.hash.slice(1)) ? location.hash.slice(1) : "", url = `${location.origin}/api/integrations/iphone/${key}`;
  const [state, setState] = useState<"" | "busy" | "ok" | "bad">("");
  const check = async () => { setState("busy"); try { setState((await fetch(url)).ok ? "ok" : "bad"); } catch { setState("bad"); } };
  if (!key) return <div className="mx-auto max-w-[460px] space-y-5 p-6"><Logo /><Note tone="warn">В ссылке нет кода. Отсканируйте QR на компьютере: раздел «Устройства».</Note></div>;
  return (
    <div className="mx-auto max-w-[460px] space-y-5 p-5 pb-16">
      <Logo />
      <h1 className="font-display text-[26px] font-semibold leading-tight">Kaspi с iPhone</h1>
      <Panel title="1. Скопируйте адрес">
        <code className="mb-4 block select-all break-all rounded-xl bg-bg p-3 font-mono text-[13.5px]">{url}</code>
        <div className="flex flex-wrap items-center gap-2"><CopyButton value={url} variant="primary" label="Скопировать адрес" /><Button busy={state === "busy"} onClick={() => void check()}>Проверить связь</Button>{state === "ok" && <Badge tone="ok">Связь есть</Badge>}{state === "bad" && <Badge tone="bad">Не отвечает</Badge>}</div>
        <p className="mt-3 text-[14px] text-muted">Адрес секретный. Никому его не отправляйте.</p>
      </Panel>
      <Panel title="2. Создайте автоматизацию (iOS 27)">
        <Steps>
          <li>Откройте приложение Apple <b>«Быстрые команды»</b>, вкладка <b>«Автоматизация»</b>, нажмите <b>+</b>.</li>
          <li>Выберите <b>«Уведомление»</b> (Notification), в поле приложения укажите <b>Kaspi.kz</b>. Фильтры не добавляйте.</li>
          <li>Добавьте действие <b>«Получить содержимое URL»</b> и вставьте скопированный адрес.</li>
          <li>Раскройте действие. Метод: <b>POST</b>. Тело запроса: <b>JSON</b>.</li>
          <li>Добавьте поле «Текст» с ключом <b>title</b>. Значение: переменная <b>«Ввод быстрой команды»</b>, в ней выберите <b>Title</b> (заголовок).</li>
          <li>Так же добавьте поле <b>body</b> и выберите <b>Body</b> (текст уведомления).</li>
          <li>Если есть выбор, поставьте запуск <b>сразу, без подтверждения</b>. Нажмите <b>«Готово»</b>.</li>
        </Steps>
        <p className="mt-4 text-[14.5px] text-muted">В Настройках → Уведомления → Kaspi.kz разрешите уведомления. Если iPhone спросит про доступ к локальной сети, разрешите.</p>
      </Panel>
      <details className="rounded-2xl border border-white/10 p-5"><summary className="cursor-pointer font-medium">Нет пункта «Уведомление»? Способ для старых iOS</summary>
        <div className="mt-4"><Steps>
          <li>В «Быстрых командах» создайте новую команду из трёх действий: <b>«Сделать снимок экрана»</b>, <b>«Извлечь текст из изображения»</b>, <b>«Получить содержимое URL»</b>.</li>
          <li>В последнем: вставьте адрес, метод <b>POST</b>, тело <b>JSON</b>, поле <b>text</b> со значением <b>«Текст из изображения»</b>.</li>
          <li>Настройки → Универсальный доступ → Касание → <b>«Касание задней панели»</b> → «Двойное касание» → выберите эту команду.</li>
          <li>Когда придёт перевод и уведомление видно на экране, дважды постучите по задней стороне iPhone.</li>
        </Steps></div>
      </details>
    </div>
  );
}

import { Smartphone } from "lucide-react";
import { Logo } from "../app/Shell";
import { Note } from "../ui";

/** Opened when the QR code is scanned with the phone's ordinary camera. */
export default function Pair() {
  const secret = /^[\w-]{20,64}$/.test(location.hash.slice(1)) ? location.hash.slice(1) : "";
  const link = `nexora://pair?server=${encodeURIComponent(location.origin)}&code=${secret}`;
  return (
    <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center gap-5 p-6">
      <Logo />
      <h1 className="font-display text-[26px] font-semibold leading-tight">Подключение телефона</h1>
      {secret ? <>
        <p className="text-muted">Пульт откроется прямо в браузере. Затем сверьте 4 цифры и подтвердите подключение на компьютере.</p>
        <a href={`/remote/#${secret}`} className="flex h-13 items-center justify-center gap-2 rounded-[11px] bg-lime font-semibold text-bg"><Smartphone size={18} />Открыть пульт</a>
        <p className="text-center text-[15px] text-muted">Приложение уже установлено? <a href={link} className="font-medium text-lime">Открыть в приложении</a></p>
      </> : <Note tone="warn">В ссылке нет кода. Отсканируйте QR с компьютера ещё раз: раздел «Устройства».</Note>}
    </div>
  );
}

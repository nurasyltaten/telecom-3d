import { useId, useState } from "react";
import { shortMoney } from "../lib/format";
import { useSize } from "./useSize";

export interface Bar { key: string; label: string; value: number; tip: string; sub?: string }

const nice = (v: number) => {
  if (v <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
};

/** Single-series column chart: one hue, hover/keyboard tooltip, table for screen readers. */
export function BarChart({ data, title, height = 190, every = 1 }: { data: Bar[]; title: string; height?: number; every?: number }) {
  const [hot, setHot] = useState<number | null>(null);
  const tip = useId(), [axis, { w }] = useSize<HTMLDivElement>();
  // Drop labels until they no longer touch.
  let step = every;
  while (w && (step * (w - 56)) / data.length < 52 && step < data.length) step += every;
  const max = nice(Math.max(...data.map((d) => d.value))) || 100_000;
  const sel = hot === null ? null : data[hot];
  const move = (d: number) => setHot((h) => Math.min(data.length - 1, Math.max(0, (h ?? data.length - 1) + d)));
  return (
    <figure className="m-0">
      <div className="relative select-none pl-14" style={{ height }}>
        {[1, 0.5, 0].map((f) => (
          <div key={f} className="absolute left-0 right-0 flex items-center" style={{ bottom: `${f * 100}%`, transform: "translateY(50%)" }}>
            <span className="num w-14 pr-2 text-right text-[12.5px] text-faint">{shortMoney(max * f)}</span>
            <span className="h-px flex-1 bg-white/[.07]" />
          </div>
        ))}
        <div role="img" aria-label={`${title}. Стрелки — перемещение по столбцам.`} aria-describedby={sel ? tip : undefined} tabIndex={0} className="relative flex h-full items-end rounded-md"
          onPointerLeave={() => setHot(null)} onBlur={() => setHot(null)} onFocus={() => setHot((h) => h ?? data.length - 1)}
          onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); } if (e.key === "ArrowRight") { e.preventDefault(); move(1); } }}>
          {data.map((d, i) => (
            <div key={d.key} onPointerEnter={() => setHot(i)} onPointerDown={() => setHot(i)} className="flex h-full flex-1 items-end justify-center px-px">
              <div className="w-full max-w-[26px] rounded-t-[4px] transition-[height,opacity] duration-500" style={{ height: d.value ? `max(3px, ${(d.value / max) * 100}%)` : 2, background: d.value ? "#7FA81E" : "#ffffff1a", opacity: hot === null || hot === i ? 1 : 0.45 }} />
            </div>
          ))}
          {sel && (
            <div id={tip} role="status" className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-white/12 bg-raised px-3 py-2 text-[13.5px] shadow-xl"
              style={{ left: `${((hot! + 0.5) / data.length) * 100}%`, transform: `translate(${hot! < data.length / 4 ? "-12%" : hot! > (data.length * 3) / 4 ? "-88%" : "-50%"}, 24px)` }}>
              <div className="num font-semibold">{sel.tip}</div>
              <div className="text-muted">{sel.label}{sel.sub && `, ${sel.sub}`}</div>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden ref={axis} className="mt-2 flex pl-14 text-[12.5px] text-faint">
        {data.map((d, i) => <span key={d.key} className="num relative h-4 flex-1"><span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{(data.length - 1 - i) % step === 0 ? d.label : ""}</span></span>)}
      </div>
      <div className="sr-only"><table><caption>{title}</caption><tbody>{data.map((d) => <tr key={d.key}><th scope="row">{d.label}</th><td>{d.tip}</td></tr>)}</tbody></table></div>
    </figure>
  );
}

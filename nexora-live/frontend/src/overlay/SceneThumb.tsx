import type { SceneBody } from "../lib/types";
import { useSize } from "../ui/useSize";
import { ElementView } from "./ElementView";
import { sampleData, TYPES } from "./model";

export const checker = { backgroundColor: "#0a0c0f", backgroundImage: "repeating-conic-gradient(#ffffff08 0 25%, transparent 0 50%)", backgroundSize: "24px 24px" };
export const Placeholder = ({ label, h }: { label: string; h: number }) => (
  <div style={{ width: "100%", height: "100%", minHeight: Math.min(200, h), display: "grid", placeItems: "center", border: "2px dashed #ffffff40", borderRadius: 20, color: "#ffffffb0", fontSize: Math.max(18, Math.min(40, h / 9)), textAlign: "center", boxSizing: "border-box" }}>{label}</div>
);

export function SceneThumb({ scene }: { scene: SceneBody }) {
  const [ref, box] = useSize<HTMLDivElement>(), data = sampleData(scene.elements);
  const k = Math.min((box.w - 32) / scene.width, (box.h - 32) / scene.height);
  return (
    <div aria-hidden inert className="relative h-[190px] w-full overflow-hidden" style={checker} ref={ref}>
      {k > 0 && <div style={{ position: "absolute", left: (box.w - scene.width * k) / 2, top: (box.h - scene.height * k) / 2, width: scene.width, height: scene.height, transform: `scale(${k})`, transformOrigin: "0 0", outline: "2px solid #ffffff1c", textAlign: "left" }}>
        {scene.elements.map((el) => <div key={el.id} style={{ position: "absolute", left: el.x, top: el.y, width: el.w, height: el.h, opacity: el.style.opacity }}><ElementView el={el} data={data} alerts={<Placeholder label={TYPES.alerts.name} h={el.h} />} screen={() => <Placeholder label="Видео" h={200} />} /></div>)}
      </div>}
    </div>
  );
}

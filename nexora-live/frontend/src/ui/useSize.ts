import { useLayoutEffect, useRef, useState } from "react";

/** Size of an element, kept up to date. State changes only when the size really does. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const r = new ResizeObserver(read);
    r.observe(el);
    return () => r.disconnect();
  }, []);
  return [ref, size] as const;
}

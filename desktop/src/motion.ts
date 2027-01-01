import { useLayoutEffect, useRef, useState, type RefObject } from "react";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Show the first word immediately, then spend at most one short interval on a batch.
// Never invent text, split surrogate pairs or make the user wait after a stop.
export function useStream(text: string, running: boolean) {
  const [length, setLength] = useState(0);
  const shown = useRef(0);
  useLayoutEffect(() => {
    if (!running || reduced() || document.hidden || text.length > 12000) {
      shown.current = text.length;
      setLength(text.length);
      return;
    }
    const start = performance.now(),
      from = shown.current,
      span = text.length - from;
    if (span <= 0) return;
    let frame = 0,
      lastPaint = -Infinity;
    function update(now: number) {
      if (now - lastPaint < 13 && now - start < 105) {
        frame = requestAnimationFrame(update);
        return;
      }
      lastPaint = now;
      const t = Math.min(1, Math.max(0, now - start) / 105);
      let i = from + Math.max(1, Math.round(span * t));
      if (from === 0) i = Math.max(i, Math.min(text.length, 8));
      if (i < text.length && /[\uD800-\uDBFF]/.test(text[i - 1])) i++;
      if (i !== shown.current) {
        shown.current = i;
        setLength(i);
      }
      if (i < text.length) frame = requestAnimationFrame(update);
    }
    update(start);
    return () => cancelAnimationFrame(frame);
  }, [text, running]);
  return running ? text.slice(0, length) : text;
}

export function useFollow(
  thread: RefObject<HTMLDivElement | null>,
  follow: RefObject<boolean>,
  active: boolean,
  key: string,
  onBehind: (b: boolean) => void,
) {
  useLayoutEffect(() => {
    const el = thread.current,
      turns = el?.querySelector(".turns");
    if (!el || !turns || !active) return;
    let frame = 0,
      previous = 0,
      own = -1;
    function step(now: number) {
      frame = 0;
      if (!el || !follow.current) return;
      const target = el.scrollHeight - el.clientHeight,
        delta = target - el.scrollTop;
      const dt = previous ? Math.max(1, now - previous) : 16;
      previous = now;
      el.scrollTop =
        delta < 3 || delta > el.clientHeight || reduced()
          ? target
          : el.scrollTop + Math.max(1, delta * (1 - Math.exp(-dt / 42)));
      own = el.scrollTop;
      if (el.scrollTop < target - 1) frame = requestAnimationFrame(step);
    }
    function schedule() {
      if (!frame && follow.current) {
        previous = 0;
        frame = requestAnimationFrame(step);
      }
    }
    function scroll() {
      if (!el || Math.abs(el.scrollTop - own) < 0.6) return;
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      onBehind(!follow.current);
      own = -1;
    }
    function wheel(e: WheelEvent) {
      if (e.deltaY < 0 && el && el.scrollTop > 0) {
        follow.current = false;
        own = -1;
        onBehind(true);
      }
    }
    const ro = new ResizeObserver(schedule);
    ro.observe(turns);
    ro.observe(el);
    el.addEventListener("scroll", scroll);
    el.addEventListener("wheel", wheel, { passive: true });
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("scroll", scroll);
    };
  }, [active, key, follow, thread, onBehind]);
}

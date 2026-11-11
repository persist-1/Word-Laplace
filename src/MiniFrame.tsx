import { useLayoutEffect, useRef, type ReactNode } from "react";
import size from "../shared/mini-window.json";

const corners = ["se", "nw", "ne", "sw"] as const;

export default function MiniFrame({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const frame = useRef(0);
  const desktop = window.desktop;

  useLayoutEffect(() => {
    if (!desktop) return;
    function fit() {
      if (!stage.current) return;
      stage.current.style.width = size.width + "px";
      stage.current.style.height = size.height + "px";
      stage.current.style.zoom = String(
        Math.min(innerWidth / size.width, innerHeight / size.height),
      );
    }
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      cancelAnimationFrame(frame.current);
      if (pointer.current !== null) void desktop.command("mini-resize-cancel");
    };
  }, [desktop]);

  function stop(id: number, commit: boolean) {
    if (pointer.current !== id) return;
    pointer.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    void desktop?.command(commit ? "mini-resize-end" : "mini-resize-cancel");
  }

  return (
    <div className="mini-frame">
      <div className="mini-stage" ref={stage}>
        {children}
      </div>
      {desktop &&
        corners.map((corner) => (
          <button
            key={corner}
            type="button"
            tabIndex={corner === "se" ? 0 : -1}
            className="mini-grip"
            data-corner={corner}
            aria-label="缩放小窗口"
            title="拖动缩放 · 方向键微调 · Home 恢复"
            onPointerDown={(event) => {
              if (event.button !== 0 || pointer.current !== null) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              pointer.current = event.pointerId;
              void desktop.command("mini-resize-start", corner);
            }}
            onPointerMove={(event) => {
              if (pointer.current !== event.pointerId || frame.current) return;
              frame.current = requestAnimationFrame(() => {
                frame.current = 0;
                void desktop.command("mini-resize-move");
              });
            }}
            onPointerUp={(event) => stop(event.pointerId, true)}
            onPointerCancel={(event) => stop(event.pointerId, false)}
            onLostPointerCapture={(event) => stop(event.pointerId, false)}
            onKeyDown={(event) => {
              const step = {
                ArrowUp: 1,
                ArrowRight: 1,
                ArrowDown: -1,
                ArrowLeft: -1,
                Home: 0,
              }[event.key];
              if (step === undefined) return;
              event.preventDefault();
              void desktop.command("mini-resize-step", step);
            }}
          />
        ))}
    </div>
  );
}

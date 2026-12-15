import { useId, useState } from "react";
import type { Word } from "./model";
import {
  accentError,
  accentLabel,
  pitchPattern,
  splitMora,
} from "./vocabulary/japanese-accent";
import { Icon } from "./ui";

function Contour({
  beats,
  accent,
  compact,
}: {
  beats: string[];
  accent: number;
  compact: boolean;
}) {
  const high = pitchPattern(beats.length, accent);
  const labels = [...beats, "助"];
  const step = beats.some((b) => b.length > 1) ? 32 : 23;
  const points = high.map((h, i) => [
    step * (i + 0.5),
    h ? 5 : compact ? 16 : 22,
  ]);
  return (
    <span className="pitch-contour">
      <span className="pitch-kind">
        {accent} · {accentLabel(beats.length, accent)}
      </span>
      <svg
        width={step * labels.length}
        height={compact ? 37 : 48}
        role="img"
        aria-label={labels
          .map(
            (b, i) => (b === "助" ? "后续助词" : b) + (high[i] ? "高" : "低"),
          )
          .join("，")}
      >
        <polyline points={points.map((p) => p.join(",")).join(" ")} />
        {points.map(([x, y], i) => (
          <g key={i} opacity={i === beats.length ? 0.65 : 1}>
            <circle cx={x} cy={y} r="3" />
            <text
              x={x}
              y={compact ? 32 : 42}
              textAnchor="middle"
              lang={i === beats.length ? "zh" : "ja"}
            >
              {labels[i]}
            </text>
          </g>
        ))}
      </svg>
    </span>
  );
}

export function PitchAccent({ word }: { word: Word }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const accents = word.ja?.pitchAccent;
  const reading = word.reading;
  if (
    word.language !== "ja" ||
    word.type === "script" ||
    !reading ||
    !accents ||
    accentError(reading, accents)
  )
    return null;
  const beats = splitMora(reading);
  return (
    <>
      <button
        type="button"
        className="pitch-trigger"
        popoverTarget={id}
        aria-label={`查看声调 ${reading} ${accents.join("、")}`}
        aria-expanded={open}
      >
        {accents.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </button>
      <span
        id={id}
        popover="auto"
        className="pitch-popup"
        role="group"
        aria-label="日语声调"
        onToggle={(e) => setOpen(e.currentTarget.matches(":popover-open"))}
      >
        <span className="pitch-heading">
          <span>{beats.length} 拍 · 末位为助词</span>
          <button
            type="button"
            popoverTarget={id}
            popoverTargetAction="hide"
            aria-label="关闭声调"
          >
            <Icon name="close" size={13} />
          </button>
        </span>
        {open &&
          accents.map((accent) => (
            <Contour
              key={accent}
              beats={beats}
              accent={accent}
              compact={accents.length > 2}
            />
          ))}
      </span>
    </>
  );
}

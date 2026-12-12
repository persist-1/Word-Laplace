import { useEffect, useRef, type CSSProperties } from "react";
import type { LearningMotion } from "./preferences";
import { Icon } from "./ui";

export const transitionDuration = 200;
export const answerDuration = 360;
export type AnswerResult = "correct" | "wrong" | "unknown";
const reducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export function enterWord(
  node: HTMLElement,
  kind: LearningMotion["transition"],
) {
  if (kind === "none" || reducedMotion()) return () => {};
  const animation = node.animate(
    [
      { opacity: 0, transform: kind === "drift" ? "translateY(6px)" : "none" },
      { opacity: 1, transform: "none" },
    ],
    { duration: transitionDuration, easing: "cubic-bezier(.2,.7,.3,1)" },
  );
  return () => animation.cancel();
}

export function AnswerEffect({
  kind,
  result,
}: {
  kind: LearningMotion["answer"];
  result: AnswerResult;
}) {
  return (
    <span
      className={`answer-effect effect-${kind}`}
      data-result={result}
      aria-hidden="true"
    >
      <span className="effect-halo" />
      <span className="effect-result-sign">
        {result === "correct" ? "✓" : result === "wrong" ? "×" : "?"}
      </span>
      {kind === "particles"
        ? Array.from({ length: 10 }, (_, i) => (
            <i
              key={i}
              style={
                {
                  "--dx": `${Math.cos((i * Math.PI) / 5) * 42}px`,
                  "--dy": `${Math.sin((i * Math.PI) / 5) * 22}px`,
                } as CSSProperties
              }
            />
          ))
        : null}
    </span>
  );
}

export function playAnswer(node: HTMLElement, kind: LearningMotion["answer"]) {
  if (kind === "none" || reducedMotion()) return () => {};
  const halo = node.querySelector<HTMLElement>(".effect-halo");
  const animations: Animation[] = [];
  if (halo)
    animations.push(
      halo.animate(
        [
          { opacity: 0, transform: "scale(.65)" },
          { opacity: 0.9, transform: "scale(1)", offset: 0.35 },
          { opacity: 0, transform: "scale(1.15)" },
        ],
        { duration: answerDuration, easing: "ease-out" },
      ),
    );
  node.querySelectorAll<HTMLElement>("i").forEach((particle) => {
    animations.push(
      particle.animate(
        [
          { opacity: 0, transform: "translate(0,0) scale(.3)" },
          { opacity: 1, offset: 0.15 },
          {
            opacity: 0,
            transform: `translate(${particle.style.getPropertyValue("--dx")},${particle.style.getPropertyValue("--dy")}) scale(.5)`,
          },
        ],
        { duration: answerDuration, easing: "cubic-bezier(.1,.7,.2,1)" },
      ),
    );
  });
  return () => animations.forEach((animation) => animation.cancel());
}

const transitions = [
  { id: "fade", name: "柔和渐变" },
  { id: "drift", name: "轻移渐入" },
  { id: "none", name: "关闭" },
] as const;
const answers = [
  { id: "glow", name: "灵光一现" },
  { id: "particles", name: "星屑散开" },
  { id: "none", name: "关闭" },
] as const;

function MotionOption({
  test,
  kind,
  id,
  name,
  selected,
  choose,
}: {
  test: boolean;
  kind: "transition" | "answer";
  id: LearningMotion["transition"] | LearningMotion["answer"];
  name: string;
  selected: boolean;
  choose: () => void;
}) {
  const preview = useRef<HTMLSpanElement>(null),
    repeating = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelAnimation = useRef<() => void>(() => {});
  function play() {
    const node = preview.current;
    if (!node) return;
    cancelAnimation.current();
    if (kind === "transition")
      cancelAnimation.current = enterWord(
        node,
        id as LearningMotion["transition"],
      );
    else {
      const cancellations = [
        ...node.querySelectorAll<HTMLElement>(".answer-effect"),
      ].map((effect) => playAnswer(effect, id as LearningMotion["answer"]));
      cancelAnimation.current = () =>
        cancellations.forEach((cancel) => cancel());
    }
    clearTimeout(timer.current);
    if (repeating.current && id !== "none" && !reducedMotion())
      timer.current = setTimeout(
        play,
        (kind === "transition" ? transitionDuration : answerDuration) + 700,
      );
  }
  function start() {
    if (repeating.current) return;
    repeating.current = true;
    play();
  }
  function stop() {
    repeating.current = false;
    clearTimeout(timer.current);
  }
  useEffect(() => {
    play();
    return () => {
      clearTimeout(timer.current);
      cancelAnimation.current();
    };
  }, []);
  return (
    <button
      className={`motion-option ${selected ? "selected" : ""}`}
      role="radio"
      aria-label={name}
      aria-checked={selected}
      tabIndex={selected ? 0 : -1}
      onPointerEnter={start}
      onPointerLeave={stop}
      onFocus={start}
      onBlur={(event) => {
        if (!event.currentTarget.matches(":hover")) stop();
      }}
      onClick={choose}
    >
      <span
        ref={preview}
        className={`motion-preview preview-${kind}`}
        aria-hidden="true"
      >
        {id === "none" ? (
          <span className="motion-off">—</span>
        ) : kind === "transition" ? (
          <>
            <b>serene</b>
            <small>宁静的</small>
          </>
        ) : (
          (test
            ? (["correct", "wrong", "unknown"] as const)
            : (["correct", "wrong"] as const)
          ).map((result, index) => (
            <span
              className="preview-answer-chip"
              key={result}
              data-result={result}
            >
              {["✓", "×", "?"][index]}
              <AnswerEffect
                kind={id as LearningMotion["answer"]}
                result={result}
              />
            </span>
          ))
        )}
      </span>
      <span className="motion-name">
        {name}
        {selected ? <Icon name="check" size={13} /> : <i />}
      </span>
    </button>
  );
}

export function MotionSettings({
  test,
  value,
  onChange,
}: {
  test: boolean;
  value: LearningMotion;
  onChange: (value: LearningMotion) => void;
}) {
  return (
    <div className="motion-settings">
      {(["transition", "answer"] as const).map((kind) => {
        const options = kind === "transition" ? transitions : answers;
        return (
          <section key={kind}>
            <h2>{kind === "transition" ? "单词切换动画" : "答题反馈动画"}</h2>
            <div
              className="motion-options"
              role="radiogroup"
              aria-label={
                kind === "transition" ? "单词切换动画" : "答题反馈动画"
              }
              onKeyDown={(event) => {
                const index = options.findIndex(
                  (item) => item.id === value[kind],
                );
                const next =
                  event.key === "ArrowRight" || event.key === "ArrowDown"
                    ? (index + 1) % 3
                    : event.key === "ArrowLeft" || event.key === "ArrowUp"
                      ? (index + 2) % 3
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? 2
                          : -1;
                if (next < 0) return;
                event.preventDefault();
                onChange({ ...value, [kind]: options[next].id });
                event.currentTarget
                  .querySelectorAll<HTMLButtonElement>("[role=radio]")
                  [next]?.focus();
              }}
            >
              {options.map((item) => (
                <MotionOption
                  key={item.id}
                  test={test}
                  kind={kind}
                  {...item}
                  selected={value[kind] === item.id}
                  choose={() => onChange({ ...value, [kind]: item.id })}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

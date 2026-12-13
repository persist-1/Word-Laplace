import { useRef, useState, type ReactNode, type RefObject } from "react";
import { clue } from "./vocabulary/language";
import type { Word } from "./model";
import { characters, fillSpelling } from "./quiz";
import { AnswerEffect, type AnswerResult } from "./learning-motion";
import type { LearningMotion } from "./preferences";

type Props = {
  word: Word;
  blanks: number[];
  test: boolean;
  mastery: ReactNode;
  progress: ReactNode;
  prompt: RefObject<HTMLDivElement | null>;
  answerBar: RefObject<HTMLDivElement | null>;
  result?: AnswerResult;
  motion: LearningMotion["answer"];
  answer: (choice: string, index: number) => void;
};

export default function Spelling({
  word,
  blanks,
  test,
  mastery,
  progress,
  prompt,
  answerBar,
  result,
  motion,
  answer,
}: Props) {
  const [value, setValue] = useState("");
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { answer: target, hint } = clue(word, "spelling");
  const typed = characters(
    word.language === "ja" ? value.normalize("NFKC") : value,
  );
  const complete = typed.length === blanks.length && !composing;
  const positions = new Map(blanks.map((position, i) => [position, i]));
  const overflow = !composing && typed.length > blanks.length;

  function submit() {
    if (!complete || result) return;
    answer(fillSpelling(target, blanks, typed.join("")), 0);
  }
  return (
    <>
      <div ref={prompt} className="mini-word-area is-quiz spelling-area">
        <div className="mini-word-row">
          <div className="mini-word-line">
            <h1 dir="auto" onClick={() => input.current?.focus()}>
              {characters(target).map((char, pos) => {
                const i = positions.get(pos);
                if (i === undefined) return char;
                return (
                  <span
                    key={pos}
                    className="spelling-slot"
                    data-active={i === typed.length}
                    data-filled={i < typed.length}
                  >
                    {typed[i] ?? "_"}
                  </span>
                );
              })}
            </h1>
          </div>
          {mastery}
        </div>
        <p className="mini-meaning">
          {hint ? hint + " · " : ""}
          {word.meaning}
        </p>
      </div>
      {progress}
      <div
        ref={answerBar}
        className="mini-answer-bar quiz-answers spelling-bar"
        aria-busy={Boolean(result)}
      >
        <div className="spelling-field" data-result={result}>
          <input
            ref={input}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            dir="auto"
            aria-label="补全拼写"
            aria-invalid={overflow}
            placeholder="按顺序填写空缺"
            value={value}
            readOnly={Boolean(result)}
            onChange={(e) => setValue(e.currentTarget.value)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={(e) => {
              setValue(e.currentTarget.value);
              setComposing(false);
            }}
            onKeyDown={(e) => {
              if (
                e.key !== "Enter" ||
                e.nativeEvent.isComposing ||
                e.keyCode === 229
              )
                return;
              e.preventDefault();
              if (!e.repeat) submit();
            }}
          />
          <span
            className={overflow ? "error-text" : "muted"}
            aria-live="polite"
          >
            {overflow
              ? "多填了 " + (typed.length - blanks.length) + " 个字"
              : typed.length + " / " + blanks.length}
          </span>
          {result && <AnswerEffect kind={motion} result={result} />}
        </div>
        {test && (
          <button
            className="button secondary"
            disabled={Boolean(result)}
            onClick={() => answer("不知道", 3)}
          >
            不知道
          </button>
        )}
        <button
          className="button primary"
          disabled={!complete || Boolean(result)}
          onClick={submit}
        >
          提交
        </button>
      </div>
    </>
  );
}

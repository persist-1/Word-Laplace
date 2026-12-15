import { PitchAccent } from "./PitchAccent";
import { rateWord, submitAnswer, markMastered, endTask } from "./state/tasks";
import { findScope } from "./state/catalog";
import { loadScope } from "./word-source";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  checkDirections,
  prepareQuestion,
  directionLabels,
  type Direction,
  type Word,
  type Answer,
  type Session,
} from "./model";
import {
  getState,
  offerQuizChoices,
  toggleWindowPin,
  update,
  useStore,
} from "./store";
import { Icon, IconButton, MasteryButton } from "./ui";
import {
  AnswerEffect,
  answerDuration,
  enterWord,
  playAnswer,
} from "./learning-motion";
import { clue, supportsDirection } from "./vocabulary/language";
import { buildChoicePool, offeredChoices } from "./quiz";
import Spelling from "./Spelling";

function nextDirection(session: Session): Direction {
  const cycle: Direction[] = [
    "foreign",
    "chinese",
    "spelling",
    "reading",
    "written",
  ];
  const index = cycle.indexOf(session.direction);
  return (
    [...cycle.slice(index + 1), ...cycle.slice(0, index + 1)].find((d) =>
      session.questions.every((q) => supportsDirection(q.word, d)),
    ) ?? "foreign"
  );
}

function LearningStages({ session }: { session: Session }) {
  const included = session.all.filter(
    (card) => !session.excluded?.includes(card.word.id),
  );
  const completed = new Set(session.completed);
  const active =
    session.phase === "learn"
      ? session.queue[0]?.kind === "review"
        ? 1
        : 0
      : 2;
  const checks = checkDirections(session.checks);
  const checkCount = included.reduce(
    (sum, { word }) =>
      sum + checks.filter((d) => supportsDirection(word, d)).length,
    0,
  );
  const stages = [
    ...(["new", "review"] as const).map((kind, i) => {
      const cards = included.filter((card) => card.kind === kind);
      return {
        name: i ? "旧词复习" : "学习新词",
        total: cards.length,
        passed: cards.filter((card) => completed.has(card.word.id)).length,
      };
    }),
    {
      name: "学习检验",
      total: checkCount,
      passed: checkCount - session.questions.length,
    },
  ];
  return (
    <ol className="mini-phase-strip" aria-label="学习阶段">
      {stages.map((stage, i) => {
        const done =
          Boolean(stage.total) &&
          stage.passed >= stage.total &&
          (i !== 2 || session.phase !== "learn");
        const passed =
          i === 2 && session.phase === "learn" ? 0 : Math.max(0, stage.passed);
        return (
          <li
            key={stage.name}
            aria-current={
              session.phase !== "done" && active === i ? "step" : undefined
            }
            data-state={
              !stage.total ? "skipped" : done ? "complete" : "pending"
            }
            aria-label={
              stage.name +
              (!stage.total
                ? "，本轮无此项"
                : "，已完成 " + passed + " / " + stage.total)
            }
          >
            <span>
              {done ? (
                <Icon name="check" size={10} />
              ) : (
                <i className="phase-dot" />
              )}
              {stage.name}
            </span>
            <span className="phase-track">
              <i
                style={{
                  width: stage.total
                    ? Math.min(100, (passed / stage.total) * 100) + "%"
                    : "0%",
                }}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
function TestProgress({ session }: { session: Session }) {
  const answered = session.answers.length;
  const total = answered + session.questions.length;
  return (
    <div
      className="mini-test-progress"
      role="progressbar"
      aria-label="测试进度"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={answered}
      aria-valuetext={`已答 ${answered} / ${total} 题`}
    >
      <span className="phase-track">
        <i style={{ width: (total ? (answered / total) * 100 : 0) + "%" }} />
      </span>
    </div>
  );
}

function scrollAnswer(event: ReactKeyboardEvent<HTMLButtonElement>) {
  const text = event.currentTarget.querySelector(".answer-text");
  if (!text || text.scrollHeight <= text.clientHeight) return;
  const line = parseFloat(getComputedStyle(text).lineHeight);
  const offset = {
    ArrowUp: -line,
    ArrowDown: line,
    PageUp: -text.clientHeight,
    PageDown: text.clientHeight,
  }[event.key];
  if (offset === undefined) return;
  event.preventDefault();
  text.scrollTop += offset;
}

export default function Mini() {
  const s = useStore();
  const motion = s.session?.mode === "test" ? s.testMotion : s.learningMotion;
  const activeLearning =
    s.session?.mode === "learn" && s.session.phase !== "done"
      ? s.session
      : null;
  const activeTest = s.session?.mode === "test" && s.session.phase !== "done";
  const endedLearning =
    s.session?.mode === "learn" &&
    s.session.phase === "done" &&
    s.records.some(
      (record) => record.id === s.session?.id && record.status === "提前结束",
    );
  const excludedKey = JSON.stringify(s.session?.excluded || []);
  const [reaction, setReaction] = useState<{
    source: Session;
    index: number;
    answer: Answer;
    kind: typeof motion.answer;
  } | null>(null);
  const session =
    reaction &&
    !endedLearning &&
    reaction.source.id === s.session?.id &&
    JSON.stringify(reaction.source.excluded || []) === excludedKey
      ? reaction.source
      : s.session;
  const [source, setSource] = useState<{ id: string; words: Word[] } | null>(
      null,
    ),
    [loadAttempt, retryLoad] = useState(0),
    [error, setError] = useState(""),
    [feedback, setFeedback] = useState<Answer | null>(null),
    [revision, setRevision] = useState(0);
  const prompt = useRef<HTMLDivElement>(null),
    answerBar = useRef<HTMLDivElement>(null);
  const started = useRef(performance.now()),
    lock = useRef(false);
  useEffect(() => {
    setReaction(null);
    setFeedback(null);
    lock.current = false;
  }, [excludedKey, endedLearning]);
  const isQuiz = session?.phase === "quiz",
    card = session?.queue[0],
    q = session?.questions[0],
    direction = session?.mode === "test" ? session.direction : q?.direction,
    word = feedback?.word || (isQuiz ? q?.word : card?.word);
  const question = isQuiz && word && direction ? clue(word, direction) : null;
  const options = session ? offeredChoices(session) : undefined;
  const needsPool =
    isQuiz &&
    direction !== "spelling" &&
    !options &&
    !feedback &&
    !reaction &&
    source?.id !== session?.id;
  useEffect(() => {
    setFeedback(null);
    setReaction(null);
    setError("");
    lock.current = false;
  }, [session?.id]);
  useEffect(() => {
    if (!needsPool || !session) return;
    let live = true;
    setError("");
    void loadScope(session.bookId, session.group?.members)
      .then((w) => {
        if (live) setSource({ id: session.id, words: w });
      })
      .catch(() => {
        if (live) setError("词库读取失败");
      });
    return () => {
      live = false;
    };
  }, [session?.id, needsPool, loadAttempt]);
  const pool = useMemo(
    () => (source ? buildChoicePool(source.words) : null),
    [source],
  );
  useEffect(() => {
    if (
      !isQuiz ||
      !session ||
      !q ||
      !direction ||
      direction === "spelling" ||
      options ||
      reaction ||
      feedback ||
      !pool ||
      source?.id !== session.id
    )
      return;
    offerQuizChoices(
      session.id,
      session.answers.length,
      q.word.id,
      direction,
      pool,
    );
  }, [
    session,
    isQuiz,
    q,
    direction,
    options,
    reaction,
    feedback,
    pool,
    source,
  ]);
  useLayoutEffect(() => {
    if (!prompt.current) return;
    prompt.current.scrollTop = 0;
    return enterWord(prompt.current, motion.transition);
  }, [
    session?.id,
    session?.phase,
    session?.queue[0]?.word.id,
    session?.queue[0]?.stage,
    session?.questions[0]?.word.id,
    session?.answers.length,
    feedback,
    revision,
  ]);
  useEffect(() => {
    if (!reaction || endedLearning || reaction.source.id !== s.session?.id)
      return;
    const effect =
      answerBar.current?.querySelector<HTMLElement>(".answer-effect");
    const cancel = effect ? playAnswer(effect, reaction.kind) : () => {};
    const timer = setTimeout(() => {
      if (getState().session?.id !== reaction.source.id) return;
      if (
        reaction.source.mode === "learn" &&
        reaction.answer.result === "wrong"
      )
        setFeedback(reaction.answer);
      setReaction(null);
      started.current = performance.now();
      lock.current = false;
      setRevision((value) => value + 1);
    }, answerDuration);
    return () => {
      clearTimeout(timer);
      cancel();
    };
  }, [reaction, s.session?.id, excludedKey, endedLearning]);
  useEffect(() => {
    started.current = performance.now();
    lock.current = false;
  }, [
    session?.queue[0]?.word.id,
    session?.questions[0]?.word.id,
    session?.phase,
    session?.answers.length,
  ]);
  function rate(index: number) {
    if (!session || reaction) return;
    const state = getState();
    const next = rateWord(state, session, index);
    if (next === state) return;
    update(() => next);
    setRevision((value) => value + 1);
  }
  function answer(choice: string, index: number) {
    if (!session || feedback || reaction || lock.current) return;
    const result = submitAnswer(
      getState(),
      session,
      choice,
      index,
      performance.now() - started.current,
    );
    if (!result) return;
    const { answer: record, source: current } = result;
    lock.current = true;
    update(() => result.state);
    if (
      motion.answer !== "none" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setReaction({
        source: current,
        index,
        answer: record,
        kind: motion.answer,
      });
    } else {
      if (current.mode === "learn" && record.result === "wrong")
        setFeedback(record);
      lock.current = false;
      setRevision((value) => value + 1);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector(".pitch-popup:popover-open") ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      )
        return;
      const n = Number(e.key) - 1;
      if (n < 0 || n > 3 || !Number.isInteger(n)) return;
      e.preventDefault();
      if (session?.phase === "learn") rate(n);
      else if (session?.phase === "quiz" && options) {
        if (n < options.length || (n === 3 && session.mode === "test"))
          answer(options[n] || "不知道", n);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [session, options, feedback, reaction, motion.answer]);
  const mastery =
    activeLearning && word ? (
      <MasteryButton
        word={direction === "spelling" ? "当前词" : word.text}
        mastered={Boolean(s.progress[word.id]?.mastered)}
        onClick={() => {
          const current = getState().session;
          if (current?.id === activeLearning.id && current.phase !== "done")
            update((state) => markMastered(state, word.id, true));
        }}
      />
    ) : null;
  function seeReport() {
    void window.desktop?.command("report", session?.id);
    if (!window.desktop) {
      window.opener?.postMessage(
        { type: "report", id: session?.id },
        location.origin,
      );
      window.opener?.focus();
    }
  }
  function endCurrentTask() {
    if (!session) return;
    setReaction(null);
    update((state) => endTask(state, session.id));
  }
  function changeDirection() {
    const current = getState().session;
    if (
      !current ||
      current.id !== session?.id ||
      current.mode !== "test" ||
      current.phase !== "quiz" ||
      reaction ||
      lock.current
    )
      return;
    update((state) => ({
      ...state,
      session: prepareQuestion({
        ...current,
        direction: nextDirection(current),
      }),
    }));
  }
  const progress =
    session &&
    session.phase !== "done" &&
    (session.mode === "learn" ? (
      <div className="mini-progress-line">
        <span>
          {isQuiz ? (
            <>
              待通过{" "}
              <strong className="stat-number">
                {session.questions.length}
              </strong>{" "}
              题
            </>
          ) : (
            <>
              新词{" "}
              <strong className="stat-number">
                {session.queue.filter((card) => card.kind === "new").length}
              </strong>{" "}
              · 复习{" "}
              <strong className="stat-number">
                {session.queue.filter((card) => card.kind === "review").length}
              </strong>
            </>
          )}
        </span>
        {!isQuiz && (
          <span>
            <strong className="stat-number">
              {
                session.completed.filter(
                  (id) => !session.excluded?.includes(id),
                ).length
              }
            </strong>{" "}
            /{" "}
            <strong className="stat-number">
              {
                session.all.filter(
                  (card) => !session.excluded?.includes(card.word.id),
                ).length
              }
            </strong>{" "}
            词已完成
          </span>
        )}
      </div>
    ) : (
      <div className="mini-progress-line">
        <span>
          <strong className="stat-number">{session.answers.length + 1}</strong>{" "}
          /{" "}
          <strong className="stat-number">
            {session.answers.length + session.questions.length}
          </strong>
        </span>
      </div>
    ));
  return (
    <div className="mini-shell">
      <header className="mini-header">
        <span className="mini-mark">W.</span>
        <strong
          className="mini-book"
          title={session?.bookName || findScope(s, s.selected)?.name}
        >
          {session?.bookName ||
            findScope(s, s.selected)?.name ||
            "word-laplace"}
        </strong>
        {session?.mode === "test" && session.phase !== "done" ? (
          <span className="mini-mode">独立测试</span>
        ) : null}
        <div className="mini-actions">
          {session?.mode === "test" && isQuiz ? (
            <button
              className="icon-button direction-toggle"
              aria-label="切换出题方向"
              title={`换为${directionLabels[nextDirection(session)]}`}
              aria-disabled={Boolean(reaction)}
              onClick={changeDirection}
            >
              <Icon name="swap" size={13} />
            </button>
          ) : null}
          {!endedLearning && (feedback || isQuiz) ? (
            <span
              className={"mini-task-prompt" + (feedback ? " error-text" : "")}
            >
              {feedback
                ? "再巩固一次"
                : direction === "spelling"
                  ? "拼写测试"
                  : direction === "reading"
                    ? "选择读音"
                    : direction === "written"
                      ? "选择原词"
                      : direction === "foreign"
                        ? word?.type === "script"
                          ? "选择读音"
                          : "选择中文释义"
                        : "选择对应词汇"}
            </span>
          ) : null}
          {activeLearning || activeTest ? (
            <button
              className="button secondary mini-end-task"
              onClick={endCurrentTask}
            >
              {activeLearning ? "结束学习" : "结束测试"}
            </button>
          ) : null}
          <IconButton
            name="pin"
            label="切换小窗口置顶"
            active={s.windowPins.mini}
            onClick={() => toggleWindowPin("mini")}
          />
          <IconButton
            name="minus"
            label="最小化小窗口"
            onClick={() => {
              if (window.desktop) void window.desktop.command("minimize");
            }}
          />
        </div>
      </header>
      {session?.mode === "learn" && !endedLearning ? (
        <LearningStages session={session} />
      ) : null}
      {s.session?.mode === "test" ? <TestProgress session={s.session} /> : null}
      {!session ? (
        <div className="mini-complete">
          <Icon name="book" size={30} />
          <h1>准备好学几个词？</h1>
          <p>在主窗口选择词库，开始学习。</p>
        </div>
      ) : session.phase === "done" && (!feedback || endedLearning) ? (
        <div className="mini-complete">
          <span className="complete-mark">
            <Icon name="check" size={23} />
          </span>
          <h1>
            {endedLearning
              ? "本轮学习已结束"
              : session.mode === "learn"
                ? "本轮学习完成"
                : "本次测试已结束"}
          </h1>
          <button className="button primary" onClick={seeReport}>
            查看{session.mode === "learn" ? "学习记录" : "测试报告"}
            <Icon name="arrow" size={16} />
          </button>
        </div>
      ) : feedback ? (
        <>
          <div ref={prompt} className="mini-word-area">
            <div className="mini-word-row">
              <h1 className="feedback-word">
                {feedback.word.text}
                {feedback.direction === "spelling" &&
                feedback.correct !== feedback.word.text
                  ? " · " + feedback.correct
                  : ""}
                {s.showMiniAccent && <PitchAccent word={feedback.word} />}
              </h1>
              {mastery}
            </div>
            <p className="feedback-answer">
              {feedback.direction === "spelling"
                ? `你的拼写：${feedback.choice}`
                : `正确答案：${feedback.correct}`}
            </p>
          </div>
          <div className="mini-answer-bar">
            <span className="muted">已放回队尾</span>
            <button
              className="button primary"
              autoFocus
              onClick={() => {
                setFeedback(null);
                started.current = performance.now();
                lock.current = false;
              }}
            >
              继续
              <Icon name="arrow" size={16} />
            </button>
          </div>
        </>
      ) : isQuiz && direction === "spelling" && q?.blanks ? (
        <Spelling
          key={`${session.id}-${session.answers.length}-${q.word.id}`}
          word={q.word}
          blanks={q.blanks}
          test={session.mode === "test"}
          mastery={mastery}
          progress={progress}
          prompt={prompt}
          answerBar={answerBar}
          answer={answer}
          motion={reaction?.kind ?? motion.answer}
          result={
            reaction?.answer.result as
              | "correct"
              | "wrong"
              | "unknown"
              | undefined
          }
        />
      ) : (
        <>
          <div
            ref={prompt}
            className={`mini-word-area ${isQuiz ? "is-quiz" : ""}`}
          >
            <div className="mini-word-row">
              <div className="mini-word-line">
                <h1
                  className={
                    isQuiz && direction === "chinese" ? "meaning-prompt" : ""
                  }
                >
                  {question?.prompt ?? word?.text}
                </h1>
                {!isQuiz &&
                word?.type !== "script" &&
                word?.reading &&
                word.reading !== word.text ? (
                  <span className="phonetic" lang={word.language}>
                    {word.reading}
                  </span>
                ) : !isQuiz && word?.phone ? (
                  <span className="phonetic">/{word.phone}/</span>
                ) : null}
                {s.showMiniAccent &&
                  word &&
                  (!isQuiz ||
                    direction === "written" ||
                    (direction === "foreign" &&
                      question?.hint === word.reading)) && (
                    <PitchAccent key={word.id} word={word} />
                  )}
              </div>
              {mastery}
            </div>
            {!isQuiz ? (
              <p className="mini-meaning">{word?.meaning}</p>
            ) : question?.hint ? (
              <p className="mini-meaning">{question.hint}</p>
            ) : null}
          </div>
          {progress}
          <div
            ref={answerBar}
            className={`mini-answer-bar ${isQuiz ? "quiz-answers" : ""}`}
            aria-busy={Boolean(reaction || (isQuiz && !options && !error))}
          >
            {isQuiz && !options ? (
              error ? (
                <div className="mini-choice-status inline-error" role="alert">
                  {error}
                  <button
                    className="button secondary"
                    onClick={() => retryLoad((value) => value + 1)}
                  >
                    重试
                  </button>
                </div>
              ) : (
                <span className="muted mini-choice-status" role="status">
                  正在准备选项
                </span>
              )
            ) : isQuiz ? (
              <>
                {options?.map((text, i) => (
                  <button
                    key={`${session.id}-${session.answers.length}-${q?.word.id}-${direction}-${i}`}
                    className={`answer-option ${reaction?.index === i ? "answer-selected" : ""}`}
                    data-result={
                      reaction?.index === i ? reaction.answer.result : undefined
                    }
                    aria-disabled={Boolean(reaction)}
                    aria-label={`选项${i + 1}：${text}`}
                    onKeyDown={scrollAnswer}
                    onClick={() => answer(text, i)}
                  >
                    <kbd>{i + 1}</kbd>
                    <span className="answer-text">{text}</span>
                    {reaction?.index === i ? (
                      <AnswerEffect
                        kind={reaction.kind}
                        result={
                          reaction.answer.result as
                            | "correct"
                            | "wrong"
                            | "unknown"
                        }
                      />
                    ) : null}
                  </button>
                ))}
                {session.mode === "test" ? (
                  <button
                    className={`answer-option unknown-option ${reaction?.index === 3 ? "answer-selected" : ""}`}
                    data-result={reaction?.index === 3 ? "unknown" : undefined}
                    aria-disabled={Boolean(reaction)}
                    onClick={() => answer("不知道", 3)}
                  >
                    <kbd>4</kbd>
                    <span className="answer-text">不知道</span>
                    {reaction?.index === 3 ? (
                      <AnswerEffect kind={reaction.kind} result="unknown" />
                    ) : null}
                  </button>
                ) : null}
              </>
            ) : (
              ["没有印象", "记忆模糊", "暂时记住", "已经牢记"].map(
                (text, i) => (
                  <button
                    key={text}
                    className={`rate-button rate-${i}`}
                    onClick={() => rate(i)}
                  >
                    <kbd>{i + 1}</kbd>
                    {text}
                  </button>
                ),
              )
            )}
          </div>
        </>
      )}
    </div>
  );
}

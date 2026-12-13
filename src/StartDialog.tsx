import { readingContext, supportsDirection } from "./vocabulary/language";
import { useEffect, useMemo, useRef, useState } from "react";
import { Cover } from "./BookCover";
import type { RetestSelection } from "./records/RecordDialog";
import {
  checkDirections,
  createSession,
  testPool,
  type Word,
  directionLabels,
  type ScopeBook,
  duplicateKey,
} from "./model";
import { beginSession, getState, openMini, useStore } from "./store";
import { loadScope } from "./word-source";
import { findScope } from "./state/catalog";
import { Icon, Modal } from "./ui";
import { Select } from "./Select";
import { ScopeSelect } from "./ScopeSelect";
export function StartDialog({
  mode,
  book,
  retest,
  onClose,
  onStarted,
  notify,
}: {
  mode: "learn" | "test";
  book: ScopeBook;
  retest?: RetestSelection;
  onClose: () => void;
  onStarted?: () => void;
  notify: (text: string) => void;
}) {
  const s = useStore(),
    [fresh, setFresh] = useState(s.learningDefaults.newCount),
    [review, setReview] = useState(s.learningDefaults.reviewCount),
    [scope, setScope] = useState(s.testDefaults.scope),
    [loaded, setLoaded] = useState(0),
    [failedRead, setFailedRead] = useState(false),
    [order, setOrder] = useState(
      mode === "learn" ? "顺序学习" : s.testDefaults.order,
    ),
    [direction, setDirection] = useState(
      retest?.direction ?? s.testDefaults.direction,
    ),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const cancel = useRef(false);
  const active = s.session?.phase === "done" ? null : s.session;
  const current = retest ? book : findScope(s, s.selected) || book;
  const merge = retest?.merge ?? s.mergeDuplicates;
  const members = current.members ?? [current];
  const script =
    members.length > 0 && members.every((b) => b.type === "script");
  const mayRead = members.some(
    (b) => b.type !== "script" && (b.language === "ja" || b.hasReadings),
  );
  const readingTest =
    mode === "test" && (direction === "reading" || direction === "written");
  const key = JSON.stringify([current.id, members.map((b) => b.id)]);
  const [preview, setPreview] = useState<{ key: string; words?: Word[] }>();
  useEffect(() => {
    if (mode !== "test" || !mayRead) return;
    let live = true;
    loadScope(current.id, current.members, () => {
      if (!live) throw Error("已取消");
    }).then(
      (words) => {
        if (live) setPreview({ key, words });
      },
      () => {
        if (live) setPreview({ key });
      },
    );
    return () => {
      live = false;
    };
  }, [mode, key, mayRead]);
  const previewWords = preview?.key === key ? preview.words : undefined;
  const counts = useMemo(() => {
    if (!previewWords) return;
    const ids = retest ? new Set(retest.wordIds) : null;
    const pool = testPool(
      current,
      ids ? previewWords.filter((w) => ids.has(w.id)) : previewWords,
      s.progress,
      retest ? "全部词汇" : scope,
      !!current.members && merge,
    );
    return {
      total: pool.length,
      eligible: pool.filter((w) => supportsDirection(w, "reading")).length,
    };
  }, [previewWords, key, retest, scope, merge, s.progress]);
  const unavailable = !mayRead || counts?.eligible === 0;
  const checks = checkDirections(s.learningChecks);
  const variable = checks.some((d) => d === "reading" || d === "written");
  const checkLimit = checks.filter(
    (d) => mayRead || (d !== "reading" && d !== "written"),
  ).length;
  const checkingReading = readingTest && mayRead && preview?.key !== key;
  const blocked =
    loading ||
    !members.length ||
    (readingTest && unavailable) ||
    checkingReading;
  function summary() {
    if (readingTest) {
      if (unavailable) return "当前范围无可考读音，请更换范围或方向";
      if (counts) return `共 ${counts.total} 词 · 可测试 ${counts.eligible} 词`;
      return checkingReading ? "正在统计可测试词汇…" : "开始时重新读取";
    }
    if (retest) return `${retest.filter} · ${retest.wordIds.length} 词`;
    if (mode === "test") return "每个词只作答一次";
    if (!checkLimit) return "本轮跳过学习检验";
    return `学习检验 · 每词${variable && mayRead ? "最多" : ""} ${checkLimit} 题`;
  }
  const title = retest
    ? "测试筛选词"
    : mode === "learn"
      ? "开始一轮学习"
      : "开始独立测试";
  function close() {
    cancel.current = true;
    onClose();
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (blocked) return;
    setError("");
    setFailedRead(false);
    if (mode === "learn" && fresh + review === 0) {
      setError("请至少选择 1 个新词或复习词");
      return;
    }
    if (
      current.members?.some(
        (b) => !s.books.some((source) => source.id === b.id),
      )
    ) {
      setError("原分组中有词库已删除，请返回词库管理重新选词");
      return;
    }
    setLoading(true);
    try {
      setLoaded(0);
      let words = await loadScope(current.id, current.members, (count) => {
        if (cancel.current) throw new Error("取消读取");
        setLoaded(count);
      });
      if (cancel.current) return;
      const latest = getState();
      if (!retest && latest.selected !== current.id) {
        setLoading(false);
        setError("词库已切换，请重新开始");
        return;
      }
      if (retest) {
        const currentWords = new Map(
          readingContext(words).map((word) => [word.id, word]),
        );
        words = retest.wordIds.flatMap((id) => {
          const word = currentWords.get(id);
          if (!word) return [];
          const linked = retest.linked?.get(id)?.filter((key) => {
            const source = currentWords.get(key);
            return source && duplicateKey(source) === duplicateKey(word);
          });
          return linked && linked.length > 1 ? { ...word, linked } : word;
        });
        if (
          (!current.members &&
            !latest.books.some((item) => item.id === current.id)) ||
          words.length !== retest.wordIds.length
        ) {
          setError("原词库的词汇已变动，请返回报告重新筛选");
          setLoading(false);
          return;
        }
        if (
          latest.session &&
          latest.session.phase !== "done" &&
          latest.session.id !== active?.id
        ) {
          setError("当前任务已变更，请确认后重新开始");
          setLoading(false);
          return;
        }
      }
      const group = current.members
        ? { members: current.members, merge }
        : undefined;
      const session = createSession(
        current,
        words,
        latest.progress,
        mode === "learn"
          ? {
              mode,
              order,
              group,
              newCount: fresh,
              reviewCount: review,
              checks: latest.learningChecks,
            }
          : {
              mode,
              order,
              group,
              direction,
              scope: retest ? `报告筛选 · ${retest.filter}` : scope,
            },
      );
      if (
        (mode === "learn" && !session.queue.length) ||
        (mode === "test" && !session.questions.length)
      ) {
        setError("所选范围暂无词汇，请更换范围或词库");
        setLoading(false);
        return;
      }
      beginSession(session);
      onClose();
      onStarted?.();
      openMini();
      notify(mode === "learn" ? "学习已开始" : "测试已开始");
    } catch {
      if (!cancel.current) {
        setFailedRead(true);
        setError(
          current.members
            ? "未能读取全部成员，未开始新任务"
            : "无法读取词库，请重试",
        );
        setLoading(false);
      }
    }
  }
  return (
    <Modal title={title} onClose={close}>
      <form
        onSubmit={submit}
        className={retest ? "start-form retest-form" : "start-form"}
      >
        <div className="modal-body form-stack">
          <div className="start-book-preview">
            {current.members ? (
              <span className="group-symbol">
                <Icon name="folder" size={26} />
              </span>
            ) : (
              <Cover book={current} small />
            )}
            <div>
              <strong title={current.name}>{current.name}</strong>
              <small>
                {current.members && current.members.length + " 本 · "}
                {summary()}
              </small>
            </div>
          </div>
          {!retest ? (
            <label>
              词库
              <ScopeSelect label="词库" disabled={loading} />
            </label>
          ) : null}
          {mode === "learn" ? (
            <div className="form-columns learning-start-fields">
              <label>
                新词数量
                <input
                  disabled={loading}
                  type="number"
                  min={0}
                  max={current.total}
                  value={
                    current.members ? Math.min(fresh, current.total) : fresh
                  }
                  onChange={(e) => setFresh(Number(e.target.value))}
                />
              </label>
              <label>
                复习数量
                <input
                  disabled={loading}
                  type="number"
                  min={0}
                  max={current.total}
                  value={
                    current.members ? Math.min(review, current.total) : review
                  }
                  onChange={(e) => setReview(Number(e.target.value))}
                />
              </label>
              <label>
                新词顺序
                <Select
                  label="新词顺序"
                  disabled={loading || fresh === 0}
                  value={order}
                  onChange={setOrder}
                  options={["顺序学习", "乱序学习"]}
                />
              </label>
            </div>
          ) : (
            <>
              {!retest ? (
                <label>
                  词汇范围
                  <Select
                    label="词汇范围"
                    disabled={loading}
                    value={scope}
                    onChange={setScope}
                    options={["已学词汇", "全部词汇"]}
                  />
                </label>
              ) : null}
              <div className="form-columns">
                <label>
                  出题顺序
                  <Select
                    label="出题顺序"
                    disabled={loading}
                    value={order}
                    onChange={setOrder}
                    options={["乱序测试", "顺序测试"]}
                  />
                </label>
                <label>
                  出题方向
                  <Select
                    label="出题方向"
                    disabled={loading}
                    value={direction}
                    onChange={(value) =>
                      setDirection(value as typeof direction)
                    }
                    options={Object.entries(directionLabels).map(
                      ([value, label]) => ({
                        value,
                        label:
                          script && value === "foreign"
                            ? "文字 → 读音"
                            : script && value === "chinese"
                              ? "读音 → 文字"
                              : label,
                        disabled:
                          (value === "reading" || value === "written") &&
                          unavailable,
                      }),
                    )}
                  />
                </label>
              </div>
            </>
          )}
          {current.members && (
            <small className="muted">
              {merge
                ? mode === "learn"
                  ? "合并重复词汇，进度同步到各来源词库"
                  : "合并重复词汇"
                : "跨词库重复词汇分别出题"}
            </small>
          )}
        </div>
        {active ? (
          <p className="retest-notice">
            开始后会中止当前{active.mode === "learn" ? "学习" : "测试"}
            ，已完成的进度和作答会保存。
          </p>
        ) : null}
        {error ? (
          <div role="alert" className="inline-error">
            {error}
          </div>
        ) : null}
        {loading ? (
          <div className="loading-inline" role="status">
            <span className="spinner" />
            正在读取词库
            {current.members
              ? " " + loaded + " / " + current.members.length
              : ""}
          </div>
        ) : null}
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            {loading ? "取消读取" : "取消"}
          </button>
          <button className="button primary" disabled={blocked}>
            {loading
              ? "读取中…"
              : failedRead && current.members
                ? "重试"
                : mode === "learn"
                  ? "开始学习"
                  : "开始测试"}
            {!loading ? <Icon name="arrow" size={16} /> : null}
          </button>
        </div>
      </form>
    </Modal>
  );
}

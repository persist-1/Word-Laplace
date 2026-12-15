import { PitchAccent } from "./PitchAccent";
import { useEffect, useMemo, useRef, useState } from "react";
import { update, useStore } from "./store";
import {
  bookReviewCount,
  isLearned,
  reviewCountFor,
  type Book,
  type Word,
} from "./model";
import {
  Badge,
  Empty,
  Icon,
  IconButton,
  MasteryButton,
  Modal,
  ShimmerNumber,
  ShimmerText,
  number,
} from "./ui";
import { useActions } from "./context";
import { Select } from "./Select";
import { loadWords } from "./word-source";
import { markMastered } from "./state/tasks";
import { addWord, editWord, deleteBook, deleteWord } from "./state/catalog";
import WordFilterControl from "./WordFilters";
import { defaultWordFilters, matchesWord } from "./word-filtering";
import { editedWord } from "./vocabulary/schema";
import { Cover } from "./BookCover";
import { learnedCount } from "./state/catalog";
export function BookDialog({
  book,
  onClose,
}: {
  book: Book;
  onClose: () => void;
}) {
  const s = useStore(),
    a = useActions();
  const current = s.books.find((b) => b.id === book.id) || book;
  const [words, setWords] = useState<Word[] | null>(null),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(30),
    [filters, setFilters] = useState(defaultWordFilters),
    [jump, setJump] = useState<string | null>(null),
    [pageError, setPageError] = useState(""),
    [editing, setEditing] = useState<Word | null>(null),
    [accent, setAccent] = useState(""),
    [adding, setAdding] = useState(false),
    [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setWords(null);
    setError("");
    void loadWords(current.id)
      .then((words) => {
        if (live) setWords(words);
      })
      .catch(() => {
        if (live) setError("词库读取失败");
      });
    return () => {
      live = false;
    };
  }, [current.id, s.wordChanges, s.deletedWords, s.extraWords, attempt]);
  const visible = useMemo(
    () =>
      (words || [])
        .map((word, index) => ({
          word,
          learned: isLearned(word, index, current, s.progress),
          index,
        }))
        .filter(({ word, index }) =>
          matchesWord(word, index, current, s.progress, query, filters),
        ),
    [words, current, s.progress, query, filters],
  );
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pages);
  const table = useRef<HTMLDivElement>(null),
    pageButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    table.current?.scrollTo({ top: 0 });
  }, [currentPage, pageSize, filters, query]);
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  function jumpToPage() {
    const target = Number(jump);
    if (
      !jump ||
      !/^\d+$/.test(jump.trim()) ||
      !Number.isInteger(target) ||
      target < 1 ||
      target > pages
    ) {
      setPageError(`请输入 1–${pages} 的整数`);
      return;
    }
    setPage(target);
    setJump(null);
    setPageError("");
    requestAnimationFrame(() => pageButton.current?.focus());
  }
  const groupWarning =
    s.session?.phase !== "done" &&
    s.session?.group?.members.some((b) => b.id === current.id)
      ? "当前分组任务将中止并保存记录。"
      : "";
  const script = current.type === "script";
  const reading =
    script ||
    current.language === "ja" ||
    current.language === "ko" ||
    current.hasReadings ||
    editing?.reading !== undefined;
  const japanese = current.language === "ja" && !script;
  function saveWord(w: Word) {
    if (!w.text.trim() || (!script && !w.meaning.trim())) {
      setError("请填写词汇和释义");
      return;
    }
    try {
      w = editedWord(
        w,
        current.language ?? "en",
        script ? "script" : "vocabulary",
        japanese ? accent : undefined,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "请检查词条内容");
      return;
    }
    if (adding) {
      a.confirm(
        "增加单词并重置进度？",
        `“${current.name}”将增加“${w.text}”。该词库的独立任务、学习与复习进度、单库记录将被清空，无法恢复。${groupWarning}`,
        () => {
          update((x) => addWord(x, current.id, w));
          setEditing(null);
          setAdding(false);
        },
      );
    } else {
      update((x) => editWord(x, current.id, w));
      setEditing(null);
      a.toast("单词已更新");
    }
  }
  return (
    <Modal title={current.name} onClose={onClose} wide>
      <div className={`modal-body book-detail ${editing ? "is-editing" : ""}`}>
        <div className="detail-summary">
          <Cover book={current} small />
          <div>
            <Badge>{current.lang}</Badge>
            <h3>
              {number(current.total)} <span className="muted">词</span>
            </h3>
            <span className="muted book-detail-statistics">
              <span>
                已学 <ShimmerNumber value={learnedCount(current, s.progress)} />{" "}
                词
              </span>
              <span>
                已复习{" "}
                <ShimmerNumber
                  value={bookReviewCount(
                    current.id,
                    s.progress,
                    s.records,
                    s.session,
                  )}
                />{" "}
                次
              </span>
            </span>
          </div>
          <div className="toolbar-spacer" />
          <button
            className="button secondary"
            onClick={() => {
              setAdding(true);
              setAccent("");
              setError("");
              setEditing({
                id: `${current.id}:extra-${crypto.randomUUID()}`,
                text: "",
                meaning: "",
                phone: "",
              });
            }}
          >
            <Icon name="plus" size={15} />
            增加单词
          </button>
          <IconButton
            name="trash"
            label="删除词库"
            onClick={() =>
              a.confirm(
                "删除整个词库？",
                `“${current.name}”将从所有分组移除并删除，其学习进度和单库记录将被删除，分组记录保留，无法恢复。${groupWarning}`,
                () => {
                  update((x) => deleteBook(x, current.id));
                  onClose();
                },
              )
            }
          />
        </div>
        {editing ? (
          <form
            className={japanese ? "word-editor with-accent" : "word-editor"}
            onInput={() => setError("")}
            onSubmit={(e) => {
              e.preventDefault();
              saveWord(editing);
            }}
          >
            <label>
              词汇
              <input
                autoFocus
                value={editing.text}
                onChange={(e) => {
                  setAccent("");
                  setEditing({ ...editing, text: e.target.value });
                }}
              />
            </label>
            <label>
              {reading ? "读音" : "音标"}
              <input
                value={reading ? (editing.reading ?? "") : editing.phone}
                onChange={(e) => {
                  setAccent("");
                  setEditing({
                    ...editing,
                    [reading ? "reading" : "phone"]: e.target.value,
                  });
                }}
              />
            </label>
            {japanese && (
              <label>
                声调
                <input
                  value={accent}
                  placeholder={
                    editing.ja?.pitchAccent ? "留空将清除" : "选填，如 0 或 2,3"
                  }
                  onChange={(e) => setAccent(e.target.value)}
                />
              </label>
            )}
            {!script && (
              <label className="wide-field">
                中文释义
                <textarea
                  rows={2}
                  value={editing.meaning}
                  onChange={(e) =>
                    setEditing({ ...editing, meaning: e.target.value })
                  }
                />
              </label>
            )}
            {error ? (
              <p className="inline-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="editor-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setEditing(null);
                  setError("");
                }}
              >
                取消
              </button>
              <button className="button primary">
                {adding ? "增加单词" : "保存修改"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="word-toolbar">
              <div className="search-box">
                <Icon name="search" />
                <input
                  aria-label="搜索单词"
                  placeholder={
                    current.language === "ja"
                      ? "搜索词汇、读音或释义"
                      : "搜索词汇或释义"
                  }
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                    setJump(null);
                    setPageError("");
                  }}
                />
              </div>
              <WordFilterControl
                value={filters}
                onChange={(value) => {
                  setFilters(value);
                  setPage(1);
                  setJump(null);
                  setPageError("");
                }}
              />
              {filters.learning !== "all" ||
              filters.mastery !== "all" ||
              filters.letter !== "all" ? (
                <button
                  className="button subtle clear-word-filters"
                  onClick={() => {
                    setFilters(defaultWordFilters);
                    setPage(1);
                    setJump(null);
                    setPageError("");
                  }}
                >
                  清除筛选
                </button>
              ) : null}
            </div>
            {error ? (
              <div className="inline-error" role="alert">
                <span>{error}</span>
                <button onClick={() => setAttempt((n) => n + 1)}>重试</button>
              </div>
            ) : null}
            {words ? (
              <div className="word-table" ref={table}>
                <table>
                  <thead>
                    <tr>
                      <th>{script ? "文字" : "词汇"}</th>
                      {reading && !script && <th>读音</th>}
                      <th>{script ? "读音" : "中文释义"}</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible
                      .slice(
                        (currentPage - 1) * pageSize,
                        currentPage * pageSize,
                      )
                      .map(({ word: w, learned }) => {
                        const reviews = reviewCountFor(
                          w.id,
                          s.progress,
                          s.records,
                          s.session,
                        );
                        return (
                          <tr key={w.id}>
                            <td>
                              <strong
                                className={`word-text ${learned ? "word-learned" : ""} ${s.progress[w.id]?.mastered ? "word-mastered" : ""} ${reviews > 0 ? "word-reviewed" : ""}`}
                              >
                                {learned ? (
                                  <ShimmerText text={w.text} />
                                ) : (
                                  w.text
                                )}
                              </strong>
                              {!reading && w.phone && <small>{w.phone}</small>}
                              {learned || s.progress[w.id]?.mastered ? (
                                <span className="word-status">
                                  {learned ? (
                                    <span>
                                      已学 · 复习{" "}
                                      <strong className="stat-number">
                                        {reviews}
                                      </strong>{" "}
                                      次
                                    </span>
                                  ) : null}
                                  {s.progress[w.id]?.mastered ? (
                                    <span className="mastered-label">
                                      已标熟
                                    </span>
                                  ) : null}
                                </span>
                              ) : null}
                            </td>
                            {reading && !script && (
                              <td lang={w.language}>
                                {w.reading === w.text
                                  ? w.ja?.pitchAccent
                                    ? null
                                    : "—"
                                  : (w.reading ?? "—")}
                                <PitchAccent word={w} />
                              </td>
                            )}
                            <td>{w.meaning}</td>
                            <td>
                              <div className="row-actions">
                                <MasteryButton
                                  word={w.text}
                                  mastered={Boolean(s.progress[w.id]?.mastered)}
                                  onClick={() =>
                                    update((x) =>
                                      markMastered(
                                        x,
                                        w.id,
                                        !x.progress[w.id]?.mastered,
                                      ),
                                    )
                                  }
                                />
                                <IconButton
                                  name="edit"
                                  label={`编辑${w.text}`}
                                  onClick={() => {
                                    setAdding(false);
                                    setError("");
                                    setAccent(
                                      w.ja?.pitchAccent?.join(", ") ?? "",
                                    );
                                    setEditing(w);
                                  }}
                                />
                                <IconButton
                                  name="trash"
                                  label={`删除${w.text}`}
                                  onClick={() =>
                                    a.confirm(
                                      "删除单词并重置进度？",
                                      `将从“${current.name}”删除“${w.text}”，并清空该词库的独立任务、学习与复习进度、单库记录，无法恢复。${groupWarning}`,
                                      () =>
                                        update((x) =>
                                          deleteWord(x, current.id, w.id),
                                        ),
                                    )
                                  }
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
                {visible.length === 0 ? (
                  <Empty title="暂无符合条件的单词" />
                ) : null}
              </div>
            ) : !error ? (
              <div className="loading-state">
                <span className="spinner" />
                读取词库
              </div>
            ) : null}
            <div className="pagination" hidden={!words}>
              <span>
                <strong className="stat-number">
                  {number(visible.length)}
                </strong>{" "}
                词
              </span>
              <div>
                <Select
                  label="每页单词数量"
                  value={String(pageSize)}
                  options={[30, 90, 150].map((size) => ({
                    value: String(size),
                    label: `${size} 词 / 页`,
                  }))}
                  onChange={(value) => {
                    setPageSize(Number(value));
                    setPage(1);
                    setJump(null);
                    setPageError("");
                  }}
                />
                <IconButton
                  name="back"
                  label="上一组单词"
                  disabled={currentPage === 1}
                  onClick={() => {
                    setPage(currentPage - 1);
                    setJump(null);
                    setPageError("");
                  }}
                />
                {jump === null ? (
                  <button
                    ref={pageButton}
                    className="page-jump-trigger"
                    aria-label={`当前第 ${currentPage} 页，共 ${pages} 页，点击跳转`}
                    title="输入页码跳转"
                    onClick={() => {
                      setJump(String(currentPage));
                      setPageError("");
                    }}
                  >
                    {currentPage} / {pages}
                  </button>
                ) : (
                  <form
                    className="page-jump-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      jumpToPage();
                    }}
                  >
                    <input
                      autoFocus
                      type="text"
                      inputMode="numeric"
                      aria-label="跳转页码"
                      aria-invalid={Boolean(pageError)}
                      aria-describedby={
                        pageError ? "word-page-error" : undefined
                      }
                      value={jump}
                      onChange={(e) => {
                        setJump(e.target.value);
                        setPageError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          setJump(null);
                          setPageError("");
                          requestAnimationFrame(() =>
                            pageButton.current?.focus(),
                          );
                        }
                      }}
                    />
                    <span>/ {pages}</span>
                    <button type="submit" aria-label="确认跳转">
                      前往
                    </button>
                  </form>
                )}
                <IconButton
                  name="chevron"
                  label="下一组单词"
                  disabled={currentPage >= pages}
                  onClick={() => {
                    setPage(currentPage + 1);
                    setJump(null);
                    setPageError("");
                  }}
                />
              </div>
            </div>
            {words && pageError ? (
              <p
                id="word-page-error"
                role="alert"
                className="inline-error page-jump-error"
              >
                {pageError}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}

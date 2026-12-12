import { useEffect, useMemo, useRef, useState } from "react";
import {
  getState,
  update,
  useStore,
  loadWords,
  selectBook,
  saveGroups,
  settleActive,
  toggleWordMastered,
} from "./store";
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
  PageTitle,
  ShimmerNumber,
  ShimmerText,
  number,
} from "./ui";
import { GroupCard, GroupDialog } from "./Groups";
import { useActions } from "./context";
import { Select } from "./Select";
import { parseWordbook, WordbookImportError } from "./wordbook-import";
import WordFilterControl from "./WordFilters";
import { defaultWordFilters, matchesWord } from "./word-filtering";
import { Cover, learnedCount } from "./BookCover";
export default function Library() {
  const s = useStore(),
    a = useActions();
  const [search, setSearch] = useState(""),
    [groupId, setGroupId] = useState(""),
    [view, setView] = useState("分组视图"),
    [language, setLanguage] = useState("全部语种"),
    [layout, setLayout] = useState("grid"),
    [page, setPage] = useState(1),
    [size, setSize] = useState(6),
    [importing, setImporting] = useState(false),
    [importError, setImportError] = useState("");
  const importRequest = useRef(0),
    fileInput = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      importRequest.current++;
    },
    [],
  );
  const filtered = useMemo(() => {
    const memberIds = new Set(s.groups.flatMap((g) => g.bookIds));
    const query = search.trim().toLowerCase();
    const matches = (b: Book) => language === "全部语种" || b.lang === language;
    const single = s.books.filter(
      (b) =>
        (view === "全部词库" || !memberIds.has(b.id)) &&
        matches(b) &&
        b.name.toLowerCase().includes(query),
    );
    const byId = new Map(s.books.map((b) => [b.id, b]));
    const groups =
      view === "全部词库"
        ? []
        : s.groups.filter((g) => {
            const list = g.bookIds.flatMap((id) => byId.get(id) ?? []);
            return (
              (language === "全部语种" || list.some(matches)) &&
              (g.name.toLowerCase().includes(query) ||
                list.some((b) => b.name.toLowerCase().includes(query)))
            );
          });
    return [...groups, ...single];
  }, [s.groups, s.books, view, language, search]);
  const grouped = view === "分组视图" && s.groups.length > 0;
  const lastPage = Math.max(1, Math.ceil(filtered.length / size));
  useEffect(() => {
    if (page > lastPage) setPage(lastPage);
  }, [page, lastPage]);
  const shown = filtered.slice((page - 1) * size, page * size);
  const reviewTotals = useMemo(
    () =>
      new Map(
        s.books.map((book) => [
          book.id,
          bookReviewCount(book.id, s.progress, s.records, s.session),
        ]),
      ),
    [s.books, s.progress, s.records, s.session],
  );
  function applyImport(fileName: string, content: string) {
    const imported = parseWordbook(fileName, content);
    const id = "custom-" + crypto.randomUUID();
    const existing = getState().books;
    let name = imported.name,
      suffix = 2;
    while (existing.some((book) => book.name === name))
      name = imported.name + "（" + suffix++ + "）";
    update((x) => ({
      ...x,
      books: [
        ...x.books,
        {
          id,
          name,
          cover:
            imported.lang === "日语"
              ? "あ"
              : imported.lang === "韩语"
                ? "가"
                : "Aa",
          subtitle: "IMPORTED WORDS",
          lang: imported.lang,
          total: imported.words.length,
          learned: 0,
          tone: x.books.length % 6,
        },
      ],
      extraWords: {
        ...x.extraWords,
        [id]: imported.words.map((word, i) => ({ ...word, id: id + ":" + i })),
      },
    }));
    if (getState().groups.length) setView("全部词库");
    setSearch(name);
    setLanguage("全部语种");
    setPage(
      Math.ceil(
        (existing.filter((book) =>
          book.name.toLowerCase().includes(name.toLowerCase()),
        ).length +
          1) /
          size,
      ),
    );
    a.toast("已导入 " + name + " · " + imported.words.length + " 词");
  }
  async function readBrowserFile(file: File) {
    const request = ++importRequest.current;
    setImporting(true);
    setImportError("");
    try {
      const content = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (request === importRequest.current) applyImport(file.name, content);
    } catch (error) {
      if (request === importRequest.current)
        setImportError(
          error instanceof TypeError
            ? "文件不是有效的 UTF-8 JSON，请另存为 UTF-8 后重试"
            : error instanceof WordbookImportError
              ? error.message
              : "无法读取文件，请重新选择",
        );
    } finally {
      if (request === importRequest.current) setImporting(false);
    }
  }
  async function chooseImport() {
    if (!window.desktop) {
      fileInput.current?.click();
      return;
    }
    const request = ++importRequest.current;
    setImporting(true);
    setImportError("");
    try {
      const result = await window.desktop.chooseWordbook();
      if (request !== importRequest.current) return;
      if (result.status === "chosen")
        applyImport(result.fileName, result.content);
      else if (result.status === "error") setImportError(result.reason);
    } catch (error) {
      if (request === importRequest.current)
        setImportError(
          error instanceof WordbookImportError
            ? error.message
            : "无法打开文件，请重新选择",
        );
    } finally {
      if (request === importRequest.current) setImporting(false);
    }
  }
  return (
    <>
      <PageTitle
        title="词库"
        count={
          s.books.length +
          " 本" +
          (s.groups.length ? " · " + s.groups.length + " 组" : "")
        }
      />
      <div className="toolbar library-tools">
        <div className="search-box">
          <Icon name="search" size={17} />
          <input
            aria-label="搜索词库"
            placeholder="搜索词库名称"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          {search ? (
            <IconButton
              name="close"
              label="清空搜索"
              onClick={() => setSearch("")}
            />
          ) : null}
        </div>
        {s.groups.length > 0 && (
          <Select
            label="词库视图"
            value={view}
            options={["分组视图", "全部词库"]}
            onChange={(v) => {
              setView(v);
              setPage(1);
            }}
          />
        )}
        <Select
          label="语种筛选"
          value={language}
          onChange={(value) => {
            setLanguage(value);
            setPage(1);
          }}
          options={[
            ...new Set([
              "全部语种",
              "英语",
              "日语",
              ...s.books.map((b) => b.lang),
            ]),
          ]}
        />
        <div className="toolbar-spacer" />
        <div className="segmented">
          <IconButton
            name="grid"
            label="卡片显示"
            active={layout === "grid"}
            onClick={() => setLayout("grid")}
          />
          <IconButton
            name="list"
            label="行式显示"
            active={layout === "list"}
            onClick={() => setLayout("list")}
          />
        </div>
        <button className="button secondary" onClick={() => setGroupId("new")}>
          <Icon name="plus" size={15} />
          新建分组
        </button>
        <button
          className="button subtle"
          disabled={importing}
          onClick={() => void chooseImport()}
        >
          <Icon name="import" size={16} />
          导入词库
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="词库文件"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void readBrowserFile(file);
          }}
        />
      </div>
      {importing ? (
        <div className="import-pending" role="status">
          <span className="spinner" />
          正在导入词库
          <button
            onClick={() => {
              importRequest.current++;
              setImporting(false);
            }}
          >
            取消导入
          </button>
        </div>
      ) : null}
      {importError ? (
        <div className="import-error">
          <div role="alert">
            <Icon name="warning" size={16} />
            <span>
              <strong>导入失败</strong> · {importError}
            </span>
          </div>
          <div className="import-recovery">
            <button
              className="button secondary"
              onClick={() => void chooseImport()}
            >
              重新选择
            </button>
            <details className="disclosure">
              <summary>格式要求</summary>
              <p>
                选择 .json 文件，内容为非空词条数组。支持项目词表的 name / trans
                格式，或原型词表的 text / meaning
                格式。任一词条无效，整份拒绝导入。
              </p>
              <pre>
                {JSON.stringify(
                  [{ text: "serene", meaning: "宁静的", phone: "səˈriːn" }],
                  null,
                  2,
                )}
              </pre>
              <p>
                phone 可省略。项目日语词表可用 notation 保存日文、name
                保存读音，trans 为空时以读音作为释义。
              </p>
            </details>
            <IconButton
              name="close"
              label="关闭导入提示"
              onClick={() => setImportError("")}
            />
          </div>
        </div>
      ) : null}
      <div className={`library ${layout === "list" ? "list-layout" : ""}`}>
        {shown.length ? (
          shown.map((b) => {
            if ("bookIds" in b)
              return (
                <GroupCard key={b.id} group={b} open={() => setGroupId(b.id)} />
              );
            const learned = learnedCount(b),
              percent = Math.round((learned / Math.max(1, b.total)) * 100);
            return (
              <article
                key={b.id}
                className={`book-card ${s.selected === b.id ? "selected" : ""}`}
              >
                <button
                  className="book-open"
                  aria-label={`查看${b.name}`}
                  onClick={() => a.book(b)}
                >
                  <Cover book={b} />
                  <div className="book-info">
                    <div className="book-category">
                      {b.lang}
                      <span> / </span>
                      <strong className="stat-number">
                        {number(b.total)}
                      </strong>{" "}
                      词
                    </div>
                    <h2>{b.name}</h2>
                    <div className="book-progress">
                      <div className="book-statistics">
                        <span>
                          已学 <ShimmerNumber value={learned} kind="learned" />
                        </span>
                        <span>
                          已复习{" "}
                          <ShimmerNumber
                            value={reviewTotals.get(b.id) || 0}
                            kind="reviewed"
                          />
                        </span>
                      </div>
                      <strong>{percent}%</strong>
                    </div>
                    <div className="progress-track">
                      <i style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                </button>
                <button
                  className="card-select"
                  aria-label={`选择${b.name}`}
                  title="设为当前词库"
                  onClick={() => selectBook(b.id)}
                >
                  {s.selected === b.id ? (
                    <Icon name="check" size={12} />
                  ) : (
                    <span />
                  )}
                </button>
              </article>
            );
          })
        ) : (
          <Empty
            title="没有找到词库"
            action={
              <button
                className="button secondary"
                onClick={() => {
                  setSearch("");
                  setLanguage("全部语种");
                }}
              >
                清除筛选
              </button>
            }
          />
        )}
      </div>
      <div className="pagination">
        <span>
          共 <strong className="stat-number">{filtered.length}</strong>{" "}
          {grouped ? "项" : "本词库"}
        </span>
        <div>
          <Select
            label="每页词库数量"
            value={String(size)}
            onChange={(value) => {
              setSize(Number(value));
              setPage(1);
            }}
            options={[
              { value: "6", label: grouped ? "6 项 / 页" : "6 本 / 页" },
              { value: "12", label: grouped ? "12 项 / 页" : "12 本 / 页" },
            ]}
          />
          <IconButton
            name="back"
            label="上一页"
            disabled={page === 1}
            onClick={() => setPage((x) => x - 1)}
          />
          <span className="page-number">
            {page} / {Math.max(1, Math.ceil(filtered.length / size))}
          </span>
          <IconButton
            name="chevron"
            label="下一页"
            disabled={page * size >= filtered.length}
            onClick={() => setPage((x) => x + 1)}
          />
        </div>
      </div>
      {groupId && (
        <GroupDialog
          key={groupId}
          id={groupId}
          close={() => setGroupId("")}
          created={(id) => {
            setSearch("");
            setLanguage("全部语种");
            setPage(1);
            setView("分组视图");
            setGroupId(id);
          }}
        />
      )}
    </>
  );
}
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
    [adding, setAdding] = useState(false),
    [error, setError] = useState("");
  // Loading is tied to the selected book; cached copies are never written back to source files.
  const reload = () => {
    setError("");
    setWords(null);
    if (current.id.startsWith("custom-")) {
      setWords(s.extraWords[current.id] || []);
      return;
    }
    void loadWords(current.id)
      .then(setWords)
      .catch(() => setError("词库读取失败"));
  };
  useEffect(() => {
    let live = true;
    setWords(null);
    const task = current.id.startsWith("custom-")
      ? Promise.resolve(s.extraWords[current.id] || [])
      : loadWords(current.id);
    void task
      .then((x) => {
        if (live) setWords(x);
      })
      .catch(() => {
        if (live) setError("词库读取失败");
      });
    return () => {
      live = false;
    };
  }, [current.id, s.wordChanges, s.deletedWords, s.extraWords]);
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
  function resetData(fn: (x: typeof s) => typeof s) {
    update((x) => {
      const involved = x.session?.group?.members.some(
        (b) => b.id === current.id,
      );
      const next = fn(involved ? settleActive(x, "成员词库数据变更") : x);
      const choiceHistory = { ...next.choiceHistory };
      delete choiceHistory[current.id];
      for (const group of next.groups)
        if (group.bookIds.includes(current.id)) delete choiceHistory[group.id];
      return {
        ...saveGroups(
          next,
          next.groups.map((g) => ({
            ...g,
            bookIds: g.bookIds.filter((id) =>
              next.books.some((b) => b.id === id),
            ),
          })),
        ),
        choiceHistory,
        progress: Object.fromEntries(
          Object.entries(next.progress).filter(
            ([id]) => !id.startsWith(current.id + ":"),
          ),
        ),
        books: next.books.map((b) =>
          b.id === current.id ? { ...b, learned: 0 } : b,
        ),
        session: next.session?.bookId === current.id ? null : next.session,
        records: next.records.filter((r) => r.bookId !== current.id),
      };
    });
  }
  function saveWord(w: Word) {
    if (!w.text.trim() || !w.meaning.trim()) {
      setError("请填写词汇和释义");
      return;
    }
    if (adding) {
      a.confirm(
        "增加单词并重置进度？",
        `“${current.name}”将增加“${w.text}”。该词库的独立任务、学习与复习进度、单库记录将被清空，无法恢复。${groupWarning}`,
        () => {
          resetData((x) => ({
            ...x,
            books: x.books.map((b) =>
              b.id === current.id ? { ...b, total: b.total + 1 } : b,
            ),
            extraWords: {
              ...x.extraWords,
              [current.id]: [...(x.extraWords[current.id] || []), w],
            },
          }));
          setEditing(null);
          setAdding(false);
        },
      );
    } else {
      update((x) => ({
        ...x,
        wordChanges: { ...x.wordChanges, [w.id]: w },
        extraWords: {
          ...x.extraWords,
          [current.id]: (x.extraWords[current.id] || []).map((item) =>
            item.id === w.id ? w : item,
          ),
        },
      }));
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
                已学 <ShimmerNumber value={learnedCount(current)} /> 词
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
                  resetData((x) => ({
                    ...x,
                    books: x.books.filter((b) => b.id !== current.id),
                    selected:
                      x.selected === current.id
                        ? x.books.find((b) => b.id !== current.id)?.id || ""
                        : x.selected,
                  }));
                  onClose();
                },
              )
            }
          />
        </div>
        {editing ? (
          <form
            className="word-editor"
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
                onChange={(e) =>
                  setEditing({ ...editing, text: e.target.value })
                }
              />
            </label>
            <label>
              音标
              <input
                value={editing.phone}
                onChange={(e) =>
                  setEditing({ ...editing, phone: e.target.value })
                }
              />
            </label>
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
            {error ? <p className="inline-error">{error}</p> : null}
            <div className="editor-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setEditing(null)}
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
                  placeholder="搜索词汇或释义"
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
                <button onClick={reload}>重试</button>
              </div>
            ) : null}
            {words ? (
              <div className="word-table" ref={table}>
                <table>
                  <thead>
                    <tr>
                      <th>词汇</th>
                      <th>中文释义</th>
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
                              <small>{w.phone}</small>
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
                            <td>{w.meaning}</td>
                            <td>
                              <div className="row-actions">
                                <MasteryButton
                                  word={w.text}
                                  mastered={Boolean(s.progress[w.id]?.mastered)}
                                  onClick={() => toggleWordMastered(w.id)}
                                />
                                <IconButton
                                  name="edit"
                                  label={`编辑${w.text}`}
                                  onClick={() => {
                                    setAdding(false);
                                    setError("");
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
                                        resetData((x) => ({
                                          ...x,
                                          books: x.books.map((b) =>
                                            b.id === current.id
                                              ? { ...b, total: b.total - 1 }
                                              : b,
                                          ),
                                          deletedWords: [
                                            ...x.deletedWords,
                                            w.id,
                                          ],
                                          extraWords: {
                                            ...x.extraWords,
                                            [current.id]: (
                                              x.extraWords[current.id] || []
                                            ).filter(
                                              (item) => item.id !== w.id,
                                            ),
                                          },
                                        })),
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
            <div className="pagination">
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
            {pageError ? (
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

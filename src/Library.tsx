import { useEffect, useMemo, useRef, useState } from "react";
import { getState, update, useStore, loadWords, selectBook } from "./store";
import type { Book, Word } from "./model";
import { Badge, Empty, Icon, IconButton, Modal, PageTitle, number } from "./ui";
import { useActions } from "./context";
import { Select } from "./Select";
import { parseWordbook, WordbookImportError } from "./wordbook-import";
export function learnedCount(b: Book) {
  const s = getState();
  return (
    b.learned +
    Object.entries(s.progress).filter(
      ([id, p]) =>
        id.startsWith(b.id + ":") &&
        p.learned &&
        (!Number.isFinite(Number(id.split(":").at(-1))) ||
          Number(id.split(":").at(-1)) >= b.learned),
    ).length
  );
}
export function Cover({
  book,
  small = false,
}: {
  book: Book;
  small?: boolean;
}) {
  return (
    <div className={`book-cover tone-${book.tone} ${small ? "small" : ""}`}>
      <div className="cover-top">WORD / LAPACE</div>
      <strong>{book.cover}</strong>
      <span>{book.subtitle}</span>
      <div className="cover-rule" />
    </div>
  );
}
export default function Library() {
  const s = useStore(),
    a = useActions();
  const [search, setSearch] = useState(""),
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
  const filtered = useMemo(
    () =>
      s.books.filter(
        (b) =>
          (language === "全部语种" || b.lang === language) &&
          b.name.toLowerCase().includes(search.toLowerCase()),
      ),
    [s.books, search, language],
  );
  const shown = filtered.slice((page - 1) * size, page * size);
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
          cover: imported.lang === "日语" ? "あ" : "Aa",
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
      <PageTitle title="词库" count={`${s.books.length} 本`} />
      <div className="toolbar">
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
        <Select
          label="语种筛选"
          value={language}
          onChange={(value) => {
            setLanguage(value);
            setPage(1);
          }}
          options={["全部语种", "英语", "日语"]}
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
                      <span>
                        已学{" "}
                        <strong className="stat-number">
                          {number(learned)}
                        </strong>
                      </span>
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
          共 <strong className="stat-number">{filtered.length}</strong> 本词库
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
              { value: "6", label: "6 本 / 页" },
              { value: "12", label: "12 本 / 页" },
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
    [editing, setEditing] = useState<Word | null>(null),
    [adding, setAdding] = useState(false),
    [error, setError] = useState("");
  // Loading is tied to the selected book; cached copies are never written back to source files.
  const reload = () => {
    if (current.id.startsWith("custom-")) {
      setWords(s.extraWords[current.id] || []);
      return;
    }
    void loadWords(current.id)
      .then(setWords)
      .catch(() => setError("词库读取失败，请重试"));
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
        if (live) setError("词库读取失败，请重试");
      });
    return () => {
      live = false;
    };
  }, [current.id, s.wordChanges, s.deletedWords, s.extraWords]);
  const visible = (words || []).filter((w) =>
    `${w.text} ${w.meaning}`.includes(query),
  );
  function resetData(fn: (x: typeof s) => typeof s) {
    update((x) => {
      const next = fn(x);
      return {
        ...next,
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
        `“${current.name}”将增加“${w.text}”。该词库正在进行的任务、全部学习与复习进度、历史记录将被清空，无法恢复。`,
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
      <div className="modal-body book-detail">
        <div className="detail-summary">
          <Cover book={current} small />
          <div>
            <Badge>{current.lang}</Badge>
            <h3>
              {number(current.total)} <span className="muted">词</span>
            </h3>
            <span className="muted">
              已学{" "}
              <strong className="stat-number">
                {number(learnedCount(current))}
              </strong>{" "}
              词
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
                `“${current.name}”及其正在进行的任务、全部学习与复习进度和历史记录将被删除，无法恢复。`,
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
            <div className="search-box full">
              <Icon name="search" />
              <input
                aria-label="搜索单词"
                placeholder="搜索词汇或释义"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            {error ? (
              <div className="inline-error">
                {error}
                <button onClick={reload}>重试</button>
              </div>
            ) : null}
            {words ? (
              <div className="word-table">
                <table>
                  <thead>
                    <tr>
                      <th>词汇</th>
                      <th>中文释义</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.slice((page - 1) * 10, page * 10).map((w) => (
                      <tr key={w.id}>
                        <td>
                          <strong>{w.text}</strong>
                          <small>{w.phone}</small>
                        </td>
                        <td>{w.meaning}</td>
                        <td>
                          <div className="row-actions">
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
                                  `将从“${current.name}”删除“${w.text}”，并清空该词库正在进行的任务、全部学习与复习进度、历史记录，无法恢复。`,
                                  () =>
                                    resetData((x) => ({
                                      ...x,
                                      books: x.books.map((b) =>
                                        b.id === current.id
                                          ? { ...b, total: b.total - 1 }
                                          : b,
                                      ),
                                      deletedWords: [...x.deletedWords, w.id],
                                      extraWords: {
                                        ...x.extraWords,
                                        [current.id]: (
                                          x.extraWords[current.id] || []
                                        ).filter((item) => item.id !== w.id),
                                      },
                                    })),
                                )
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visible.length === 0 ? (
                  <Empty title="暂无符合条件的单词" />
                ) : null}
              </div>
            ) : (
              <div className="loading-state">
                <span className="spinner" />
                读取词库
              </div>
            )}
            <div className="pagination">
              <span>{number(visible.length)} 词</span>
              <div>
                <IconButton
                  name="back"
                  label="上一组单词"
                  disabled={page === 1}
                  onClick={() => setPage((x) => x - 1)}
                />
                <span>
                  {page} / {Math.max(1, Math.ceil(visible.length / 10))}
                </span>
                <IconButton
                  name="chevron"
                  label="下一组单词"
                  disabled={page * 10 >= visible.length}
                  onClick={() => setPage((x) => x + 1)}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

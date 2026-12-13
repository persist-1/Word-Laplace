import { useEffect, useMemo, useRef, useState } from "react";
import { getState, update, useStore, selectBook } from "./store";
import { bookReviewCount, type Book } from "./model";
import {
  Empty,
  Icon,
  IconButton,
  PageTitle,
  ShimmerNumber,
  number,
} from "./ui";
import { GroupCard, GroupDialog } from "./Groups";
import { useActions } from "./context";
import { Select } from "./Select";
import { parseWordbook, WordbookImportError } from "./wordbook-import";
import { Cover } from "./BookCover";
import { learnedCount, importBook } from "./state/catalog";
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
    const state = getState();
    const existing = state.books;
    const { name, state: next } = importBook(state, imported);
    update(() => next);
    if (state.groups.length) setView("全部词库");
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
                使用 UTF-8 JSON，词库内的 ID
                必须唯一。日语词条需填写完整假名读音。任一条无效，整份拒绝导入。
              </p>
              <pre>
                {JSON.stringify(
                  {
                    schemaVersion: 2,
                    id: "ja-demo",
                    name: "日语入门",
                    language: "ja",
                    translationLanguage: "zh-CN",
                    type: "vocabulary",
                    entries: [
                      {
                        id: "au",
                        text: "会う",
                        reading: "あう",
                        meanings: ["见面"],
                      },
                    ],
                  },
                  null,
                  2,
                )}
              </pre>
              <p>也支持旧版 text / meaning 及 name / trans 数组。</p>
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
            const learned = learnedCount(b, s.progress),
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

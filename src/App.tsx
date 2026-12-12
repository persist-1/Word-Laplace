import { version as appVersion } from "../package.json";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ActionContext, type Actions } from "./context";
import Library, { BookDialog, Cover } from "./Library";
import { RecordDialog, displayRecords, type RetestSelection } from "./Records";
import Mini from "./Mini";
import MiniFrame from "./MiniFrame";
import {
  checkDirections,
  createSession,
  directionLabels,
  type Book,
  type RecordItem,
} from "./model";
import {
  beginSession,
  getState,
  loadWords,
  openMini,
  selectBook,
  toggleWindowPin,
  update,
  useStore,
} from "./store";
import { chordFromEvent } from "./preferences";
import { Icon, IconButton, Modal } from "./ui";
import { Select } from "./Select";
const Records = lazy(() => import("./Records"));
const Calendar = lazy(() =>
  import("./Records").then((m) => ({ default: m.Calendar })),
);
const Settings = lazy(() => import("./Settings"));
const navs = [
  ["library", "book", "词库管理"],
  ["calendar", "calendar", "日程记录"],
  ["records", "records", "任务记录"],
  ["settings", "settings", "设置"],
];
export default function App() {
  const s = useStore();
  const [page, setPage] = useState("library"),
    [windowConfigRequest, setWindowConfigRequest] = useState(0),
    [modal, setModal] = useState<"learn" | "test" | "about" | null>(null),
    [book, setBook] = useState<Book | null>(null),
    [record, setRecord] = useState<RecordItem | null>(null),
    [retest, setRetest] = useState<(RetestSelection & { book: Book }) | null>(null),
    [locatedRecordId, setLocatedRecordId] = useState(""),
    [confirm, setConfirm] = useState<{
      title: string;
      body: string;
      action: () => void;
    } | null>(null),
    [toast, setToast] = useState(""),
    [saveError, setSaveError] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMini = location.hash === "#mini";
  function notify(text: string) {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  }
  function start(mode: "learn" | "test") {
    if (document.querySelector("dialog:modal > .retest-form")) return;
    const current = getState().session;
    if (current && current.phase !== "done") {
      if (current.mode === mode) {
        openMini();
        return;
      }
    }
    if (!getState().books.length) {
      notify("请先创建词库");
      return;
    }
    setModal(mode);
  }
  const actions: Actions = {
    start,
    book: setBook,
    report: (r, fromCalendar = false) => {
      if (!fromCalendar) setPage("records");
      setRecord(r);
    },
    toast: notify,
    confirm: (title, body, action) => setConfirm({ title, body, action }),
  };
  useEffect(() => {
    if (!isMini)
      void window.desktop?.startupNotice().then((message) => {
        if (message) notify(message);
      });
    const handle = (action: string) => {
      const state = getState();
      if (action.startsWith("conflict:"))
        notify("快捷键被占用，请在设置中更换");
      if (action === "learn") start("learn");
      if (action === "test") start("test");
      if (action.startsWith("report:")) {
        const r = state.records.find((x) => x.id === action.slice(7));
        if (r) {
          setPage("records");
          setRecord(r);
        }
      }
    };
    const off = window.desktop?.onAction(handle);
    const message = (event: MessageEvent) => {
      if (event.origin === location.origin && event.data?.type === "report")
        handle(`report:${event.data.id}`);
    };
    const fail = () => setSaveError(true);
    window.addEventListener("message", message);
    window.addEventListener("save-error", fail);
    return () => {
      off?.();
      window.removeEventListener("message", message);
      window.removeEventListener("save-error", fail);
    };
  }, []);
  useEffect(() => {
    if (window.desktop) return;
    const key = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey) return;
      if ((e.target as HTMLElement).closest(".shortcut.editing")) return;
      const shortcut = chordFromEvent(e);
      const action = Object.entries(getState().shortcuts).find(
        ([, v]) => v === shortcut,
      )?.[0];
      if (!action) return;
      e.preventDefault();
      if (action.startsWith("conflict:"))
        notify("快捷键被占用，请在设置中更换");
      if (action === "learn") start("learn");
      if (action === "test") start("test");
      if (action === "pinMain") toggleWindowPin("main");
      if (action === "pinMini") toggleWindowPin("mini");
      if (action === "hideMini") openMini();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const saveNotice = saveError ? (
    <div
      className={`save-error${isMini ? " mini-save-error" : ""}`}
      role="alert"
    >
      进度保存失败
      <button
        onClick={() => {
          update((x) => ({ ...x }));
          setSaveError(false);
        }}
      >
        重试
      </button>
      <details>
        <summary>详情</summary>请检查应用的数据目录是否可写。
      </details>
    </div>
  ) : null;
  if (isMini)
    return (
      <MiniFrame>
        <Mini />
        {saveNotice}
      </MiniFrame>
    );
  const selected = s.books.find((b) => b.id === s.selected) || s.books[0];
  const reportBook = s.books.find((b) => b.id === record?.bookId);
  const activeTask = s.session?.phase !== "done" ? s.session : null;
  const activeLearning = activeTask?.mode === "learn" ? activeTask : null;
  const taskName = activeTask?.mode === "test" ? "测试" : "学习";
  return (
    <ActionContext value={actions}>
      <div className={`app-shell ${s.collapsed ? "sidebar-collapsed" : ""}`}>
        <header className="titlebar">
          <div className="title-brand">
            <span className="brand-mark">W.</span>
            <span>word-lapace</span>
            <IconButton
              name="info"
              label="关于 word-lapace"
              onClick={() => setModal("about")}
            />
          </div>
          <div className="titlebar-right">
            <div className="titlebar-study-actions">
              <button
                className="button secondary"
                onClick={() => start("test")}
              >
                <Icon name="test" size={15} />
                {activeTask?.mode === "test" ? "继续测试" : "测试"}
              </button>
              <button className="button primary" onClick={() => start("learn")}>
                <Icon name="play" size={14} />
                {activeLearning ? "继续学习" : "学习"}
              </button>
            </div>
            <Select
              className="current-book-select"
              label="当前词库"
              value={s.selected}
              searchPlaceholder="搜索词库名称"
              onChange={selectBook}
              options={s.books.map((b) => ({
                value: b.id,
                label: b.name,
                keywords: `${b.cover} ${b.lang}`,
                meta: b.lang,
              }))}
            />
            <span className="title-divider" />
            <IconButton
              name="minus"
              label="最小化主窗口"
              onClick={() =>
                window.desktop
                  ? void window.desktop.command("minimize")
                  : notify("桌面版可最小化窗口")
              }
            />
          </div>
        </header>
        <div className="app-body">
          <aside className="sidebar">
            <div className="sidebar-upper">
              <nav aria-label="主导航">
                {navs.map(([id, icon, label]) => (
                  <button
                    key={id}
                    className={`nav-item ${page === id ? "active" : ""}`}
                    onClick={() => {
                      if (id === "settings") setWindowConfigRequest(0);
                      setPage(id);
                    }}
                    title={s.collapsed ? label : undefined}
                    aria-current={page === id ? "page" : undefined}
                  >
                    <Icon name={icon} size={19} />
                    <span>{label}</span>
                    {page === id ? <span className="nav-active-dot" /> : null}
                  </button>
                ))}
              </nav>
            </div>
            <div className="sidebar-bottom">
              {activeTask ? (
                <button
                  className="ongoing-task"
                  aria-label={taskName + "进行中，打开小窗口"}
                  title={taskName + "进行中 · " + activeTask.bookName}
                  onClick={openMini}
                >
                  <Icon
                    name={activeTask.mode === "test" ? "test" : "play"}
                    size={16}
                  />
                  <span className="ongoing-task-copy">
                    <strong>{taskName}</strong>
                    <span className="ongoing-task-status">进行中</span>
                    <small>{activeTask.bookName}</small>
                  </span>
                  <span className="ongoing-task-arrow">
                    <Icon name="arrow" size={15} />
                  </span>
                </button>
              ) : null}
              <button
                className="sidebar-tool"
                aria-label={s.collapsed ? "展开导航" : "收起导航"}
                onClick={() =>
                  update((x) => ({ ...x, collapsed: !x.collapsed }))
                }
              >
                <Icon name="collapse" size={18} />
                <span>收起导航</span>
              </button>
            </div>
          </aside>
          <main id="main-content" className={`main-content page-${page}`}>
            <Suspense
              fallback={
                <div className="loading-state">
                  <span className="spinner" />
                  加载页面
                </div>
              }
            >
              {page === "library" ? (
                <Library />
              ) : page === "calendar" ? (
                <Calendar />
              ) : page === "records" ? (
                <Records
                  focusId={locatedRecordId}
                  onLocated={() => setLocatedRecordId("")}
                />
              ) : (
                <Settings windowConfigRequest={windowConfigRequest} />
              )}
            </Suspense>
          </main>
        </div>
        <footer className="statusbar">
          <div className="statusbar-controls">
            <IconButton
              name="pin"
              label="切换主窗口置顶"
              active={s.windowPins.main}
              onClick={() => toggleWindowPin("main")}
            />
            <span className="status-separator" />
            <button
              className="opacity-status"
              aria-label={`调整主窗口透明度，当前不透明度 ${Math.round(s.windowAppearance.main.opacity * 100)}%`}
              title={`背景不透明度 ${Math.round(s.windowAppearance.main.opacity * 100)}%`}
              onClick={() => {
                setWindowConfigRequest((value) => value + 1);
                setPage("settings");
              }}
            >
              <strong>透明度</strong>
              <span
                className="opacity-meter"
                aria-hidden="true"
                style={
                  {
                    "--opacity-fill": `${s.windowAppearance.main.opacity * 100}%`,
                  } as CSSProperties
                }
              >
                <i />
              </span>
            </button>
            {!window.desktop ? (
              <button
                className="preview-mini-link"
                onClick={() => {
                  if (!s.session) start("learn");
                  else openMini();
                }}
              >
                打开小窗
                <Icon name="external-link" size={12} />
              </button>
            ) : null}
          </div>
        </footer>
        {toast ? (
          <div className="toast" role="status">
            <Icon name="check" size={15} />
            {toast}
          </div>
        ) : null}
        {saveNotice}
      </div>
      {modal === "learn" || modal === "test" ? (
        <StartDialog
          mode={modal}
          book={selected}
          onClose={() => setModal(null)}
          notify={notify}
        />
      ) : null}
      {modal === "about" ? (
        <Modal title="关于 word-lapace" onClose={() => setModal(null)}>
          <div className="modal-body about-body">
            <span className="large-mark">W.</span>
            <h3>word-lapace</h3>
            <p>利用零碎时间学习、复习和测试单词。</p>
            <details className="disclosure">
              <summary>版本与数据</summary>
              <p>版本 {appVersion}</p>
              <p>
                学习进度、任务和设置保存在应用目录的 data 文件夹中，使用本地
                JSON 存储。导入词库保存为副本，不修改来源文件。
              </p>
              <p>关闭窗口只隐藏；退出应用请使用托盘菜单中的“退出”。</p>
            </details>
          </div>
        </Modal>
      ) : null}
      {book ? <BookDialog book={book} onClose={() => setBook(null)} /> : null}
      {record ? (
        <RecordDialog
          record={displayRecords(s).find((r) => r.id === record.id) || record}
          onClose={() => setRecord(null)}
          onRetest={
            reportBook
              ? (selection) => setRetest({ ...selection, book: reportBook })
              : undefined
          }
          onLocate={
            page === "calendar"
              ? () => {
                  const id = record.id;
                  setLocatedRecordId(id);
                  setPage("records");
                  setRecord(null);
                }
              : undefined
          }
        />
      ) : null}
      {retest ? (
        <StartDialog
          mode="test"
          book={retest.book}
          retest={retest}
          onClose={() => setRetest(null)}
          onStarted={() => setRecord(null)}
          notify={notify}
        />
      ) : null}
      {confirm ? (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <div className="modal-body danger-body">
            <span className="danger-icon">
              <Icon name="warning" size={23} />
            </span>
            <p>{confirm.body}</p>
          </div>
          <div className="modal-footer">
            <button
              autoFocus
              className="button secondary"
              onClick={() => setConfirm(null)}
            >
              取消
            </button>
            <button
              className="button danger"
              onClick={() => {
                confirm.action();
                setConfirm(null);
                notify("操作已完成");
              }}
            >
              确认操作
            </button>
          </div>
        </Modal>
      ) : null}
    </ActionContext>
  );
}
function StartDialog({
  mode,
  book,
  retest,
  onClose,
  onStarted,
  notify,
}: {
  mode: "learn" | "test";
  book: Book;
  retest?: RetestSelection;
  onClose: () => void;
  onStarted?: () => void;
  notify: (text: string) => void;
}) {
  const s = useStore(),
    [fresh, setFresh] = useState(s.learningDefaults.newCount),
    [review, setReview] = useState(s.learningDefaults.reviewCount),
    [scope, setScope] = useState("已学词汇"),
    [order, setOrder] = useState(mode === "learn" ? "顺序学习" : "乱序测试"),
    [direction, setDirection] = useState(retest?.direction ?? "foreign"),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const cancel = useRef(false);
  const active = s.session?.phase === "done" ? null : s.session;
  const current = retest
    ? book
    : s.books.find((b) => b.id === s.selected) || book;
  const title = retest
    ? "测试筛选词"
    : mode === "learn" ? "开始一轮学习" : "开始独立测试";
  function close() {
    cancel.current = true;
    onClose();
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError("");
    if (mode === "learn" && fresh + review === 0) {
      setError("请至少选择 1 个新词或复习词");
      return;
    }
    setLoading(true);
    try {
      let words = await loadWords(current.id);
      if (cancel.current) return;
      const latest = getState();
      if (!retest && latest.selected !== current.id) {
        setLoading(false);
        setError("词库已切换，请重新开始");
        return;
      }
      if (retest) {
        const currentWords = new Map(words.map((word) => [word.id, word]));
        words = retest.wordIds.flatMap((id) => currentWords.get(id) ?? []);
        if (
          !latest.books.some((item) => item.id === current.id) ||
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
      const session = createSession(
        current,
        words,
        latest.progress,
        mode,
        fresh,
        review,
        retest ? `报告筛选 · ${retest.filter}` : scope,
        order,
        direction,
        latest.learningChecks,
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
        setError("无法读取词库，请重试");
        setLoading(false);
      }
    }
  }
  return (
    <Modal title={title} onClose={close}>
      <form onSubmit={submit} className={retest ? "retest-form" : undefined}>
        <div className="modal-body form-stack">
          <div className="start-book-preview">
            <Cover book={current} small />
            <div>
              <strong>{current.name}</strong>
              <small>
                {retest
                  ? `${retest.filter} · ${retest.wordIds.length} 词`
                  : mode === "learn"
                    ? s.learningChecks.length
                      ? `学习检验 · 每词 ${checkDirections(s.learningChecks).length} 题`
                      : "本轮跳过学习检验"
                    : "每个词只作答一次"}
              </small>
            </div>
          </div>
          {!retest ? (
            <label>
              词库
              <Select
                label="词库"
                disabled={loading}
                value={s.selected}
                searchPlaceholder="搜索词库名称"
                onChange={selectBook}
                options={s.books.map((b) => ({
                  value: b.id,
                  label: b.name,
                  keywords: `${b.cover} ${b.lang}`,
                  meta: b.lang,
                }))}
              />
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
                  value={fresh}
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
                  value={review}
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
                      ([value, label]) => ({ value, label }),
                    )}
                  />
                </label>
              </div>
            </>
          )}
          {retest && active ? (
            <p className="retest-notice">
              开始后会中止当前{active.mode === "learn" ? "学习" : "测试"}，已完成的进度和作答会保存。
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
            </div>
          ) : null}
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            {loading ? "取消读取" : "取消"}
          </button>
          <button className="button primary" disabled={loading}>
            {loading ? "读取中…" : mode === "learn" ? "开始学习" : "开始测试"}
            {!loading ? <Icon name="arrow" size={16} /> : null}
          </button>
        </div>
      </form>
    </Modal>
  );
}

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
import Library from "./Library";
import { BookDialog } from "./BookDialog";
import { StartDialog } from "./StartDialog";
import { RecordDialog, type RetestSelection } from "./records/RecordDialog";
import { displayRecords } from "./records/queries";
import Mini from "./Mini";
import MiniFrame from "./MiniFrame";
import {
  type Book,
  type ScopeBook,
  describeGroup,
  type RecordItem,
} from "./model";
import {
  getState,
  retrySave,
  useSaveError,
  openMini,
  toggleWindowPin,
  update,
  useStore,
} from "./store";
import { findScope } from "./state/catalog";
import { chordFromEvent } from "./preferences";
import { Icon, IconButton, Modal } from "./ui";
import { ScopeSelect } from "./ScopeSelect";
const Records = lazy(() => import("./Records"));
const Calendar = lazy(() => import("./records/Calendar"));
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
    [retest, setRetest] = useState<
      (RetestSelection & { book: ScopeBook }) | null
    >(null),
    [locatedRecordId, setLocatedRecordId] = useState(""),
    [confirm, setConfirm] = useState<{
      title: string;
      body: string;
      action: () => void;
    } | null>(null),
    [toast, setToast] = useState("");
  const saveError = useSaveError();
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
      if (action === "pin-save-failed") notify("置顶保存失败，请重试");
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

    window.addEventListener("message", message);

    return () => {
      off?.();
      window.removeEventListener("message", message);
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
      数据保存失败
      <button onClick={retrySave}>重试</button>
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
  const selected = findScope(s, s.selected) || s.books[0];
  const reportBook = record?.group
    ? describeGroup(record.bookId, record.bookName, record.group.members)
    : s.books.find((b) => b.id === record?.bookId);
  const activeTask = s.session?.phase !== "done" ? s.session : null;
  const activeLearning = activeTask?.mode === "learn" ? activeTask : null;
  const taskName = activeTask?.mode === "test" ? "测试" : "学习";
  return (
    <ActionContext value={actions}>
      <div className={`app-shell ${s.collapsed ? "sidebar-collapsed" : ""}`}>
        <header className="titlebar">
          <div className="title-brand">
            <span className="brand-mark">W.</span>
            <span>word-laplace</span>
            <IconButton
              name="info"
              label="关于 word-laplace"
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
            <ScopeSelect className="current-book-select" label="当前词库" />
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
        <Modal title="关于 word-laplace" onClose={() => setModal(null)}>
          <div className="modal-body about-body">
            <span className="large-mark">W.</span>
            <h3>word-laplace</h3>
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

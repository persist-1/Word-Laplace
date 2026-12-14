const {
  app,
  BrowserWindow,
  ipcMain,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  screen,
  dialog,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { readState, writeState } = require("./state-file.cjs");
const { applyStateChanges } = require("./state-update.cjs");
const miniSize = require("../shared/mini-window.json");
const root = path.resolve(__dirname, "..");
const appDirectory = app.isPackaged ? path.dirname(process.execPath) : root;
const checkId = process.argv
  .find((arg) => arg.startsWith("--laplace-check-instance="))
  ?.split("=")[1];
if (checkId && !/^[a-zA-Z0-9-]+$/.test(checkId))
  throw new Error("Invalid check instance");
const runtime = checkId
  ? path.join(os.tmpdir(), "word-laplace-check", checkId)
  : path.resolve(
      appDirectory,
      process.env.LAPACE_RUNTIME || process.env.LAPACE_DEMO_RUNTIME || "data",
    );
app.setName("word-laplace");
if (process.platform === "win32")
  app.setAppUserModelId("com.word-laplace.desktop");
for (const dir of ["", "profile", "session", "logs", "temp", "crashes"])
  fs.mkdirSync(path.join(runtime, dir), { recursive: true });
app.setPath("appData", runtime);
app.setPath("userData", path.join(runtime, "profile"));
app.setPath("sessionData", path.join(runtime, "session"));
app.setPath("temp", path.join(runtime, "temp"));
app.setPath("crashDumps", path.join(runtime, "crashes"));
app.setAppLogsPath(path.join(runtime, "logs"));
app.commandLine.appendSwitch("disable-http-cache");
// Acquire the profile lock before reading state or creating windows/shortcuts.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}
const stateFile = path.join(runtime, "state.json");
let state = null;
let recovered = false;
try {
  ({ state, recovered } = readState(stateFile));
} catch (error) {
  dialog.showErrorBox("无法读取学习数据", error.message);
  app.exit(1);
  return;
}
if (!state && !app.isPackaged && process.env.LAPACE_TEST_SEED === "1")
  state = require("../tests/fixtures/state.cjs")();
const iconPath = path.join(root, "dist/app-icon.png");
let main, mini, tray;
let miniResize;
let quitting = false;
app.on("second-instance", () => {
  if (!app.isReady()) {
    app.whenReady().then(showMain);
    return;
  }
  showMain();
  if (main && !main.isFocused()) main.flashFrame(true);
});
const shortcutDefinitions = require("../shared/shortcuts.json");
const shortcutKey = ({ id, keys }) => state?.shortcuts?.[id] || keys;
const shortcuts = () =>
  Object.fromEntries(
    shortcutDefinitions.map((item) => [item.id, shortcutKey(item)]),
  );
const pins = () =>
  state?.windowPins || { main: Boolean(state?.pin), mini: Boolean(state?.pin) };
function setPinned(win, value) {
  // On Windows, placing a topmost window behind a non-topmost taskbar can
  // remove its topmost flag. Keep topmost ordering independent of the taskbar.
  win.setAlwaysOnTop(
    Boolean(value),
    process.platform === "win32" ? "normal" : "floating",
  );
}
function keepInTray(win) {
  win.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      win.hide();
    }
  });
}
let activeShortcuts = null;
// Never publish a snapshot that failed to reach disk.
function commit(next) {
  writeState(stateFile, next);
  state = next;
}
function broadcast() {
  for (const win of BrowserWindow.getAllWindows())
    win.webContents.send("state:update", state);
}
function load(win, hash = "") {
  const url = process.env.LAPACE_DEV_URL;
  if (url) win.loadURL(url + hash);
  else
    win.loadFile(path.join(root, "dist/index.html"), {
      hash: hash.replace("#", ""),
    });
}
function showMain() {
  if (main && !main.isDestroyed()) {
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
  }
}
function miniResizeOrigin(corner) {
  const bounds = mini.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const sx = corner.endsWith("e") ? 1 : -1;
  const sy = corner.startsWith("s") ? 1 : -1;
  const x = bounds.x + (sx < 0 ? bounds.width : 0);
  const y = bounds.y + (sy < 0 ? bounds.height : 0);
  return {
    sx,
    sy,
    x,
    y,
    scale: bounds.width / miniSize.width,
    max: Math.min(
      miniSize.maxScale,
      (sx > 0 ? area.x + area.width - x : x - area.x) / miniSize.width,
      (sy > 0 ? area.y + area.height - y : y - area.y) / miniSize.height,
    ),
  };
}
function resizeMini(origin, scale) {
  // Each step is 7 × 3 DIPs, so both dimensions always retain the same ratio.
  const unit = Math.max(
    Math.round(miniSize.minScale * 80),
    Math.min(Math.floor(origin.max * 80), Math.round(scale * 80)),
  );
  const width = unit * 7;
  const height = unit * 3;
  const x = origin.x - (origin.sx < 0 ? width : 0);
  const y = origin.y - (origin.sy < 0 ? height : 0);
  const current = mini.getBounds();
  if (
    current.width !== width ||
    current.height !== height ||
    current.x !== x ||
    current.y !== y
  )
    mini.setBounds({ x, y, width, height });
}
function dragMini() {
  if (!miniResize) return;
  const point = screen.getCursorScreenPoint();
  const dx = (point.x - miniResize.point.x) * miniResize.sx;
  const dy = (point.y - miniResize.point.y) * miniResize.sy;
  const { width, height } = miniSize;
  resizeMini(
    miniResize,
    miniResize.scale + (dx * width + dy * height) / (width ** 2 + height ** 2),
  );
}
function openMini() {
  if (!mini || mini.isDestroyed()) {
    const bounds = screen.getPrimaryDisplay().workArea;
    mini = new BrowserWindow({
      width: miniSize.width,
      height: miniSize.height,
      x: Math.max(bounds.x, bounds.x + bounds.width - 600),
      y: Math.max(bounds.y, bounds.y + bounds.height - 290),
      frame: false,
      resizable: false,
      skipTaskbar: true,
      show: false,
      transparent: true,
      backgroundColor: "#00000000",
      icon: iconPath,
      alwaysOnTop: pins().mini,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    setPinned(mini, pins().mini);
    for (const event of ["blur", "hide", "minimize", "closed"])
      mini.on(event, () => {
        miniResize = null;
      });
    keepInTray(mini);
    mini.once("ready-to-show", () => mini.show());
    load(mini, "#mini");
  } else {
    if (mini.isMinimized()) mini.restore();
    mini.show();
    mini.focus();
  }
}
function visibility(which) {
  const win = which === "main" ? main : mini;
  if (!win || win.isDestroyed()) {
    if (which === "mini") openMini();
    return;
  }
  if (win.isVisible() && !win.isMinimized()) win.hide();
  else {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}
function applyPin(which) {
  if (!["main", "mini"].includes(which) || !state) return;
  const next = { ...state, windowPins: { ...pins(), [which]: !pins()[which] } };
  const win = which === "main" ? main : mini;
  if (win && !win.isDestroyed()) {
    setPinned(win, next.windowPins[which]);
    next.windowPins[which] = win.isAlwaysOnTop();
  }
  try {
    commit(next);
  } catch {
    if (win && !win.isDestroyed()) setPinned(win, pins()[which]);
    main?.webContents.send("action", "pin-save-failed");
    return;
  }
  broadcast();
}
function action(name) {
  showMain();
  main.webContents.send("action", name);
}
function registerShortcuts() {
  globalShortcut.unregisterAll();
  activeShortcuts = shortcuts();
  for (const [id, key] of Object.entries(activeShortcuts)) {
    let registered;
    try {
      registered = globalShortcut.register(key, () => {
        if (id === "hideMain") visibility("main");
        else if (id === "hideMini") visibility("mini");
        else if (id === "pinMain") applyPin("main");
        else if (id === "pinMini") applyPin("mini");
        else action(id);
      });
    } catch {
      registered = false;
    }
    if (!registered && main) main.webContents.send("action", `conflict:${id}`);
  }
  updateTray();
}
function updateTray() {
  if (!tray) return;
  const keys = shortcuts();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "快速开始学习",
        accelerator: keys.learn,
        click: () => action("learn"),
      },
      {
        label: "快速开始测试",
        accelerator: keys.test,
        click: () => action("test"),
      },
      { type: "separator" },
      {
        label: "显示／隐藏主窗口",
        accelerator: keys.hideMain,
        click: () => visibility("main"),
      },
      {
        label: "显示／隐藏小窗口",
        accelerator: keys.hideMini,
        click: () => visibility("mini"),
      },
      { type: "separator" },
      { label: "退出", click: () => app.quit() },
    ]),
  );
}
app.whenReady().then(() => {
  main = new BrowserWindow({
    width: 1120,
    height: 630,
    minWidth: 960,
    minHeight: 540,
    frame: false,
    show: false,
    skipTaskbar: true,
    transparent: true,
    backgroundColor: "#00000000",
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  main.setAspectRatio(16 / 9);
  setPinned(main, pins().main);
  keepInTray(main);
  main.on("focus", () => main.flashFrame(false));
  main.once("ready-to-show", () => main.show());
  load(main);
  const image = nativeImage.createFromPath(path.join(root, "dist/tray.png"));
  tray = new Tray(image.resize({ width: 20, height: 20 }));
  tray.setToolTip("word-laplace");
  tray.on("double-click", showMain);
  registerShortcuts();
});
ipcMain.handle("state:load", () => state);
ipcMain.handle("startup:notice", () => {
  const notice = recovered ? "已从备份恢复学习数据" : null;
  recovered = false;
  return notice;
});
ipcMain.handle("wordbook:choose-file", async (event) => {
  const parent = BrowserWindow.fromWebContents(event.sender);
  try {
    const result = await dialog.showOpenDialog(parent, {
      title: "导入词库",
      properties: ["openFile"],
      filters: [{ name: "JSON 词库", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePaths.length)
      return { status: "canceled" };
    const chosen = result.filePaths[0];
    if (path.extname(chosen).toLowerCase() !== ".json")
      return {
        status: "error",
        reason: "文件类型不支持，请选择 .json 词库文件",
      };
    const content = new TextDecoder("utf-8", { fatal: true }).decode(
      await fs.promises.readFile(chosen),
    );
    return { status: "chosen", fileName: path.basename(chosen), content };
  } catch (error) {
    return {
      status: "error",
      reason:
        error.code === "ERR_ENCODING_INVALID_ENCODED_DATA"
          ? "文件不是有效的 UTF-8 JSON，请另存为 UTF-8 后重试"
          : error.code === "EACCES" || error.code === "EPERM"
            ? "无法读取文件，请检查读取权限后重试"
            : "无法读取文件，请确认文件仍然存在且可以打开",
    };
  }
});
ipcMain.handle("state:save", (event, value, previous) => {
  const next =
    state && previous?.version === 1
      ? applyStateChanges(state, value, previous)
      : value;
  commit(next);
  // A delayed save or retry may complete after the editor resumed the old keys.
  if (
    activeShortcuts &&
    shortcutDefinitions.some(
      (item) => activeShortcuts[item.id] !== shortcutKey(item),
    )
  )
    registerShortcuts();
  for (const win of BrowserWindow.getAllWindows())
    if (win.webContents.id !== event.sender.id)
      win.webContents.send("state:update", state);
  return state;
});
ipcMain.handle("window:command", (event, name, value) => {
  if (typeof name === "string" && name.startsWith("mini-resize-")) {
    if (
      !mini ||
      mini.isDestroyed() ||
      event.sender !== mini.webContents ||
      !mini.isVisible() ||
      mini.isMinimized()
    )
      return;
    if (
      name === "mini-resize-start" &&
      ["se", "sw", "ne", "nw"].includes(value)
    )
      miniResize = {
        ...miniResizeOrigin(value),
        point: screen.getCursorScreenPoint(),
      };
    if (name === "mini-resize-move" || name === "mini-resize-end") dragMini();
    if (name === "mini-resize-end" || name === "mini-resize-cancel")
      miniResize = null;
    if (name === "mini-resize-step" && [-1, 0, 1].includes(value)) {
      const origin = ["se", "sw", "ne", "nw"]
        .map(miniResizeOrigin)
        .reduce((best, item) => (item.max > best.max ? item : best));
      resizeMini(origin, value === 0 ? 1 : origin.scale + value * 0.05);
    }
    return;
  }
  if (name === "mini") openMini();
  if (name === "minimize")
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  if (name === "hideMain") visibility("main");
  if (name === "hideMini") visibility("mini");
  if (name === "pin") applyPin(value);
  if (name === "resize" && value) {
    const width = Math.max(960, Number(value.width) || 1120);
    main.setSize(width, Math.round((width * 9) / 16));
  }
  if (name === "shortcuts") registerShortcuts();
  if (name === "pause-shortcuts") {
    activeShortcuts = null;
    globalShortcut.unregisterAll();
  }
  if (name === "report") {
    showMain();
    main.webContents.send("action", `report:${value}`);
  }
});
app.on("before-quit", () => {
  quitting = true;
  globalShortcut.unregisterAll();
});
app.on("window-all-closed", () => {});

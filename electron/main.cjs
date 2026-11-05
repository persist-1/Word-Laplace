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
const root = path.resolve(__dirname, "..");
const appDirectory = app.isPackaged ? path.dirname(process.execPath) : root;
const checkId = process.argv
  .find((arg) => arg.startsWith("--laplace-check-instance="))
  ?.split("=")[1];
if (checkId && !/^[a-zA-Z0-9-]+$/.test(checkId))
  throw new Error("Invalid check instance");
const runtime = checkId
  ? path.join(os.tmpdir(), "word-lapace-check", checkId)
  : path.resolve(
      appDirectory,
      process.env.LAPACE_RUNTIME || process.env.LAPACE_DEMO_RUNTIME || "data",
    );
app.setName("word-lapace");
if (process.platform === "win32")
  app.setAppUserModelId("com.word-lapace.desktop");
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
const shortcuts = () =>
  Object.fromEntries(
    shortcutDefinitions.map((item) => [
      item.id,
      state?.shortcuts?.[item.id] || item.keys,
    ]),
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
let shortcutStatus = {};
function persist() {
  if (!state) return;
  writeState(stateFile, state);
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
function openMini() {
  if (!mini || mini.isDestroyed()) {
    const bounds = screen.getPrimaryDisplay().workArea;
    mini = new BrowserWindow({
      width: 560,
      height: 240,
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
  state = { ...state, windowPins: { ...pins(), [which]: !pins()[which] } };
  const win = which === "main" ? main : mini;
  if (win && !win.isDestroyed()) {
    setPinned(win, state.windowPins[which]);
    state.windowPins[which] = win.isAlwaysOnTop();
  }
  persist();
  broadcast();
}
function action(name) {
  showMain();
  main.webContents.send("action", name);
}
function registerShortcuts() {
  globalShortcut.unregisterAll();
  shortcutStatus = {};
  const configured = shortcuts();
  for (const [id, key] of Object.entries(configured)) {
    try {
      shortcutStatus[id] = globalShortcut.register(key, () => {
        if (id === "hideMain") visibility("main");
        else if (id === "hideMini") visibility("mini");
        else if (id === "pinMain") applyPin("main");
        else if (id === "pinMini") applyPin("mini");
        else action(id);
      });
    } catch {
      shortcutStatus[id] = false;
    }
  }
  for (const [id, ok] of Object.entries(shortcutStatus))
    if (!ok && main) main.webContents.send("action", `conflict:${id}`);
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
  tray.setToolTip("word-lapace");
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
ipcMain.handle("state:save", (event, value) => {
  if (!value || value.version !== 1) throw new Error("Invalid demo state");
  state = value;
  persist();
  for (const win of BrowserWindow.getAllWindows())
    if (win.webContents.id !== event.sender.id)
      win.webContents.send("state:update", state);
});
ipcMain.handle("window:command", (event, name, value) => {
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
  if (name === "shortcuts") {
    registerShortcuts();
    return shortcutStatus;
  }
  if (name === "pause-shortcuts") globalShortcut.unregisterAll();
  if (name === "report") {
    showMain();
    main.webContents.send("action", `report:${value}`);
  }
  if (name === "shortcut-status") return shortcutStatus;
});
app.on("before-quit", () => {
  quitting = true;
  globalShortcut.unregisterAll();
  try {
    persist();
  } catch {}
});
app.on("window-all-closed", () => {});

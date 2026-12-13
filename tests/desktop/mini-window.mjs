import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "evidence/mini-window");
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "lapace-mini-"));
fs.mkdirSync(out, { recursive: true });
const env = { ...process.env, LAPACE_RUNTIME: runtime };
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "LAPACE_DEV_URL",
  "LAPACE_TEST_SEED",
])
  delete env[key];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const shot = (page, name) =>
  page.screenshot({ path: path.join(out, name + ".png") });
const errors = [];
let app, main, mini;

async function bounds() {
  return app.evaluate(({ BrowserWindow }) => {
    const windows = BrowserWindow.getAllWindows();
    const mini = windows.find((win) =>
      win.webContents.getURL().endsWith("#mini"),
    );
    return {
      mini: mini.getBounds(),
      main: windows.find((win) => win !== mini).getBounds(),
    };
  });
}

async function drag(corner, dx, dy) {
  const origin = (await bounds()).mini;
  const grip = await mini
    .locator(`.mini-grip[data-corner="${corner}"]`)
    .boundingBox();
  const points = await app.evaluate(
    ({ screen }, points) => points.map((p) => screen.dipToScreenPoint(p)),
    Array.from({ length: 9 }, (_, i) => ({
      x: Math.round(origin.x + grip.x + grip.width / 2 + (dx * i) / 8),
      y: Math.round(origin.y + grip.y + grip.height / 2 + (dy * i) / 8),
    })),
  );
  const move = ({ x, y }) => `[MiniDrag]::SetCursorPos(${x}, ${y}) | Out-Null`;
  const code = `
$ProgressPreference = "SilentlyContinue"
Add-Type @'
using System.Runtime.InteropServices;
public static class MiniDrag {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, System.UIntPtr extra);
}
'@
${move(points[0])}
Start-Sleep -Milliseconds 70
[MiniDrag]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
try {
  Start-Sleep -Milliseconds 110
  ${points
    .slice(1)
    .map((point) => move(point) + "\n  Start-Sleep -Milliseconds 45")
    .join("\n  ")}
} finally {
  [MiniDrag]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
}`;
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(code, "utf16le").toString("base64"),
    ],
    { timeout: 8000, windowsHide: true },
  );
}

async function layout() {
  return mini.evaluate(() => {
    const { width, height } = document
      .querySelector(".mini-shell")
      .getBoundingClientRect();
    return {
      width,
      height,
      header: document.querySelector(".mini-header").getBoundingClientRect()
        .height,
      pin:
        document
          .querySelector(".mini-actions .pin-toggle")
          ?.getBoundingClientRect().width ??
        document
          .querySelector('[aria-label="切换小窗口置顶"]')
          .getBoundingClientRect().width,
      viewport: [innerWidth, innerHeight],
      alpha: getComputedStyle(document.querySelector(".mini-shell"))
        .backgroundColor,
    };
  });
}
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1, `${actual} vs ${expected}`);
async function sidebar(mode) {
  const status = button(main, mode + "进行中，打开小窗口");
  await status.waitFor();
  assert.equal(await status.locator("strong").innerText(), mode);
  assert.ok(
    await status
      .locator("strong")
      .evaluate((el) => +getComputedStyle(el).fontWeight >= 700),
  );
  assert.equal(await status.locator(".ongoing-task-status").isVisible(), true);
  await shot(main, mode === "学习" ? "01-main-learn" : "06-main-test");
  await button(main, "收起导航").click();
  assert.equal(await status.isVisible(), true);
  assert.equal(await status.locator(".ongoing-task-status").isVisible(), false);
  assert.equal(await status.locator("strong").isVisible(), true);
  await shot(
    main,
    mode === "学习" ? "02-main-learn-compact" : "07-main-test-compact",
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith("#mini"))
      .hide(),
  );
  await status.press("Enter");
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith("#mini"))
        .isVisible(),
    ),
    true,
  );
  await button(main, "展开导航").click();
  await button(main, "继续" + mode).click();
}

async function checkEnd(mode) {
  assert.equal(
    await main.getByRole("button", { name: /^结束(学习|测试)$/ }).count(),
    0,
  );
  const end = button(mini.locator(".mini-actions"), "结束" + mode);
  assert.equal(
    await end.evaluate((el) =>
      el.nextElementSibling.getAttribute("aria-label"),
    ),
    "切换小窗口置顶",
  );
  return end;
}

try {
  app = await electron.launch({ args: [root], env });
  main = await app.firstWindow();
  main.on("pageerror", (error) => errors.push(error.message));
  await main.getByRole("heading", { name: "词库", exact: true }).waitFor();
  assert.equal(
    await main.locator("html").getAttribute("data-chinese-font"),
    "zhuque",
  );
  const open = app.waitForEvent("window");
  await button(main, "学习").click();
  const learn = main.getByRole("dialog", { name: "开始一轮学习" });
  await learn.getByLabel("新词数量").fill("2");
  await learn.getByLabel("复习数量").fill("0");
  await button(learn, "开始学习").click();
  mini = await open;
  mini.on("pageerror", (error) => errors.push(error.message));
  await mini.locator(".mini-word-line h1").waitFor();
  assert.equal(
    await mini.locator("html").getAttribute("data-chinese-font"),
    "zhuque",
  );
  await sidebar("学习");
  const endLearn = await checkEnd("学习");
  await app.evaluate(({ BrowserWindow, screen }) => {
    const mini = BrowserWindow.getAllWindows().find((win) =>
      win.webContents.getURL().endsWith("#mini"),
    );
    const area = screen.getPrimaryDisplay().workArea;
    mini.setPosition(area.x + 30, area.y + 30);
    mini.focus();
  });
  const initial = await bounds(),
    normal = await layout();
  assert.deepEqual(normal.viewport, [560, 240]);
  await shot(mini, "03-mini-original");
  await drag("se", -225, -96);
  await mini.waitForFunction(() => innerWidth === 350);
  const small = await bounds(),
    smallLayout = await layout();
  assert.deepEqual(
    [small.mini.x, small.mini.y],
    [initial.mini.x, initial.mini.y],
  );
  assert.equal(small.mini.height, 150);
  near(smallLayout.header, normal.header * 0.625);
  near(smallLayout.pin, normal.pin * 0.625);
  assert.equal(smallLayout.alpha, normal.alpha);
  await shot(mini, "04-mini-small");
  await mini.locator(".rate-button.rate-3").click();
  await mini.waitForFunction(() =>
    document.querySelector(".mini-progress-line").innerText.includes("1"),
  );
  await drag("se", 415, 178);
  await mini.waitForFunction(() => innerWidth > 750);
  const large = await bounds(),
    largeLayout = await layout();
  assert.ok(large.mini.width <= 1120);
  assert.equal(large.mini.width * 3, large.mini.height * 7);
  near(largeLayout.header, (normal.header * large.mini.width) / 560);
  near(largeLayout.pin, (normal.pin * large.mini.width) / 560);
  assert.deepEqual(large.main, initial.main);
  await shot(mini, "05-mini-large");
  await drag("nw", 175, 75);
  await mini.waitForFunction((w) => innerWidth < w, large.mini.width);
  const reverse = await bounds();
  assert.equal(
    reverse.mini.x + reverse.mini.width,
    large.mini.x + large.mini.width,
  );
  assert.equal(
    reverse.mini.y + reverse.mini.height,
    large.mini.y + large.mini.height,
  );
  const resizeKey = mini.locator('.mini-grip[data-corner="se"]');
  await resizeKey.press("ArrowUp");
  await mini.waitForFunction((w) => innerWidth > w, reverse.mini.width);
  await resizeKey.press("Home");
  await mini.waitForFunction(() => innerWidth === 560);
  await endLearn.click();
  await mini.getByRole("heading", { name: "本轮学习已结束" }).waitFor();
  await button(main, "学习进行中，打开小窗口").waitFor({ state: "hidden" });
  await button(main, "学习").waitFor();

  await button(main, "测试").click();
  const test = main.getByRole("dialog", { name: "开始独立测试" });
  await test.getByRole("combobox", { name: "词汇范围" }).click();
  await main.getByRole("option", { name: "全部词汇", exact: true }).click();
  await button(test, "开始测试").click();
  const endTest = await checkEnd("测试");
  await sidebar("测试");
  await mini.locator('.mini-answer-bar[aria-busy="false"]').waitFor();
  await shot(mini, "08-mini-test");
  await mini.locator(".quiz-answers button").first().click();
  await endTest.click();
  await mini.getByRole("heading", { name: "本次测试已结束" }).waitFor();
  await button(main, "测试进行中，打开小窗口").waitFor({ state: "hidden" });
  await button(main, "测试").waitFor();
  const state = await main.evaluate(() => window.desktop.load());
  const record = state.records.find((record) => record.id === state.session.id);
  assert.equal(record.status, "提前结束");
  assert.equal(
    record.answers.filter(({ result }) => result !== "unanswered").length,
    1,
  );
  assert.equal(record.answers.length, record.total);
  assert.ok(record.total > 1);
  await shot(mini, "09-mini-test-ended");
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify(
      {
        nativeDrag: {
          original: initial.mini,
          small: small.mini,
          large: large.mini,
          reverse: reverse.mini,
        },
        independentMain: initial.main,
        verified: [
          "task labels and reopening in both sidebar modes",
          "mini-only settlement and saved answer",
          "default Zhuque",
          "native corner dragging and keyboard restore",
          "proportional controls and unchanged background alpha",
        ],
      },
      null,
      2,
    ),
  );
  console.log("小窗等比拖动、任务入口、结束位置和默认字体通过。");
} finally {
  await app?.close();
}

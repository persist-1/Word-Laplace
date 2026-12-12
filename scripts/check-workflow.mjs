import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, ".."),
  out = path.join(root, "evidence/workflow");
fs.mkdirSync(out, { recursive: true });
const env = {
  ...process.env,
  LAPACE_TEST_SEED: "1",
  LAPACE_DEMO_RUNTIME: `.runtime/workflow-${Date.now()}`,
  TEMP: path.join(root, ".temp"),
  TMP: path.join(root, ".temp"),
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.LAPACE_DEV_URL;
process.env.TEMP = env.TEMP;
process.env.TMP = env.TMP;
let app = await electron.launch({ args: [root], env }),
  page,
  mini;
const errors = [],
  checks = [];
const saved = () => page.evaluate(() => window.desktop.load());
async function waitState(predicate) {
  for (let i = 0; i < 60; i++) {
    const state = await saved();
    if (predicate(state)) return state;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("State did not reach expected result");
}
async function shot(name, target = page) {
  await target.locator(".toast").waitFor({ state: "hidden" });
  await target.screenshot({
    animations: "disabled",
    path: path.join(out, `${name}.png`),
  });
}
async function choose(label, text, query = text) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page
    .locator(".select-popover:popover-open")
    .getByRole("textbox", { name: `搜索${label}`, exact: true })
    .fill(query);
  await page.getByRole("option", { name: text, exact: true }).click();
}
async function settings(tab) {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: tab, exact: true }).click();
}
async function filterRecords({ status = "全部状态", type = "全部记录" } = {}) {
  await page.getByRole("button", { name: "筛选任务记录", exact: true }).click();
  await choose("记录时间", "全部时间");
  for (const value of ["进行中", "已完成", "提前结束", "已中止"])
    await page
      .getByRole("checkbox", { name: value, exact: true })
      .setChecked(status === "全部状态" || status === value);
  for (const value of ["学习", "测试"])
    await page
      .getByRole("checkbox", { name: value, exact: true })
      .setChecked(
        type === "全部记录" ||
          type === (value === "学习" ? "学习记录" : "测试记录"),
      );
  await page.getByRole("button", { name: "应用筛选", exact: true }).click();
}
async function native() {
  return app.evaluate(({ BrowserWindow }) =>
    Object.fromEntries(
      BrowserWindow.getAllWindows().map((win) => [
        win.webContents.getURL().endsWith("#mini") ? "mini" : "main",
        {
          id: win.id,
          pin: win.isAlwaysOnTop(),
          minimized: win.isMinimized(),
          visible: win.isVisible(),
        },
      ]),
    ),
  );
}
async function waitNative(predicate) {
  let last;
  for (let i = 0; i < 60; i++) {
    const state = await native();
    last = state;
    if (predicate(state)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(
    `Window state did not reach expected result: ${JSON.stringify(last)}`,
  );
}
async function restoreWindows() {
  await app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.restore();
      win.show();
    }
  });
}
async function start(mode, fresh = 2, review = 0) {
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page
    .getByRole("button", {
      name: mode === "learn" ? "学习" : "测试",
      exact: true,
    })
    .click();
  if (mode === "learn") {
    await page.getByLabel("新词数量", { exact: true }).fill(String(fresh));
    await page.getByLabel("复习数量", { exact: true }).fill(String(review));
  }
  await page
    .getByRole("button", {
      name: mode === "learn" ? "开始学习" : "开始测试",
      exact: true,
    })
    .last()
    .click();
  await waitState((state) => state.session?.mode === mode);
}
try {
  page = await app.firstWindow();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(
    await page.locator('.titlebar [aria-label="保存并退出应用"]').count(),
    0,
  );
  assert.equal((await saved()).windowAppearance.main.theme, "default");
  const opened = app.waitForEvent("window");
  await start("learn");
  mini = await opened;
  mini.on("pageerror", (error) => errors.push(error.message));
  await mini.locator(".mini-word-line h1").waitFor();
  assert.deepEqual(
    await mini
      .locator(".mini-actions button")
      .evaluateAll((buttons) =>
        buttons.map(
          (button) =>
            button.getAttribute("aria-label") || button.textContent.trim(),
        ),
      ),
    ["结束学习", "切换小窗口置顶", "最小化小窗口"],
  );
  await page
    .getByRole("button", { name: "切换主窗口置顶", exact: true })
    .click();
  await waitNative((state) => state.main.pin && !state.mini.pin);
  await mini
    .getByRole("button", { name: "切换小窗口置顶", exact: true })
    .click();
  await waitNative((state) => state.main.pin && state.mini.pin);
  await page
    .getByRole("button", { name: "切换主窗口置顶", exact: true })
    .click();
  await waitNative((state) => !state.main.pin && state.mini.pin);
  await page.getByRole("button", { name: "最小化主窗口", exact: true }).click();
  await waitNative((state) => state.main.minimized && !state.mini.minimized);
  await restoreWindows();
  await mini.getByRole("button", { name: "最小化小窗口", exact: true }).click();
  await waitNative((state) => !state.main.minimized && state.mini.minimized);
  await restoreWindows();
  const ids = await native();
  await app.evaluate(
    ({ BrowserWindow }, id) => BrowserWindow.fromId(id).close(),
    ids.main.id,
  );
  await waitNative((state) => !state.main.visible && state.mini.visible);
  await restoreWindows();
  await app.evaluate(
    ({ BrowserWindow }, id) => BrowserWindow.fromId(id).close(),
    ids.mini.id,
  );
  await waitNative((state) => state.main.visible && !state.mini.visible);
  await restoreWindows();
  await page.evaluate(() => window.desktop.command("exit"));
  assert.equal(Object.keys(await native()).length, 2);
  checks.push(
    "independent minimize, pin and close-to-tray; renderer cannot quit app",
  );

  const initial = await saved(),
    learnId = initial.session.id,
    firstWord = initial.session.queue[0].word.id;
  await mini.getByRole("button", { name: "3 暂时记住", exact: false }).click();
  await waitState((state) => state.progress[firstWord]?.learningStage === 2);
  const secondWord = (await saved()).session.queue[0].word.id;
  await mini.getByRole("button", { name: "4 已经牢记", exact: false }).click();
  await waitState((state) => state.progress[secondWord]?.learned);
  await choose("当前词库", "日语 N5 词汇", "N5");
  const stopped = await waitState(
    (state) => state.selected === "JapVocabList.N5_zh" && !state.session,
  );
  const learning = stopped.records.find((record) => record.id === learnId);
  assert.equal(learning.status, "已中止");
  assert.equal(learning.newCount, 1);
  assert.equal(learning.plannedNewCount, 2);
  assert.equal(learning.reason, "切换词库");
  assert.equal(
    learning.words.find((card) => card.word.id === firstWord).stage,
    2,
  );
  assert.ok(stopped.progress[secondWord].learned);
  await mini
    .getByRole("heading", { name: "准备好学几个词？", exact: true })
    .waitFor();
  await shot("01-mini-stopped", mini);
  await page.getByRole("button", { name: "任务记录", exact: true }).click();
  await page.locator(`#record-${learnId}`).click();
  await page
    .getByText("切换词库 · 进度和作答已保存", { exact: true })
    .waitFor();
  await page.locator(".learning-word-details summary").click();
  assert.equal(await page.locator(".modal .report-toolbar").count(), 0);
  assert.equal(await page.locator(".modal .pagination").count(), 0);
  await shot("02-stopped-learning-detail");
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  await choose(
    "当前词库",
    initial.books.find((book) => book.id === initial.selected).name,
  );
  await start("learn", 1, 0);
  assert.equal((await saved()).session.queue[0].word.id, firstWord);
  assert.equal((await saved()).session.queue[0].stage, 2);
  // A settings switch must use the same lifecycle as the title-bar selector.
  await settings("学测配置");
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  await choose("默认词库", "日语 N5 词汇", "N5");
  await waitState((state) => !state.session);
  await start("test");
  await mini.getByRole("button", { name: "不知道", exact: false }).waitFor();
  const testState = await saved(),
    testId = testState.session.id,
    progressBefore = JSON.stringify(testState.progress);
  await mini.getByRole("button", { name: "不知道", exact: false }).click();
  await waitState((state) => state.session.answers.length === 1);
  await page
    .locator(".book-card")
    .filter({ hasText: "日常英语" })
    .getByRole("button", { name: "选择日常英语", exact: true })
    .click();
  const afterTest = await waitState(
    (state) => !state.session && state.selected === "Daliy_Words",
  );
  const testRecord = afterTest.records.find((record) => record.id === testId);
  assert.equal(testRecord.status, "已中止");
  assert.equal(
    testRecord.answers.filter((answer) => answer.result === "unknown").length,
    1,
  );
  assert.equal(
    testRecord.answers.filter((answer) => answer.result === "unanswered")
      .length,
    testRecord.total - 1,
  );
  assert.equal(JSON.stringify(afterTest.progress), progressBefore);
  checks.push(
    "titlebar, settings and book-card switches stop tasks and preserve correct learning/test records",
  );

  await page.getByRole("button", { name: "任务记录", exact: true }).click();
  await page.getByRole("heading", { name: "任务记录", exact: true }).waitFor();
  await filterRecords();
  assert.equal(await page.locator(".record-row").count(), 6);
  assert.equal(
    await page.getByLabel("任务页码", { exact: true }).textContent(),
    "1 / 2",
  );
  await page.getByRole("button", { name: "下一页任务", exact: true }).click();
  assert.equal(
    await page.getByLabel("任务页码", { exact: true }).textContent(),
    "2 / 2",
  );
  await filterRecords({ status: "已中止" });
  assert.equal(
    await page.getByLabel("任务页码", { exact: true }).textContent(),
    "1 / 1",
  );
  assert.equal(await page.locator(".record-row").count(), 3);
  await page.getByRole("button", { name: "任务卡片显示", exact: true }).click();
  assert.equal(await page.locator(".record-card").count(), 3);
  await shot("03-record-cards-filtered");
  await filterRecords();
  await choose("每页任务数量", "12 条 / 页", "12");
  assert.equal(await page.locator(".record-card").count(), 12);
  await shot("04-record-cards");
  await page
    .getByRole("textbox", { name: "查找任务", exact: true })
    .fill("没有这个词库");
  await page.getByText("暂无符合条件的记录", { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel("任务页码", { exact: true }).textContent(),
    "1 / 1",
  );
  await shot("05-record-empty");
  await page.getByRole("textbox", { name: "查找任务", exact: true }).fill("");
  await choose("每页任务数量", "6 条 / 页", "6");
  await page.getByRole("button", { name: "任务行式显示", exact: true }).click();
  await shot("06-record-list");
  await filterRecords({ type: "学习记录" });
  assert.equal(await page.locator(".record-icon.test").count(), 0);
  await filterRecords({ type: "测试记录" });
  assert.equal(await page.locator(".record-icon.learn").count(), 0);
  await filterRecords();
  await app.evaluate(
    ({ BrowserWindow }, id) => BrowserWindow.fromId(id).setSize(960, 540),
    ids.main.id,
  );
  await page.getByRole("button", { name: "任务卡片显示", exact: true }).click();
  await shot("07-record-minimum");
  assert.equal(
    await page
      .locator("html")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  await app.evaluate(
    ({ BrowserWindow }, id) => BrowserWindow.fromId(id).setSize(1120, 630),
    ids.main.id,
  );
  checks.push(
    "record list/cards, type/status/search filters, page size and page reset",
  );
  await page.getByRole("button", { name: "日程记录", exact: true }).click();
  await page.locator(".day-record").last().click();
  await page
    .getByRole("button", { name: "在任务记录中查看", exact: true })
    .click();
  await page.locator("#record-sample-7").waitFor();
  await page.waitForFunction(
    () => document.activeElement?.id === "record-sample-7",
  );
  assert.equal(
    await page.getByLabel("任务页码", { exact: true }).textContent(),
    "2 / 2",
  );
  await page
    .getByRole("textbox", { name: "查找任务", exact: true })
    .fill("雅思");
  assert.equal(
    await page
      .getByRole("textbox", { name: "查找任务", exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page.getByRole("textbox", { name: "查找任务", exact: true }).fill("");
  checks.push(
    "calendar locates off-page records and search retains focus afterwards",
  );

  await settings("状态与快捷键");
  for (const group of ["主窗口", "小窗口", "通用"])
    await page.getByRole("tab", { name: group, exact: true }).waitFor();
  const expected = {
    hideMain: "Ctrl+Alt+Shift+1",
    hideMini: "Ctrl+Alt+Shift+2",
    pinMain: "Ctrl+Alt+Shift+Q",
    pinMini: "Ctrl+Alt+Shift+W",
  };
  for (const [id, keys] of Object.entries(expected))
    assert.equal((await saved()).shortcuts[id], keys);
  await page
    .getByRole("button", { name: "修改显示／隐藏主窗口快捷键", exact: true })
    .click();
  await page.keyboard.press("Control+Alt+Shift+Digit3");
  await waitState((state) => state.shortcuts.hideMain === "Ctrl+Alt+Shift+3");
  await page
    .getByRole("button", { name: "修改显示／隐藏主窗口快捷键", exact: true })
    .click();
  await page.keyboard.press("Control+Alt+Shift+Digit1");
  await waitState((state) => state.shortcuts.hideMain === "Ctrl+Alt+Shift+1");
  await shot("08-shortcuts");
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  await shot("09-shortcuts-common");
  // Capture the registered callbacks to exercise the same routing as global key presses.
  await app.evaluate(({ globalShortcut }) => {
    const register = globalShortcut.register.bind(globalShortcut);
    globalThis.lapaceShortcutCallbacks = {};
    globalThis.lapaceOriginalRegister = globalShortcut.register;
    globalShortcut.register = (keys, callback) => {
      globalThis.lapaceShortcutCallbacks[keys] = callback;
      return register(keys, callback);
    };
  });
  await page.evaluate(() => window.desktop.command("shortcuts"));
  await app.evaluate(() =>
    globalThis.lapaceShortcutCallbacks["Ctrl+Alt+Shift+1"](),
  );
  await waitNative((state) => !state.main.visible && state.mini.visible);
  await app.evaluate(() =>
    globalThis.lapaceShortcutCallbacks["Ctrl+Alt+Shift+1"](),
  );
  await waitNative((state) => state.main.visible && state.mini.visible);
  await app.evaluate(() =>
    globalThis.lapaceShortcutCallbacks["Ctrl+Alt+Shift+2"](),
  );
  await waitNative((state) => state.main.visible && !state.mini.visible);
  await restoreWindows();
  const pinBefore = await native();
  await app.evaluate(() =>
    globalThis.lapaceShortcutCallbacks["Ctrl+Alt+Shift+Q"](),
  );
  await waitNative(
    (state) =>
      state.main.pin !== pinBefore.main.pin &&
      state.mini.pin === pinBefore.mini.pin,
  );
  await app.evaluate(() =>
    globalThis.lapaceShortcutCallbacks["Ctrl+Alt+Shift+W"](),
  );
  await waitNative((state) => state.mini.pin !== pinBefore.mini.pin);
  await app.evaluate(({ globalShortcut }) => {
    globalShortcut.register = globalThis.lapaceOriginalRegister;
  });
  checks.push(
    "grouped shortcut defaults, Shift+digit capture and independent native shortcut routing",
  );

  await start("learn", 2, 0);
  await mini.locator(".mini-word-line h1").waitFor();
  const colors = {};
  for (const [id, name] of [
    ["default", "素野"],
    ["lake", "湖中影"],
    ["youth-sea", "青春海"],
  ]) {
    await settings("窗口配置");
    assert.equal(
      await page.getByRole("switch", { name: "始终置顶" }).count(),
      0,
    );
    await page.getByRole("radio", { name, exact: true }).click();
    await page.waitForFunction(
      (theme) => document.documentElement.dataset.theme === theme,
      id,
    );
    await page.getByRole("tab", { name: "小窗口", exact: true }).click();
    await page.getByRole("radio", { name, exact: true }).click();
    await mini.waitForFunction(
      (theme) => document.documentElement.dataset.theme === theme,
      id,
    );
    await shot(`10-theme-${id}-settings`);
    await page.getByRole("button", { name: "词库管理", exact: true }).click();
    await shot(`11-theme-${id}-library`);
    await shot(`12-theme-${id}-mini`, mini);
    colors[id] = await page.locator("html").evaluate((el) => ({
      canvas: getComputedStyle(el).getPropertyValue("--canvas").trim(),
      primary: getComputedStyle(el).getPropertyValue("--primary").trim(),
    }));
    assert.equal(
      await mini
        .locator(".mini-word-line h1")
        .evaluate((el) => getComputedStyle(el).opacity),
      "1",
    );
  }
  assert.equal(colors.default.canvas, "#f8f8f6");
  assert.equal(colors.default.primary, "#242622");
  assert.equal(
    new Set(Object.values(colors).map((item) => item.primary)).size,
    3,
  );
  await settings("窗口配置");
  await page.getByRole("radio", { name: "青春海", exact: true }).focus();
  await page.keyboard.press("ArrowLeft");
  await waitState((state) => state.windowAppearance.main.theme === "lake");
  await page.keyboard.press("ArrowRight");
  await waitState((state) => state.windowAppearance.main.theme === "youth-sea");
  await page.getByLabel("窗口透明度", { exact: true }).focus();
  await page.getByLabel("窗口透明度", { exact: true }).press("Home");
  for (let i = 0; i < 9; i++)
    await page.getByLabel("窗口透明度", { exact: true }).press("ArrowRight");
  await waitState((state) => state.windowAppearance.main.opacity === 0.5);
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((win) => win.getOpacity() === 1),
    ),
    true,
  );
  await shot("13-theme-background-opacity", mini);
  const persisted = await saved();
  await app.close();
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  const restored = await saved();
  assert.equal(restored.windowAppearance.main.theme, "youth-sea");
  assert.deepEqual(restored.windowPins, persisted.windowPins);
  assert.deepEqual(restored.records, persisted.records);
  assert.equal(restored.windowAppearance.main.opacity, 0.5);
  assert.equal(restored.session.id, persisted.session.id);
  assert.equal((await native()).main.pin, persisted.windowPins.main);
  const reopened = app.waitForEvent("window");
  await page.evaluate(() => window.desktop.command("mini"));
  mini = await reopened;
  await mini.locator(".mini-word-line h1").waitFor();
  assert.equal((await native()).mini.pin, persisted.windowPins.mini);
  checks.push(
    "three light themes with preserved default palette, independently configured windows, opaque text and persisted choices",
  );
  assert.deepEqual(errors, []);
  fs.rmSync(path.join(out, "failure.png"), { force: true });
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify(
      { passed: true, checks, colors, rendererErrors: errors },
      null,
      2,
    ),
  );
  console.log("Window, lifecycle, records, shortcuts and theme checks passed.");
} catch (error) {
  if (page) await shot("failure").catch(() => {});
  throw error;
} finally {
  await app.close();
}

import { _electron as electron } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../.."),
  out = path.join(root, "evidence/usability");
fs.mkdirSync(out, { recursive: true });
const env = {
  ...process.env,
  LAPACE_TEST_SEED: "1",
  LAPACE_DEMO_RUNTIME: `.runtime/usability-${Date.now()}`,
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
async function openFilter() {
  await page.getByRole("button", { name: "筛选任务记录", exact: true }).click();
  await page
    .getByRole("dialog", { name: "筛选任务记录", exact: true })
    .waitFor();
}
async function applyFilter() {
  await page.getByRole("button", { name: "应用筛选", exact: true }).click();
  await page
    .getByRole("dialog", { name: "筛选任务记录", exact: true })
    .waitFor({ state: "hidden" });
}
const isToday = (stamp) => {
  const d = new Date(stamp),
    now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};
try {
  page = await app.firstWindow();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const initial = await saved();
  // A second actual OS process must exit without creating windows or writing state.
  const id = await app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].id,
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].minimize(),
  );
  const duplicate = spawn(
    path.join(root, "node_modules/electron/dist/electron.exe"),
    [root],
    { cwd: root, env, windowsHide: true, stdio: "ignore" },
  );
  const exitCode = await Promise.race([
    new Promise((resolve, reject) => {
      duplicate.once("exit", resolve);
      duplicate.once("error", reject);
    }),
    new Promise((_, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Second instance stayed alive")),
        12000,
      );
      timer.unref();
    }),
  ]);
  assert.equal(exitCode, 0);
  await page.waitForFunction(() => document.visibilityState === "visible");
  assert.deepEqual(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => ({
        id: win.id,
        minimized: win.isMinimized(),
        visible: win.isVisible(),
      })),
    ),
    [{ id, minimized: false, visible: true }],
  );
  assert.deepEqual(await saved(), initial);
  checks.push(
    "second OS process exits and restores the original window without changing stored data",
  );

  await page.getByRole("button", { name: "任务记录", exact: true }).click();
  await page.getByRole("heading", { name: "任务记录", exact: true }).waitFor();
  const today = initial.records.filter((record) => isToday(record.started));
  assert.equal(await page.locator(".record-row").count(), today.length);
  assert.match(await page.locator(".heading-text").textContent(), /今天/);
  await shot("01-records-today");
  await openFilter();
  await shot("02-combined-filter");
  await choose("记录时间", "全部时间");
  await applyFilter();
  assert.equal(await page.locator(".record-row").count(), 6);
  await page.getByRole("button", { name: "下一页任务", exact: true }).click();
  assert.equal(
    await page.getByLabel("任务页码", { exact: true }).textContent(),
    "2 / 2",
  );
  await openFilter();
  await page.getByRole("checkbox", { name: "学习", exact: true }).uncheck();
  await page.getByRole("checkbox", { name: "进行中", exact: true }).uncheck();
  await page.getByRole("checkbox", { name: "已完成", exact: true }).uncheck();
  await page.getByRole("checkbox", { name: "已中止", exact: true }).uncheck();
  await choose("筛选记录词库", initial.books[1].name);
  await applyFilter();
  const expected = initial.records.filter(
    (record) =>
      record.mode === "test" &&
      record.status === "提前结束" &&
      record.bookId === initial.books[1].id,
  );
  assert.equal(await page.locator(".record-row").count(), expected.length);
  assert.equal(
    await page.getByLabel("任务页码", { exact: true }).textContent(),
    "1 / 1",
  );
  await shot("03-combined-result");
  await openFilter();
  await page.getByRole("button", { name: "重置", exact: true }).click();
  await choose("记录时间", "自定义日期");
  await page.getByLabel("开始日期", { exact: true }).fill("2030-12-31");
  await page.getByLabel("结束日期", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "应用筛选", exact: true }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "结束日期不能早于开始日期" })
    .waitFor();
  await shot("04-filter-date-error");
  await page.getByLabel("开始日期", { exact: true }).fill("2020-01-01");
  await page.getByLabel("结束日期", { exact: true }).fill("2020-01-02");
  await applyFilter();
  await page.getByText("暂无符合条件的记录", { exact: true }).waitFor();
  await page.getByRole("button", { name: "查看全部记录", exact: true }).click();
  assert.equal(await page.locator(".record-row").count(), 6);
  await openFilter();
  await choose("记录时间", "今天");
  await page.getByRole("button", { name: "关闭筛选", exact: true }).click();
  await openFilter();
  assert.equal(
    await page
      .getByRole("combobox", { name: "记录时间", exact: true })
      .textContent(),
    "全部时间",
  );
  await page.keyboard.press("Escape");
  assert.equal(
    await page
      .getByRole("button", { name: "筛选任务记录", exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  checks.push(
    "today default; date, book, type and multiple status intersection; date validation; cancel; valid pagination",
  );

  await settings("状态与快捷键");
  const tabs = page.getByRole("tablist", { name: "快捷键栏目", exact: true });
  assert.equal(await tabs.getByRole("tab").count(), 3);
  const tabRects = await tabs.getByRole("tab").evaluateAll((items) =>
    items.map((el) => ({
      x: el.getBoundingClientRect().x,
      y: el.getBoundingClientRect().y,
    })),
  );
  assert.ok(tabRects.every((rect) => rect.y === tabRects[0].y));
  assert.ok(tabRects[0].x < tabRects[1].x && tabRects[1].x < tabRects[2].x);
  assert.equal(
    await page
      .getByRole("button", { name: "修改显示／隐藏小窗口快捷键", exact: true })
      .count(),
    0,
  );
  await shot("05-shortcuts-main");
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "修改显示／隐藏主窗口快捷键", exact: true })
      .count(),
    0,
  );
  await shot("06-shortcuts-mini");
  await page.keyboard.press("ArrowRight");
  await page
    .getByRole("button", { name: "修改开始／继续学习快捷键", exact: true })
    .waitFor();
  await shot("07-shortcuts-common");
  checks.push(
    "horizontal shortcut tabs, one active panel, keyboard switching and existing keycaps",
  );

  await settings("窗口配置");
  const group = page.getByRole("radiogroup", { name: "主题", exact: true });
  assert.equal(await group.getByRole("radio").count(), 6);
  const columns = await page.locator(".theme-column").evaluateAll((items) =>
    items.map((el) => ({
      x: el.getBoundingClientRect().x,
      y: el.getBoundingClientRect().y,
      count: el.querySelectorAll("[role=radio]").length,
    })),
  );
  assert.equal(columns[0].y, columns[1].y);
  assert.ok(columns[0].x < columns[1].x);
  assert.deepEqual(
    columns.map((column) => column.count),
    [3, 3],
  );
  await shot("08-themes-light-dark");
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page.getByLabel("新词数量", { exact: true }).fill("1");
  await page.getByLabel("复习数量", { exact: true }).fill("0");
  const opened = app.waitForEvent("window");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  mini = await opened;
  mini.on("pageerror", (error) => errors.push(error.message));
  await mini.locator(".mini-word-line h1").waitFor();
  for (const [theme, name] of [
    ["gilded", "鎏金影"],
    ["carbon", "碳纤维"],
  ]) {
    await settings("窗口配置");
    await page.getByRole("radio", { name, exact: true }).click();
    await page.getByRole("tab", { name: "小窗口", exact: true }).click();
    await page.getByRole("radio", { name, exact: true }).click();
    await mini.waitForFunction(
      (theme) => document.documentElement.dataset.theme === theme,
      theme,
    );
    assert.equal(
      await page.locator("[role=radio][aria-checked=true]").count(),
      1,
    );
    for (const [surface, target] of [
      [".settings-tabs button.active", page],
      [".mini-answer-bar", mini],
    ]) {
      const rgb = await target.locator(surface).evaluate((el) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = getComputedStyle(el).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      });
      assert.ok(
        rgb.slice(0, 3).every((value) => value < 100),
        `Dark surface remains light: ${surface}`,
      );
    }
    await shot(`09-${theme}-settings`);
    await shot(`10-${theme}-mini`, mini);
    await page.getByRole("button", { name: "词库管理", exact: true }).click();
    await shot(`11-${theme}-library`);
    await page.getByRole("combobox", { name: "当前词库", exact: true }).click();
    await shot(`12-${theme}-dropdown`);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "日程记录", exact: true }).click();
    await page
      .getByRole("heading", { name: "日程记录", exact: true })
      .waitFor();
    await shot(`13-${theme}-calendar`);
    await page.getByRole("button", { name: "任务记录", exact: true }).click();
    await page.locator(".record-row").first().click();
    await shot(`14-${theme}-report`);
    await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
    await openFilter();
    await shot(`15-${theme}-filter`);
    await page.keyboard.press("Escape");
  }
  await app.evaluate(
    ({ BrowserWindow }, id) => BrowserWindow.fromId(id).setSize(960, 540),
    id,
  );
  await settings("窗口配置");
  await shot("16-dark-minimum");
  assert.equal(
    await page
      .locator("html")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  await page.getByRole("button", { name: "任务记录", exact: true }).click();
  await openFilter();
  await shot("17-filter-minimum");
  await choose("记录时间", "自定义日期");
  await page.getByLabel("开始日期", { exact: true }).waitFor();
  await shot("18-custom-filter-minimum");
  const panel = await page.locator(".record-filter-panel").boundingBox();
  assert.ok(panel.y >= 0 && panel.y + panel.height <= 540);
  await page.keyboard.press("Escape");
  await settings("窗口配置");
  await page.getByRole("radio", { name: "素野", exact: true }).click();
  assert.equal(
    await page.locator("html").getAttribute("data-color-scheme"),
    "light",
  );
  await page.getByRole("radio", { name: "鎏金影", exact: true }).click();
  await page.getByLabel("窗口透明度", { exact: true }).focus();
  await page.getByLabel("窗口透明度", { exact: true }).press("Home");
  for (let i = 0; i < 9; i++)
    await page.getByLabel("窗口透明度", { exact: true }).press("ArrowRight");
  assert.equal(
    await mini
      .locator(".mini-word-line h1")
      .evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((win) => win.getOpacity() === 1),
    ),
    true,
  );
  const persisted = await saved();
  await app.close();
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  const restored = await saved();
  assert.equal(restored.windowAppearance.main.theme, "gilded");
  assert.equal(restored.session.id, persisted.session.id);
  assert.equal(
    await page.locator("html").getAttribute("data-color-scheme"),
    "dark",
  );
  checks.push(
    "two simultaneous theme columns, exactly one selection, dark themes across main/mini/components, persistence and text opacity",
  );
  assert.deepEqual(errors, []);
  fs.rmSync(path.join(out, "failure.png"), { force: true });
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, rendererErrors: errors }, null, 2),
  );
  console.log(
    "Single-instance, parallel settings, dark themes and combined filters passed.",
  );
} catch (error) {
  if (page)
    await page
      .screenshot({ path: path.join(out, "failure.png") })
      .catch(() => {});
  throw error;
} finally {
  await app.close();
}

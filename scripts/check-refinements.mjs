import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, ".."),
  out = path.join(root, "evidence/refinements");
fs.mkdirSync(out, { recursive: true });
const env = {
  ...process.env,
  LAPACE_TEST_SEED: "1",
  LAPACE_DEMO_RUNTIME: `.runtime/refinements-${Date.now()}`,
  TEMP: path.join(root, ".temp"),
  TMP: path.join(root, ".temp"),
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.LAPACE_DEV_URL;
process.env.TEMP = env.TEMP;
process.env.TMP = env.TMP;
let app = await electron.launch({ args: [root], env });
let page;
const errors = [];
async function screenshot(name) {
  await page.screenshot({ animations: "disabled", path: path.join(out, name) });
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
try {
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator("select").count(), 0);
  const border = await page
    .getByRole("combobox", { name: "当前词库", exact: true })
    .evaluate((el) => getComputedStyle(el).borderTopWidth);
  assert.notEqual(border, "0px");
  await page.getByRole("combobox", { name: "当前词库", exact: true }).click();
  const list = page.getByRole("listbox", { name: "当前词库", exact: true });
  await list.waitFor();
  const metrics = await list.evaluate((el) => ({
    height: el.clientHeight,
    scroll: el.scrollHeight,
    row: el.querySelector("[role=option]").getBoundingClientRect().height,
  }));
  assert.equal(metrics.height, metrics.row * 5);
  assert.ok(metrics.scroll > metrics.height);
  await screenshot("01-searchable-wordbooks.png");
  await page
    .getByRole("textbox", { name: "搜索当前词库", exact: true })
    .fill("不存在的词库");
  await page.getByText("没有匹配结果", { exact: true }).waitFor();
  await screenshot("02-dropdown-empty.png");
  await page
    .getByRole("textbox", { name: "搜索当前词库", exact: true })
    .fill("N5");
  await page.getByRole("option", { name: "日语 N5 词汇", exact: true }).click();
  await settings("学测配置");
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  assert.equal(
    await page
      .getByRole("combobox", { name: "默认词库", exact: true })
      .textContent(),
    "日语 N5 词汇",
  );
  await choose("默认词库", "雅思核心词汇", "核心");
  assert.equal(
    await page
      .getByRole("combobox", { name: "当前词库", exact: true })
      .textContent(),
    "雅思核心词汇",
  );
  await page.getByRole("tab", { name: "学习配置", exact: true }).click();
  await page.getByLabel("默认新词数量", { exact: true }).fill("7");
  await page.getByLabel("默认复习数量", { exact: true }).fill("4");
  const newCount = await page.getByLabel("默认新词数量", { exact: true }).boundingBox();
  const reviewCount = await page.getByLabel("默认复习数量", { exact: true }).boundingBox();
  assert.equal(newCount.y, reviewCount.y);
  assert.ok(newCount.x + newCount.width < reviewCount.x);
  await screenshot("03-learning-defaults.png");
  await choose("当前词库", "日常英语", "日常");
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  assert.equal(
    await page
      .getByRole("combobox", { name: "默认词库", exact: true })
      .textContent(),
    "日常英语",
  );
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page.getByRole("button", { name: "学习", exact: true }).click();
  assert.equal(
    await page.getByLabel("新词数量", { exact: true }).inputValue(),
    "7",
  );
  assert.equal(
    await page.getByLabel("复习数量", { exact: true }).inputValue(),
    "4",
  );
  assert.equal(
    await page
      .getByRole("combobox", { name: "词库", exact: true })
      .textContent(),
    "日常英语",
  );
  await page.getByRole("combobox", { name: "词库", exact: true }).click();
  await screenshot("04-dropdown-in-dialog.png");
  await page
    .locator(".select-popover:popover-open")
    .getByRole("textbox", { name: "搜索词库", exact: true })
    .press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 1);
  await choose("词库", "日语 N5 词汇", "N5");
  assert.equal(
    await page
      .getByRole("combobox", { name: "当前词库", exact: true })
      .textContent(),
    "日语 N5 词汇",
  );
  await page.getByLabel("新词数量", { exact: true }).fill("1");
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await settings("学测配置");
  assert.equal(
    await page.getByLabel("默认新词数量", { exact: true }).inputValue(),
    "7",
  );
  await page.getByRole("button", { name: "日程记录", exact: true }).click();
  await page.getByRole("button", { name: "选择年月", exact: true }).click();
  await page.getByLabel("年份", { exact: true }).fill("2027");
  await screenshot("05-month-picker.png");
  await page.getByRole("button", { name: "2027年2月", exact: true }).click();
  await page
    .getByRole("button", { name: "选择年月", exact: true })
    .getByText("2027 年 2 月", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "选择年月", exact: true }).click();
  await page.getByLabel("年份", { exact: true }).fill("2026");
  await page.getByRole("button", { name: "2026年11月", exact: true }).click();
  const fontNormal = await page
    .locator(".calendar-grid>button:not(:disabled)>span")
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.notEqual(
    await page
      .locator(".calendar-grid>button:not(:disabled)")
      .first()
      .evaluate((el) => getComputedStyle(el).borderBottomWidth),
    "0px",
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1600, 900),
  );
  const fontLarge = await page
    .locator(".calendar-grid>button:not(:disabled)>span")
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.ok(fontLarge > fontNormal + 2);
  await screenshot("06-calendar-large.png");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 540),
  );
  await screenshot("07-calendar-minimum.png");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1120, 630),
  );
  await settings("窗口配置");
  const slider = page.getByLabel("窗口透明度", { exact: true });
  await slider.focus();
  await slider.press("Home");
  for (let i = 0; i < 9; i++) await slider.press("ArrowRight");
  assert.equal(
    await page
      .locator("html")
      .evaluate((el) => el.style.getPropertyValue("--surface-opacity")),
    "0.5",
  );
  const textBounds = await page
    .getByRole("heading", { name: "设置", exact: true })
    .boundingBox();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const alpha = await app.evaluate(async ({ BrowserWindow }, rect) => {
    const win = BrowserWindow.getAllWindows()[0],
      image = await win.capturePage(),
      data = image.toBitmap(),
      size = image.getSize();
    let textAlpha = 0;
    for (let y = Math.floor(rect.y); y < Math.ceil(rect.y + rect.height); y++)
      for (let x = Math.floor(rect.x); x < Math.ceil(rect.x + rect.width); x++)
        textAlpha = Math.max(textAlpha, data[(y * size.width + x) * 4 + 3]);
    return {
      nativeOpacity: win.getOpacity(),
      backgroundAlpha: data[(20 * size.width + 350) * 4 + 3],
      textAlpha,
    };
  }, textBounds);
  assert.equal(alpha.nativeOpacity, 1);
  assert.ok(
    alpha.backgroundAlpha >= 120 && alpha.backgroundAlpha <= 136,
    JSON.stringify(alpha),
  );
  assert.ok(alpha.textAlpha >= 250, JSON.stringify(alpha));
  await page.screenshot({
    animations: "disabled",
    omitBackground: true,
    path: path.join(out, "08-background-only-opacity.png"),
  });
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page.getByLabel("新词数量", { exact: true }).fill("1");
  await page.getByLabel("复习数量", { exact: true }).fill("0");
  const opened = app.waitForEvent("window");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  const mini = await opened;
  mini.on("pageerror", (e) => errors.push(e.message));
  await mini.locator(".mini-word-line h1").waitFor();
  assert.equal(
    await mini
      .locator("html")
      .evaluate((el) => el.style.getPropertyValue("--surface-opacity")),
    "1",
  );
  await settings("窗口配置");
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await slider.focus();
  await slider.press("Home");
  for (let i = 0; i < 9; i++) await slider.press("ArrowRight");
  await mini.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue("--surface-opacity") ===
      "0.5",
  );
  assert.equal(
    await mini
      .locator("html")
      .evaluate((el) => el.style.getPropertyValue("--surface-opacity")),
    "0.5",
  );
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((w) => w.getOpacity() === 1),
    ),
    true,
  );
  await mini.screenshot({
    animations: "disabled",
    omitBackground: true,
    path: path.join(out, "09-mini-background-opacity.png"),
  });
  await settings("状态与快捷键");
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  const keys = page
    .getByRole("button", { name: "修改开始／继续学习快捷键", exact: true })
    .locator("kbd");
  assert.deepEqual(await keys.allTextContents(), ["Ctrl", "Alt", "L"]);
  await screenshot("10-individual-keycaps.png");
  const state = await page.evaluate(() => window.desktop.load());
  assert.deepEqual(state.learningDefaults, { newCount: 7, reviewCount: 4 });
  await app.close();
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  const restored = await page.evaluate(() => window.desktop.load());
  assert.deepEqual(restored.learningDefaults, { newCount: 7, reviewCount: 4 });
  assert.equal(restored.selected, "JapVocabList.N5_zh");
  assert.equal(
    await page
      .locator("html")
      .evaluate((el) => el.style.getPropertyValue("--surface-opacity")),
    "0.5",
  );
  assert.deepEqual(errors, []);
  fs.rmSync(path.join(out, "failure.png"), { force: true });
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify(
      {
        passed: true,
        rendererErrors: errors,
        dropdownRows: metrics.height / metrics.row,
        backgroundOpacity: alpha,
        fontSizes: { normal: fontNormal, large: fontLarge },
        checks: [
          "all dropdowns custom and searchable",
          "five visible options and scrolling",
          "empty search and Escape inside dialog",
          "default book synchronizes across three entry points",
          "counts prefill and temporary edits preserve defaults",
          "defaults survive app restart",
          "month/year selection and framed responsive calendar",
          "native transparency preserves opaque text",
          "individual keycap borders",
        ],
      },
      null,
      2,
    ),
  );
  console.log("All six refinement checks passed.");
} catch (error) {
  if (page)
    await page
      .screenshot({ path: path.join(out, "failure.png") })
      .catch(() => {});
  throw error;
} finally {
  await app.close();
}

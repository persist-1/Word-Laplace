import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../.."),
  out = path.join(root, "evidence/resize"),
  runtime = `.runtime/resize-${Date.now()}`;
fs.mkdirSync(out, { recursive: true });
const env = { ...process.env, LAPACE_RUNTIME: runtime, LAPACE_TEST_SEED: "1" };
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "LAPACE_DEV_URL",
  "LAPACE_DEMO_RUNTIME",
])
  delete env[key];
let app, page;
const errors = [],
  observations = [];
const saved = () => page.evaluate(() => window.desktop.load());
async function size(width, height) {
  await app.evaluate(
    ({ BrowserWindow }, [width, height]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setSize(width, height);
    },
    [width, height],
  );
  await page.waitForFunction(
    ([width, height]) =>
      innerWidth === width && Math.abs(innerHeight - height) < 2,
    [width, height],
  );
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
}
async function pushTheme(theme, fontSize = "medium") {
  const state = await saved();
  state.windowAppearance.main = {
    ...state.windowAppearance.main,
    theme,
    fontSize,
    chineseFont: "zhuque",
  };
  state.collapsed = true;
  await page.evaluate((state) => window.desktop.save(state), state);
  await app.evaluate(
    ({ BrowserWindow }, state) =>
      BrowserWindow.getAllWindows()[0].webContents.send("state:update", state),
    state,
  );
  await page.waitForFunction(
    ([theme, fontSize]) =>
      document.documentElement.dataset.theme === theme &&
      document.documentElement.dataset.fontSize === fontSize,
    [theme, fontSize],
  );
  await page.evaluate(() => document.fonts.ready);
}
async function shot(name) {
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({
    path: path.join(out, `${name}.png`),
    animations: "disabled",
  });
}
async function noOverflow() {
  const bad = await page
    .locator(
      ".main-content, .settings-panel, .learning-defaults, .motion-settings, .typography-row, .theme-columns, .book-card, .book-info",
    )
    .evaluateAll((els) =>
      els
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => ({
          name: el.className,
          width: el.clientWidth,
          content: el.scrollWidth,
        })),
    );
  assert.deepEqual(bad, []);
}
async function columns(selector) {
  return page
    .locator(selector)
    .evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
    );
}
async function library(label) {
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page.locator(".book-card").first().waitFor();
  const heights = await page
    .locator(".book-card")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  assert.ok(
    heights.every((height) => height >= 126 && height < 240),
    JSON.stringify(heights),
  );
  await noOverflow();
  const count = await columns(".library");
  observations.push({ label, page: "library", columns: count, heights });
  await shot(`${label}-library`);
  const footer = await page
    .locator(".page-library > .pagination")
    .boundingBox();
  assert.ok(
    footer.y + footer.height <= (await page.evaluate(() => innerHeight - 27)),
  );
  await page.getByRole("button", { name: "行式显示", exact: true }).click();
  assert.equal(await columns(".library"), 1);
  await noOverflow();
  await page.getByRole("button", { name: "卡片显示", exact: true }).click();
  return count;
}
async function settings(label, expectedWide) {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "学测配置", exact: true }).click();
  const panel = await page.locator(".settings-panel").boundingBox();
  const main = await page.locator(".main-content").boundingBox();
  assert.ok(panel.width >= main.width - 65);
  assert.equal(await columns(".learning-settings"), expectedWide ? 2 : 1);
  await noOverflow();
  await shot(`${label}-learning-settings`);
  const tabList = page.getByRole("tablist", { name: "学测配置栏目" });
  const position = await tabList.boundingBox();
  for (const [name, type] of [
    ["测试配置", "test"],
    ["通用", "general"],
  ]) {
    await tabList.getByRole("tab", { name, exact: true }).click();
    assert.deepEqual(await tabList.boundingBox(), position);
    if (type === "test")
      assert.equal(await columns(".learning-settings"), expectedWide ? 2 : 1);
    await noOverflow();
    await shot(`${label}-${type}-settings`);
  }
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
  await noOverflow();
  const fields = await page.locator(".typography-field").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right };
    }),
  );
  assert.ok(
    fields[0].right < fields[1].x && Math.abs(fields[0].y - fields[1].y) < 1,
  );
  const themes = await page
    .locator(".theme-column")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x));
  assert.ok(themes[1] > themes[0]);
  await shot(`${label}-window-settings`);
  await page.getByRole("button", { name: "状态与快捷键", exact: true }).click();
  await noOverflow();
  await shot(`${label}-shortcuts`);
}
try {
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  const initial = await saved();
  await pushTheme("carbon");
  await size(1858, 1045);
  const wide = await library("01-wide-dark");
  await settings("01-wide-dark", true);
  await size(960, 540);
  const narrow = await library("02-minimum-dark");
  await settings("02-minimum-dark", false);
  assert.ok(wide > narrow);
  await size(1440, 810);
  await library("03-medium-dark");
  await settings("03-medium-dark", true);
  await pushTheme("default", "large");
  await size(960, 540);
  await library("04-minimum-light-large");
  await settings("04-minimum-light-large", false);
  await size(1920, 1080);
  await library("05-wide-light-large");
  await settings("05-wide-light-large", true);
  // Width and height can change repeatedly without changing saved learning data or layout mode.
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  for (const [w, h] of [
    [1120, 630],
    [1600, 900],
    [960, 540],
    [1858, 1045],
    [1280, 720],
    [1920, 1080],
  ]) {
    await size(w, h);
    await noOverflow();
  }
  await page
    .getByRole("textbox", { name: "搜索词库", exact: true })
    .fill("雅思核心词汇");
  assert.equal(await page.locator(".book-card").count(), 1);
  const single = await page.locator(".book-card").boundingBox();
  assert.ok(single.width < 420 && single.height < 240);
  await shot("06-single-book-wide");
  await page
    .getByRole("textbox", { name: "搜索词库", exact: true })
    .fill("没有这个词库");
  await page.getByText("没有找到词库", { exact: true }).waitFor();
  await shot("07-empty-wide");
  const final = await saved();
  for (const field of ["selected", "session", "records", "progress"])
    assert.deepEqual(final[field], initial[field]);
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, observations, errors }, null, 2),
  );
  console.log(
    JSON.stringify({ passed: true, observations, evidence: out }, null, 2),
  );
} finally {
  await app?.close();
}

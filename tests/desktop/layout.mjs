import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { assertIconCenters } from "./assertions/icon-centers.mjs";

const root = path.resolve(import.meta.dirname, "../.."),
  runtime = `.runtime/layout-${Date.now()}`,
  out = path.join(root, "evidence/layout");
fs.mkdirSync(out, { recursive: true });
const env = {
  ...process.env,
  LAPACE_TEST_SEED: "1",
  LAPACE_DEMO_RUNTIME: runtime,
  TEMP: path.join(root, ".temp"),
  TMP: path.join(root, ".temp"),
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.LAPACE_DEV_URL;
const errors = [],
  checks = [];
let app, page, mini;
const saved = () => page.evaluate(() => window.desktop.load());
async function launch() {
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
}
async function shot(name, target = page) {
  await target.locator(".toast").waitFor({ state: "hidden" });
  await assertIconCenters(target);
  await target.screenshot({
    path: path.join(out, `${name}.png`),
    animations: "disabled",
    omitBackground: true,
  });
}
async function bold(locator) {
  assert.ok((await locator.count()) > 0);
  assert.ok(
    (
      await locator.evaluateAll((items) =>
        items.map((el) => Number(getComputedStyle(el).fontWeight)),
      )
    ).every((weight) => weight >= 600),
  );
}
async function settings() {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
}
async function fontSize(key) {
  await page.getByRole("slider", { name: "字体大小", exact: true }).press(key);
}
async function noHorizontalOverflow(target = page) {
  assert.equal(
    await target
      .locator("html")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  assert.equal(
    await target
      .locator("main,.mini-shell")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
}
async function header() {
  const title = page.locator(".titlebar");
  assert.equal(
    await title.getByRole("button", { name: /^(继续)?学习$/ }).count(),
    1,
  );
  assert.equal(
    await title.getByRole("button", { name: "测试", exact: true }).count(),
    1,
  );
  const actions = await title.locator(".titlebar-study-actions").boundingBox(),
    select = await title
      .getByRole("combobox", { name: "当前词库", exact: true })
      .boundingBox();
  assert.ok(actions.x + actions.width <= select.x);
  const info = title.getByRole("button", { name: "关于 word-laplace", exact: true });
  assert.equal((await info.textContent()).trim(), "");
  assert.equal(
    await info.evaluate((el) => getComputedStyle(el).webkitAppRegion),
    "no-drag",
  );
  const infoBox = await info.boundingBox(),
    brand = await title.locator(".title-brand > span").last().boundingBox(),
    infoSvg = await info.locator("svg").boundingBox();
  assert.ok(infoBox.x >= brand.x + brand.width);
  assert.ok(infoBox.x + infoBox.width < actions.x);
  assert.equal(infoSvg.x + infoSvg.width / 2, infoBox.x + infoBox.width / 2);
  assert.equal(infoSvg.y + infoSvg.height / 2, infoBox.y + infoBox.height / 2);
  assert.ok(Math.abs(infoBox.y + infoBox.height / 2 - (brand.y + brand.height / 2)) < 1);
  assert.equal(
    await page
      .locator(".sidebar")
      .getByRole("button", { name: "关于 word-laplace", exact: true })
      .count(),
    0,
  );
  assert.equal(await page.getByText("工作空间", { exact: true }).count(), 0);
  assert.equal(await page.getByText("演示副本", { exact: true }).count(), 0);
  assert.doesNotMatch(await page.locator(".statusbar").textContent(), /\d+%/);
  await bold(page.locator(".opacity-status strong"));
  for (const button of await title.locator("button").all()) {
    const rect = await button.boundingBox();
    assert.ok(
      rect.x >= 0 &&
        rect.x + rect.width <= (await page.evaluate(() => innerWidth)),
    );
  }
}
try {
  await launch();
  const original = await saved();
  await app.close();
  for (const key of ["main", "mini"])
    delete original.windowAppearance[key].fontSize;
  fs.writeFileSync(
    path.join(root, runtime, "state.json"),
    JSON.stringify(original),
  );
  await launch();
  assert.equal((await saved()).windowAppearance.main.fontSize, "medium");
  assert.equal((await saved()).windowAppearance.mini.fontSize, "medium");
  assert.deepEqual((await saved()).records, original.records);
  await header();
  await bold(page.locator(".book-category .stat-number"));
  await bold(page.locator(".book-progress span .stat-number"));
  await bold(page.locator(".pagination > span .stat-number"));
  await shot("01-library-header-counts");
  await page.getByRole("button", { name: "关于 word-laplace", exact: true }).click();
  await page.getByRole("heading", { name: "关于 word-laplace", exact: true }).waitFor();
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "关于 word-laplace", exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page.getByRole("button", { name: "行式显示", exact: true }).click();
  await shot("02-library-list-counts");
  await page.getByRole("button", { name: "查看日常英语", exact: true }).click();
  await bold(page.locator(".detail-summary .stat-number"));
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  await page.getByRole("button", { name: "任务记录", exact: true }).click();
  await page.getByRole("heading", { name: "任务记录", exact: true }).waitFor();
  await header();
  await bold(page.locator(".record-word-count .stat-number"));
  await bold(page.locator(".record-pagination > span .stat-number"));
  await shot("03-record-counts");
  await page.getByRole("button", { name: "任务卡片显示", exact: true }).click();
  await bold(page.locator(".record-card .record-word-count .stat-number"));
  await shot("04-record-card-counts");
  await page.getByRole("button", { name: "日程记录", exact: true }).click();
  await page.getByRole("heading", { name: "日程记录", exact: true }).waitFor();
  await header();
  await bold(page.locator(".calendar-grid small .stat-number"));
  await bold(page.locator(".day-title .stat-number"));
  await shot("05-calendar-counts");
  checks.push(
    "bold wordbook/record/calendar counts; global study actions before selector; icon-only About with restored focus; compact navigation/footer",
  );
  await settings();
  const tabs = await page
    .getByRole("tablist", { name: "窗口配置栏目", exact: true })
    .boundingBox();
  const label = await page
    .getByText("窗口透明度", { exact: true })
    .boundingBox();
  assert.ok(label.y - (tabs.y + tabs.height) >= 18);
  const slider = page.getByRole("slider", { name: "字体大小", exact: true });
  assert.equal(await slider.getAttribute("min"), "0");
  assert.equal(await slider.getAttribute("max"), "2");
  assert.equal(await slider.getAttribute("step"), "1");
  const font = () =>
    page
      .getByRole("heading", { name: "设置", exact: true })
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const medium = await font();
  await fontSize("Home");
  assert.equal(await slider.getAttribute("aria-valuetext"), "小");
  const small = await font();
  await fontSize("ArrowRight");
  assert.equal(await slider.getAttribute("aria-valuetext"), "中");
  assert.equal(await font(), medium);
  await fontSize("End");
  assert.equal(await slider.getAttribute("aria-valuetext"), "大");
  const large = await font();
  assert.ok(
    small < medium && medium < large,
    JSON.stringify({ small, medium, large }),
  );
  assert.equal((await saved()).windowAppearance.mini.fontSize, "medium");
  await shot("06-window-spacing-font-slider");
  const meter = () =>
    page
      .locator(".opacity-meter")
      .evaluate((el) => el.style.getPropertyValue("--opacity-fill"));
  assert.equal(await meter(), "100%");
  const alpha = page.getByRole("slider", { name: "窗口透明度", exact: true });
  await alpha.press("Home");
  for (let i = 0; i < 9; i++) await alpha.press("ArrowRight");
  assert.equal(await meter(), "50%");
  assert.equal(
    await page.locator(".opacity-meter").evaluate((el) => getComputedStyle(el, "::before").content),
    "none",
  );
  await shot("12-opacity-meter-half");
  await alpha.press("End");
  await page.getByRole("button", { name: /^调整主窗口透明度/ }).click();
  assert.equal(
    await page
      .getByRole("tab", { name: "主窗口", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 540),
  );
  await header();
  await shot("07-large-font-settings-minimum");
  await noHorizontalOverflow();
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await shot("08-large-font-library-minimum");
  await header();
  await noHorizontalOverflow();
  await settings();
  const opened = app.waitForEvent("window");
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page.getByLabel("新词数量", { exact: true }).fill("2");
  await page.getByLabel("复习数量", { exact: true }).fill("0");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  mini = await opened;
  mini.on("pageerror", (e) => errors.push(e.message));
  await mini.locator(".mini-word-line h1").waitFor();
  assert.equal(
    await mini.locator("html").getAttribute("data-font-size"),
    "medium",
  );
  const wordFont = () =>
    mini
      .locator(".mini-word-line h1")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const miniMedium = await wordFont();
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  const miniTabs = await page
    .getByRole("tablist", { name: "窗口配置栏目", exact: true })
    .boundingBox();
  const miniLabel = await page
    .getByText("窗口透明度", { exact: true })
    .boundingBox();
  assert.ok(miniLabel.y - (miniTabs.y + miniTabs.height) >= 18);
  const taskBefore = await saved();
  await fontSize("Home");
  await mini.waitForFunction(
    () => document.documentElement.dataset.fontSize === "small",
  );
  assert.ok((await wordFont()) < miniMedium);
  await shot("09-mini-small-font", mini);
  await fontSize("End");
  await mini.waitForFunction(
    () => document.documentElement.dataset.fontSize === "large",
  );
  assert.ok((await wordFont()) > miniMedium);
  assert.equal(
    await page.locator("html").getAttribute("data-font-size"),
    "large",
  );
  for (const key of ["session", "records", "progress"])
    assert.deepEqual((await saved())[key], taskBefore[key]);
  await noHorizontalOverflow(mini);
  await shot("10-mini-large-font", mini);
  const state = await saved();
  const word = await page.evaluate(async (bookId) => {
    const words = await (await fetch(`./data/${bookId}.json`)).json();
    return words.toSorted((a, b) => b.meaning.length - a.meaning.length)[0];
  }, state.session.bookId);
  await page.evaluate(async (word) => {
    const state = await window.desktop.load();
    const replaced = state.session.queue[0].word.id;
    const originalCard = state.session.all.find(
      (card) => card.word.id === replaced,
    );
    state.session.queue[0].word = word;
    originalCard.word = word;
    await window.desktop.save(state);
  }, word);
  await mini
    .locator(".mini-word-line h1")
    .filter({ hasText: word.text })
    .waitFor();
  await shot("11-mini-large-font-long-content", mini);
  assert.equal(
    await mini.locator(".mini-progress-line").evaluate((el) => {
      const box = el.getBoundingClientRect(),
        answers = document
          .querySelector(".mini-answer-bar")
          .getBoundingClientRect();
      return box.top >= 0 && box.bottom <= answers.top;
    }),
    true,
  );
  await noHorizontalOverflow(mini);
  assert.equal(
    await mini
      .getByRole("button", { name: "4 已经牢记", exact: false })
      .isVisible(),
    true,
  );
  checks.push(
    "three discrete font stages change actual text size; independent windows preserve task data; extra tab spacing and thermometer fill; 960x540 and long mini content stay operable",
  );
  const persisted = await saved();
  await app.close();
  await launch();
  assert.deepEqual(
    (await saved()).windowAppearance,
    persisted.windowAppearance,
  );
  assert.deepEqual((await saved()).session, persisted.session);
  assert.equal(
    await page.locator("html").getAttribute("data-font-size"),
    "large",
  );
  const reopened = app.waitForEvent("window");
  await page.evaluate(() => window.desktop.command("mini"));
  mini = await reopened;
  await mini.locator(".mini-word-line h1").waitFor();
  assert.equal(
    await mini.locator("html").getAttribute("data-font-size"),
    "large",
  );
  checks.push(
    "older saved appearance defaults to medium; font preferences and active task survive relaunch",
  );
  assert.deepEqual(errors, []);
  fs.rmSync(path.join(out, "failure.png"), { force: true });
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, rendererErrors: errors }, null, 2),
  );
  console.log(
    "Top bar, emphasized counts and independent font size checks passed.",
  );
} catch (error) {
  await (page || mini)
    ?.screenshot({ path: path.join(out, "failure.png") })
    .catch(() => {});
  throw error;
} finally {
  await app?.close();
}

import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "evidence");
fs.mkdirSync(out, { recursive: true });
const env = {
  ...process.env,
  LAPACE_TEST_SEED: "1",
  LAPACE_DEMO_RUNTIME: `.runtime/qa-${Date.now()}`,
  TEMP: path.join(root, ".temp"),
  TMP: path.join(root, ".temp"),
};
delete env.ELECTRON_RUN_AS_NODE;
process.env.TEMP = env.TEMP;
process.env.TMP = env.TMP;
const sourceRoot = path.resolve(root, "words-list");
const fingerprint = () =>
  crypto
    .createHash("sha256")
    .update(
      fs
        .readdirSync(sourceRoot)
        .flatMap((lang) =>
          fs
            .readdirSync(path.join(sourceRoot, lang))
            .filter((f) => f.endsWith(".json"))
            .map((file) => fs.readFileSync(path.join(sourceRoot, lang, file))),
        )
        .map((x) => x.toString())
        .join(""),
    )
    .digest("hex");
const originalHash = fingerprint();
const server = spawn(
  process.execPath,
  [
    path.join(root, "node_modules/vite/bin/vite.js"),
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "5179",
    "--strictPort",
  ],
  { cwd: root, env, stdio: "pipe", windowsHide: true },
);
env.LAPACE_DEV_URL = "http://127.0.0.1:5179/";
let ready = false;
for (let i = 0; i < 80; i++) {
  try {
    ready = (await fetch(env.LAPACE_DEV_URL)).ok;
  } catch {}
  if (ready) break;
  await new Promise((resolve) => setTimeout(resolve, 100));
}
if (!ready) {
  server.kill();
  throw new Error("Preview server did not start");
}
const app = await electron.launch({ args: [root], env });
const errors = [];
let page;
async function showAllBooks() {
  const view = page.getByRole("combobox", { name: "词库视图", exact: true });
  if ((await view.innerText()) === "全部词库") return;
  await view.click();
  await page.getByRole("option", { name: "全部词库", exact: true }).click();
}
try {
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "01-library-1120.png"),
  });
  assert.equal(await page.locator(".group-card").count(), 3);
  assert.equal(await page.locator(".book-card").count(), 4);
  await showAllBooks();
  assert.equal(await page.locator(".book-card").count(), 6);
  await page
    .getByRole("textbox", { name: "搜索词库", exact: true })
    .fill("不存在");
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "02-empty.png"),
  });
  await page.getByRole("button", { name: "清除筛选", exact: true }).click();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
  await page.getByLabel("窗口透明度", { exact: true }).waitFor();
  assert.equal(await page.getByRole("switch", { name: "始终置顶" }).count(), 0);
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  assert.equal(await page.locator(".window-info").getAttribute("open"), null);
  await page.getByRole("tab", { name: "主窗口", exact: true }).click();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "03-settings.png"),
  });
  await page.getByRole("button", { name: "任务记录", exact: true }).click();
  await page.locator(".record-row").nth(1).click();
  await page.getByRole("heading", { name: "测试报告", exact: true }).waitFor();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "04-report.png"),
  });
  assert.equal(await page.locator(".result-unanswered").count(), 1);
  await page.getByRole("button", { name: "报告卡片显示", exact: true }).click();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "20-report-cards.png"),
  });
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  await page.getByRole("button", { name: "日程记录", exact: true }).click();
  await page.getByRole("heading", { name: "日程记录", exact: true }).waitFor();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "05-calendar.png"),
  });
  await page.locator(".day-record").first().click();
  await page
    .getByRole("button", { name: "在任务记录中查看", exact: true })
    .click();
  await page.getByRole("heading", { name: "任务记录", exact: true }).waitFor();
  await page.getByRole("button", { name: "日程记录", exact: true }).click();
  await page.getByRole("heading", { name: "日程记录", exact: true }).waitFor();
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 540),
  );
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "06-calendar-minimum.png"),
  });
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "07-library-minimum.png"),
  });
  assert.equal(
    await page.evaluate(
      () =>
        document.querySelector("main").scrollWidth >
        document.querySelector("main").clientWidth,
    ),
    false,
  );
  await page.getByRole("button", { name: "行式显示", exact: true }).click();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "21-library-list.png"),
  });
  await page.getByRole("button", { name: "卡片显示", exact: true }).click();
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1120, 630),
  );
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page.getByLabel("新词数量", { exact: true }).fill("1");
  await page.getByLabel("复习数量", { exact: true }).fill("0");
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "08-start-learning.png"),
  });
  const miniPromise = app.waitForEvent("window");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  const mini = await miniPromise;
  mini.on("pageerror", (e) => errors.push(e.message));
  await mini.locator(".mini-word-line h1").waitFor();
  await mini.evaluate(() => document.fonts.ready);
  await mini.screenshot({
    animations: "disabled",
    path: path.join(out, "09-mini-learning.png"),
  });
  await mini.getByRole("button", { name: "3 暂时记住", exact: false }).click();
  await mini.keyboard.press("3");
  await mini.locator(".quiz-answers").waitFor();
  await mini.screenshot({
    animations: "disabled",
    path: path.join(out, "10-mini-learning-test.png"),
  });
  // Select the right answer for each direction without guessing the displayed text.
  for (let i = 0; i < 2; i++) {
    await mini.locator('.mini-answer-bar[aria-busy="false"]').waitFor();
    const state = await mini.evaluate(() => window.desktop.load());
    const q = state.session.questions[0];
    const correct = q.direction === "foreign" ? q.word.meaning : q.word.text;
    await mini
      .getByRole("button", {
        name: `选项${(await mini.locator(".answer-option").allTextContents()).findIndex((x) => x.slice(1).trim() === correct) + 1}：${correct}`,
        exact: true,
      })
      .click();
  }
  await mini.getByRole("heading", { name: "本轮学习完成" }).waitFor();
  await mini.screenshot({
    animations: "disabled",
    path: path.join(out, "11-mini-complete.png"),
  });
  await page.getByRole("button", { name: "测试", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始测试", exact: true })
    .click();
  await mini.getByRole("button", { name: "不知道", exact: false }).waitFor();
  await mini.screenshot({
    animations: "disabled",
    path: path.join(out, "12-mini-independent.png"),
  });
  await mini.getByRole("button", { name: "不知道", exact: false }).click();
  await mini.locator('.mini-answer-bar[aria-busy="false"]').waitFor();
  await mini.getByRole("button", { name: "结束测试", exact: true }).click();
  await mini.getByRole("heading", { name: "本次测试已结束" }).waitFor();
  await mini.getByRole("button", { name: "查看测试报告" }).click();
  await page.getByRole("heading", { name: "测试报告", exact: true }).waitFor();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "13-report-early-end.png"),
  });
  await page.getByRole("button", { name: "关闭弹窗" }).click();
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await showAllBooks();
  await page.locator(".book-open").first().click();
  await page.locator(".word-table tbody tr").first().waitFor();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "14-wordbook-detail.png"),
  });
  await page.getByRole("button", { name: "删除词库", exact: true }).click();
  await page.getByRole("heading", { name: "删除整个词库？" }).waitFor();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "15-delete-confirmation.png"),
  });
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  // Real delayed/failed file requests exercise the existing waiting and recovery UI.
  await page.getByRole("combobox", { name: "当前词库", exact: true }).click();
  await page
    .getByRole("textbox", { name: "搜索当前词库", exact: true })
    .fill("雅思听力基础");
  await page.getByRole("option", { name: "雅思听力基础", exact: true }).click();
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/data/IELTS_Listen_Basic.json", async (route) => {
    await blocked;
    await route.abort().catch(() => {});
  });
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  await page.getByText("正在读取词库", { exact: true }).waitFor();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "16-loading.png"),
  });
  await page.getByRole("button", { name: "取消读取", exact: true }).click();
  release();
  await page.unroute("**/data/IELTS_Listen_Basic.json");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.getByRole("combobox", { name: "当前词库", exact: true }).click();
  await page
    .getByRole("textbox", { name: "搜索当前词库", exact: true })
    .fill("日常英语");
  await page.getByRole("option", { name: "日常英语", exact: true }).click();
  await page.route("**/data/Daliy_Words.json", (route) => route.abort());
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  await page
    .getByRole("alert")
    .getByText("无法读取词库，请重试", { exact: true })
    .waitFor();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "17-read-failure.png"),
  });
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await page.unroute("**/data/Daliy_Words.json");
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "状态与快捷键", exact: true }).click();
  await page.screenshot({
    animations: "disabled",
    path: path.join(out, "18-shortcuts.png"),
  });
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
  await page
    .getByRole("button", { name: "切换主窗口置顶", exact: true })
    .click();
  assert.deepEqual(
    await app.evaluate(({ BrowserWindow }) =>
      Object.fromEntries(
        BrowserWindow.getAllWindows().map((w) => [
          w.webContents.getURL().endsWith("#mini") ? "mini" : "main",
          w.isAlwaysOnTop(),
        ]),
      ),
    ),
    { main: true, mini: false },
  );
  await page.getByLabel("窗口透明度", { exact: true }).focus();
  await page.getByLabel("窗口透明度", { exact: true }).press("Home");
  for (let i = 0; i < 9; i++)
    await page.getByLabel("窗口透明度", { exact: true }).press("ArrowRight");
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((w) => w.getOpacity() === 1),
    ),
    true,
  );
  await page.getByLabel("窗口透明度", { exact: true }).press("End");
  const longState = await page.evaluate(async () => {
    const state = await window.desktop.load();
    const book = state.books.find((book) => book.id === state.selected);
    const words = await (await fetch(`./data/${book.id}.json`)).json();
    const word = words.toSorted(
      (a, b) => b.meaning.length - a.meaning.length,
    )[0];
    state.session = {
      id: crypto.randomUUID(),
      bookId: book.id,
      bookName: book.name,
      started: Date.now(),
      newCount: 1,
      reviewCount: 0,
      scope: "",
      order: "",
      direction: "foreign",
      mode: "learn",
      phase: "learn",
      queue: [{ word, kind: "new", stage: 1 }],
      all: [{ word, kind: "new", stage: 1 }],
      completed: [],
      questions: [],
      answers: [],
    };
    await window.desktop.save(state);
    return word.text;
  });
  await mini
    .locator(".mini-word-line h1")
    .filter({ hasText: longState })
    .waitFor();
  await mini.screenshot({
    animations: "disabled",
    path: path.join(out, "19-mini-long-content.png"),
  });
  assert.equal(
    await mini
      .getByRole("button", { name: "已经牢记", exact: false })
      .isVisible(),
    true,
  );
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await showAllBooks();
  await page.locator(".book-open").first().click();
  await page.locator(".word-table tbody tr").first().waitFor();
  const firstWord = await page
    .locator(".word-table tbody tr")
    .first()
    .locator(".word-text")
    .textContent();
  await page
    .getByRole("button", { name: `编辑${firstWord}`, exact: true })
    .click();
  await page.getByLabel("词汇", { exact: true }).fill(`${firstWord}-demo`);
  await page.getByRole("button", { name: "保存修改", exact: true }).click();
  await page
    .locator(".word-table")
    .getByText(`${firstWord}-demo`, { exact: true })
    .waitFor();
  const beforeAdd = await page.evaluate(() => window.desktop.load());
  const targetBook = beforeAdd.books[0];
  await page.getByRole("button", { name: "增加单词", exact: true }).click();
  await page.getByLabel("词汇", { exact: true }).fill("prototype");
  await page.getByLabel("中文释义", { exact: true }).fill("原型");
  await page
    .locator(".word-editor")
    .getByRole("button", { name: "增加单词", exact: true })
    .click();
  await page.getByRole("heading", { name: "增加单词并重置进度？" }).waitFor();
  await page.getByRole("button", { name: "确认操作", exact: true }).click();
  await page.locator(".word-editor").waitFor({ state: "hidden" });
  const afterAdd = await page.evaluate(() => window.desktop.load());
  assert.equal(
    afterAdd.books.find((b) => b.id === targetBook.id).total,
    targetBook.total + 1,
  );
  assert.equal(afterAdd.books.find((b) => b.id === targetBook.id).learned, 0);
  assert.equal(
    afterAdd.records.some((r) => r.bookId === targetBook.id),
    false,
  );
  assert.equal(afterAdd.extraWords[targetBook.id].at(-1).text, "prototype");
  assert.equal(fingerprint(), originalHash);
  assert.deepEqual(errors, []);
  fs.rmSync(path.join(out, "failure.png"), { force: true });
  fs.writeFileSync(
    path.join(out, "ui-results.json"),
    JSON.stringify(
      {
        passed: true,
        screenshots: 21,
        rendererErrors: errors,
        originalWordbooksUnchanged: true,
        checks: [
          "navigation",
          "empty search",
          "minimum window",
          "learning state transitions",
          "same-round dual quiz",
          "independent unknown and early end",
          "four report outcomes",
          "wordbook detail",
          "delete confirmation cancel",
          "actual file-read waiting and cancellation",
          "actual file-read error and retry entry",
          "independent window pins and text-preserving opacity",
          "collapsed window information",
          "real long word definition in mini window",
          "edit immediate and add resets associated progress while keeping wordbook",
        ],
      },
      null,
      2,
    ),
  );
  console.log("Desktop UI checks passed. Screenshots saved in evidence/.");
} catch (e) {
  if (page)
    await page
      .screenshot({
        animations: "disabled",
        path: path.join(out, "failure.png"),
      })
      .catch(() => {});
  console.error(errors);
  throw e;
} finally {
  await app.close();
  server.kill();
}

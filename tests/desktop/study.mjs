import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../.."),
  runtime = `.runtime/study-${Date.now()}`,
  out = path.join(root, "evidence/study"),
  fixtures = path.join(root, runtime, "files");
fs.mkdirSync(fixtures, { recursive: true });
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
let app = await electron.launch({ args: [root], env }),
  page,
  mini;
const saved = () => page.evaluate(() => window.desktop.load());
const file = (name, content) => {
  const target = path.join(fixtures, name);
  fs.writeFileSync(target, content);
  return target;
};
const goodFile = file(
  "城市词汇.json",
  "\uFEFF" +
    JSON.stringify([
      {
        id: "stale:0",
        text: "city",
        meaning: "城市",
        phone: "ˈsɪti",
        learned: true,
      },
      { text: "river", meaning: "河流" },
      { text: "street", meaning: "街道" },
    ]),
);
async function shot(name, target = page) {
  await target.locator(".toast").waitFor({ state: "hidden" });
  await target.screenshot({
    path: path.join(out, name + ".png"),
    animations: "disabled",
    omitBackground: true,
  });
}
async function settings() {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
}
async function choose(label, name) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page
    .getByRole("textbox", { name: "搜索" + label, exact: true })
    .fill(name);
  await page.getByRole("option", { name, exact: true }).click();
}
async function selectFile(filePath) {
  await app.evaluate(({ dialog }, selected) => {
    dialog.showOpenDialog = async (_, options) => {
      globalThis.importDialogOptions = options;
      return {
        canceled: selected === null,
        filePaths: selected === null ? [] : [selected],
      };
    };
  }, filePath);
  await page.getByRole("button", { name: "导入词库", exact: true }).click();
  await page.locator(".import-pending").waitFor({ state: "hidden" });
}
async function bold(target) {
  assert.ok((await target.count()) > 0);
  assert.ok(
    (
      await target.evaluateAll((items) =>
        items.map((el) => Number(getComputedStyle(el).fontWeight)),
      )
    ).every((weight) => weight >= 600),
  );
}
async function syncRenderer() {
  const state = await saved();
  await app.evaluate(
    ({ BrowserWindow }, state) =>
      BrowserWindow.getAllWindows().forEach((win) =>
        win.webContents.send("state:update", state),
      ),
    state,
  );
}
async function idle() {
  await mini.locator('.mini-answer-bar[aria-busy="false"]').waitFor();
}
async function pinOrder() {
  const pin = await mini
      .getByRole("button", { name: "切换小窗口置顶", exact: true })
      .boundingBox(),
    minimize = await mini
      .getByRole("button", { name: "最小化小窗口", exact: true })
      .boundingBox();
  assert.ok(pin.x + pin.width <= minimize.x && minimize.x - pin.x < 35);
  assert.equal(
    await mini
      .locator(".mini-actions")
      .getByRole("button", { name: "切换小窗口置顶", exact: true })
      .count(),
    1,
  );
  await bold(mini.locator(".mini-book"));
}
try {
  page = await app.firstWindow();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  const original = await saved();
  assert.equal(
    await page.getByRole("button", { name: "新建词库", exact: true }).count(),
    0,
  );
  for (const [target, reason] of [
    [file("错误类型.txt", "[]"), "文件类型不支持"],
    [file("损坏.json", "["), "JSON 格式错误"],
    [
      file(
        "缺少释义.json",
        JSON.stringify([
          { text: "one", meaning: "一" },
          { text: "two", meaning: "" },
        ]),
      ),
      "第 2 条：释义（meaning）不能为空",
    ],
    [
      file("错误编码.json", Buffer.from([0xff, 0xfe, 0x5b, 0x5d])),
      "文件不是有效的 UTF-8 JSON",
    ],
    [path.join(fixtures, "不存在.json"), "无法读取文件"],
  ]) {
    await selectFile(target);
    await page.getByRole("alert").filter({ hasText: reason }).waitFor();
    assert.deepEqual(await saved(), original);
    if (reason.startsWith("第 2")) await shot("01-import-entry-error");
  }
  await shot("01-import-error");
  await page.locator(".import-error summary").click();
  await shot("02-import-format-details");
  await selectFile(goodFile);
  const imported = await saved(),
    book = imported.books.at(-1),
    words = imported.extraWords[book.id];
  assert.equal(book.total, 3);
  assert.equal(book.learned, 0);
  assert.equal(book.name, "城市词汇");
  assert.equal(imported.selected, original.selected);
  assert.deepEqual(imported.progress, original.progress);
  assert.deepEqual(imported.records, original.records);
  assert.deepEqual(imported.session, original.session);
  assert.ok(words.every((word) => word.id.startsWith(book.id + ":")));
  assert.equal(words[0].id.includes("stale"), false);
  assert.deepEqual(
    await app.evaluate(() => globalThis.importDialogOptions.filters),
    [{ name: "JSON 词库", extensions: ["json"] }],
  );
  await shot("03-imported-book");
  await selectFile(goodFile);
  assert.equal((await saved()).books.at(-1).name, "城市词汇（2）");
  assert.notEqual((await saved()).books.at(-1).id, book.id);
  await selectFile(
    file(
      "假名.json",
      JSON.stringify([{ name: "aiueo", notation: "あいうえお", trans: [] }]),
    ),
  );
  assert.equal((await saved()).books.at(-1).lang, "日语");
  await selectFile(
    file("词汇.json", JSON.stringify([{ text: "forest", meaning: "森林" }])),
  );
  await page.getByRole("button", { name: "查看词汇", exact: true }).waitFor();
  const beforeCancel = await saved();
  await selectFile(null);
  assert.deepEqual(await saved(), beforeCancel);
  assert.equal(await page.locator(".import-error").count(), 0);
  async function holdImport() {
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = () =>
        new Promise((resolve) => {
          globalThis.resolveImport = resolve;
        });
    });
    await page.getByRole("button", { name: "导入词库", exact: true }).click();
    await page.locator(".import-pending").waitFor();
  }
  async function releaseImport() {
    await app.evaluate(
      (_, filePath) =>
        globalThis.resolveImport({ canceled: false, filePaths: [filePath] }),
      goodFile,
    );
    await page.waitForTimeout(150);
  }
  await holdImport();
  await shot("04-import-waiting");
  await page.getByRole("button", { name: "取消导入", exact: true }).click();
  await releaseImport();
  assert.deepEqual(await saved(), beforeCancel);
  await holdImport();
  await page.getByRole("button", { name: "任务记录", exact: true }).click();
  await page.getByRole("heading", { name: "任务记录", exact: true }).waitFor();
  await releaseImport();
  assert.deepEqual(await saved(), beforeCancel);
  checks.push(
    "native picker JSON filter, file reads, type/JSON/entry/UTF-8/read failure rejection, no partial writes, duplicate-name isolation, cancellation, unmount and preserved active data",
  );

  const toolbar = await page.locator(".toolbar").boundingBox(),
    search = await page.locator(".search-box").boundingBox(),
    filter = await page
      .getByRole("button", { name: "筛选任务记录", exact: true })
      .boundingBox();
  assert.equal(search.x, toolbar.x);
  assert.ok(search.x + search.width <= filter.x);
  await shot("05-record-search-left");
  await page.evaluate(async () => {
    const state = await window.desktop.load(),
      base = state.records[0];
    state.records = [
      ...Array.from({ length: 35 }, (_, i) => ({
        ...base,
        id: "crowded-" + i,
        started: Date.now() - i * 1000,
      })),
      ...state.records,
    ];
    await window.desktop.save(state);
  });
  await syncRenderer();
  await page.getByRole("button", { name: "日程记录", exact: true }).click();
  await page.getByRole("heading", { name: "日程记录", exact: true }).waitFor();
  const summary = await page.locator(".day-summary").boundingBox();
  const list = page.locator(".day-record-list");
  assert.ok(await list.evaluate((el) => el.scrollHeight > el.clientHeight));
  await shot("06-calendar-fixed-summary");
  await list.hover();
  await page.mouse.wheel(0, 1100);
  await page.waitForFunction(
    () => document.querySelector(".day-record-list").scrollTop > 0,
  );
  assert.deepEqual(await page.locator(".day-summary").boundingBox(), summary);
  assert.equal(
    await page.locator(".day-records").evaluate((el) => el.scrollTop),
    0,
  );
  assert.notEqual(
    await list.evaluate(
      (el) => getComputedStyle(el, "::-webkit-scrollbar-thumb").backgroundColor,
    ),
    "rgba(0, 0, 0, 0)",
  );
  await shot("07-calendar-scrolled-records");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 540),
  );
  await shot("08-calendar-minimum");
  await settings();
  const slider = page.getByRole("slider", { name: "窗口透明度", exact: true });
  assert.equal(
    await slider.evaluate((el) => getComputedStyle(el).appearance),
    "none",
  );
  const lightGradient = await slider.evaluate(
    (el) => getComputedStyle(el).backgroundImage,
  );
  await shot("09-themed-range-light");
  await page.getByRole("radio", { name: "鎏金影", exact: true }).click();
  assert.notEqual(
    await slider.evaluate((el) => getComputedStyle(el).backgroundImage),
    lightGradient,
  );
  await shot("10-themed-range-dark");
  checks.push(
    "record search precedes filter; calendar only scrolls record list and fixes summary; theme-specific scrollbars and fully styled range tracks/thumbs at minimum size",
  );

  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page.getByLabel("新词数量", { exact: true }).fill("2");
  await page.getByLabel("复习数量", { exact: true }).fill("1");
  const opened = app.waitForEvent("window");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  mini = await opened;
  mini.on("pageerror", (error) => errors.push(error.message));
  await mini.locator(".mini-word-line h1").waitFor();
  const activeBeforeImport = await saved();
  await selectFile(goodFile);
  for (const key of ["session", "progress", "records", "selected"])
    assert.deepEqual((await saved())[key], activeBeforeImport[key]);
  await pinOrder();
  await bold(mini.locator(".mini-progress-line .stat-number"));
  const stages = mini.locator(".mini-phase-strip li");
  assert.equal(await stages.count(), 3);
  assert.equal(
    await mini.locator('[aria-current="step"]').textContent(),
    "学习新词",
  );
  await shot("11-mini-new-words", mini);
  await mini.getByRole("button", { name: "4 已经牢记", exact: false }).click();
  assert.equal(
    await stages
      .nth(0)
      .locator(".phase-track i")
      .evaluate((el) => el.style.width),
    "50%",
  );
  await mini.getByRole("button", { name: "3 暂时记住", exact: false }).click();
  assert.equal(
    await mini.locator('[aria-current="step"]').textContent(),
    "旧词复习",
  );
  assert.notEqual(await stages.nth(0).getAttribute("data-state"), "complete");
  await shot("12-mini-review", mini);
  await mini.getByRole("button", { name: "2 记忆模糊", exact: false }).click();
  assert.equal(
    await mini.locator('[aria-current="step"]').textContent(),
    "学习新词",
  );
  assert.equal(await stages.nth(1).getAttribute("data-state"), "complete");
  await mini.getByRole("button", { name: "3 暂时记住", exact: false }).click();
  await mini.locator(".quiz-answers").waitFor();
  assert.equal(
    await mini.locator('[aria-current="step"]').textContent(),
    "学习检验",
  );
  assert.equal(await stages.nth(0).getAttribute("data-state"), "complete");
  await mini
    .locator(".mini-header")
    .getByText("选择中文释义", { exact: true })
    .waitFor();
  assert.equal(
    await mini
      .locator(".mini-word-area")
      .getByText("选择中文释义", { exact: true })
      .count(),
    0,
  );
  await bold(mini.locator(".mini-progress-line .stat-number"));
  await shot("13-mini-consolidation", mini);
  const current = (await saved()).session,
    correct = current.questions[0].word.meaning;
  const options = mini.locator(".answer-option");
  await options.first().waitFor();
  const texts = await options.allTextContents();
  await options
    .nth(texts.findIndex((text) => text.slice(1).trim() === correct))
    .click();
  await idle();
  await mini
    .locator(".mini-header")
    .getByText("选择对应词汇", { exact: true })
    .waitFor();
  assert.ok(
    parseFloat(
      await stages
        .nth(2)
        .locator(".phase-track i")
        .evaluate((el) => el.style.width),
    ) > 0,
  );
  await settings();
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await page.getByRole("radio", { name: "碳纤维", exact: true }).click();
  await page
    .getByRole("slider", { name: "字体大小", exact: true })
    .press("End");
  await mini.waitForFunction(
    () =>
      document.documentElement.dataset.theme === "carbon" &&
      document.documentElement.dataset.fontSize === "large",
  );
  await shot("14-mini-dark-large-consolidation", mini);
  await pinOrder();
  assert.equal(
    await mini
      .locator(".mini-header")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  await choose("当前词库", book.name);
  await page.getByRole("button", { name: "测试", exact: true }).click();
  await choose("词汇范围", "全部词汇");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始测试", exact: true })
    .click();
  await mini.locator(".quiz-answers").waitFor();
  assert.equal(await mini.locator(".mini-phase-strip").count(), 0);
  await pinOrder();
  await mini.getByRole("button", { name: "切换出题方向", exact: true }).click();
  await mini
    .locator(".mini-header")
    .getByText("选择对应词汇", { exact: true })
    .waitFor();
  assert.equal((await saved()).session.direction, "chinese");
  const testProgress = mini.getByRole("progressbar", { name: "测试进度" });
  assert.equal(await testProgress.getAttribute("aria-valuenow"), "0");
  assert.equal(await testProgress.innerText(), "");
  await bold(mini.locator(".mini-progress-line .stat-number"));
  await shot("15-mini-independent-test", mini);
  const persisted = await saved();
  await app.close();
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  const restored = await saved();
  assert.deepEqual(restored.books, persisted.books);
  assert.deepEqual(restored.extraWords, persisted.extraWords);
  assert.deepEqual(restored.session, persisted.session);
  checks.push(
    "mini counts and book name bold, pin immediately before minimize, header-only prompts, truthful learning stages and test progress, independently styled large dark mini and imported book task persistence",
  );
  assert.deepEqual(errors, []);
  fs.rmSync(path.join(out, "failure.png"), { force: true });
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, rendererErrors: errors }, null, 2),
  );
  console.log(
    "Import, calendar scroll, themed sliders, record toolbar and mini stages passed.",
  );
} catch (error) {
  await page
    ?.screenshot({ path: path.join(out, "failure.png") })
    .catch(() => {});
  throw error;
} finally {
  await app.close();
}

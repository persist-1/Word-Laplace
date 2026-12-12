import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { assertIconCenters } from "./assert-icon-centers.mjs";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "evidence/learning-controls");
const runtime = path.join(root, `.runtime/learning-controls-${Date.now()}`);
const id = "custom-quiz-variety";
const words = Array.from({ length: 180 }, (_, i) => ({
  id: `${id}:${i}`,
  text: `term-${String(i).padStart(3, "0")}`,
  meaning:
    i === 0
      ? "超长释义：" + "取消原有安排并重新确认下一次约定。".repeat(10)
      : `释义 ${i}`,
  phone: "",
}));
const seed = require("../tests/fixtures/state.cjs")();
const builtin = seed.books[0];
const book = {
  ...builtin,
  id,
  name: "同长词练习",
  total: words.length,
  learned: 0,
};
Object.assign(seed, {
  books: [book, builtin],
  selected: id,
  session: null,
  records: [],
  choiceHistory: {},
  progress: Object.fromEntries(
    words
      .slice(0, 10)
      .map((word, i) => [word.id, { learned: true, learnedAt: i + 1 }]),
  ),
  extraWords: { [id]: words },
  windowPins: { main: false, mini: false },
  windowAppearance: {
    main: { theme: "harbor", opacity: 1, fontSize: "medium" },
    mini: { theme: "harbor", opacity: 1, fontSize: "large" },
  },
  learningMotion: { transition: "none", answer: "glow" },
});
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(runtime, { recursive: true });
fs.writeFileSync(path.join(runtime, "state.json"), JSON.stringify(seed));
const env = { ...process.env, LAPACE_RUNTIME: runtime };
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "LAPACE_TEST_SEED",
  "LAPACE_DEV_URL",
  "LAPACE_DEMO_RUNTIME",
])
  delete env[key];
const errors = [],
  checks = [],
  sampled = [];
let app, page, mini;
const saved = () => page.evaluate(() => window.desktop.load());
const button = (target, name) =>
  target.getByRole("button", { name, exact: true });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(predicate) {
  for (let i = 0; i < 100; i++) {
    const s = await saved();
    if (predicate(s)) return s;
    await wait(25);
  }
  throw new Error("Expected persisted state did not arrive");
}
async function launch() {
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 540),
  );
  mini = null;
}
async function start(
  mode,
  fresh = 0,
  review = 0,
  all = false,
  randomLearning = false,
) {
  const opened = mini ? null : app.waitForEvent("window");
  await button(page, mode === "learn" ? "学习" : "测试").click();
  const dialog = page.getByRole("dialog", {
    name: mode === "learn" ? "开始一轮学习" : "开始独立测试",
  });
  if (mode === "learn") {
    await dialog.getByLabel("新词数量").fill(String(fresh));
    await dialog.getByLabel("复习数量").fill(String(review));
    const order = dialog.getByRole("combobox", { name: "新词顺序" });
    assert.match(await order.innerText(), /顺序学习/);
    if (randomLearning) {
      await order.click();
      await page.getByRole("option", { name: "乱序学习", exact: true }).click();
      await shot(page, "09-random-learning");
    }
  } else {
    await dialog.getByRole("combobox", { name: "出题顺序" }).click();
    await page.getByRole("option", { name: "顺序测试", exact: true }).click();
    if (all) {
      await dialog.getByRole("combobox", { name: "词汇范围" }).click();
      await page.getByRole("option", { name: "全部词汇", exact: true }).click();
    }
  }
  await button(dialog, mode === "learn" ? "开始学习" : "开始测试").click();
  if (opened) {
    mini = await opened;
    mini.setDefaultTimeout(7000);
    mini.on("pageerror", (error) => errors.push(error.message));
  }
  await until((s) => s.session?.mode === mode && s.session.phase !== "done");
}
const shot = async (target, name) => {
  await assertIconCenters(target);
  return target.screenshot({
    path: path.join(out, name + ".png"),
    animations: "disabled",
  });
};
const idle = () =>
  mini.locator('.mini-answer-bar[aria-busy="false"]').waitFor();
async function rate(index) {
  await mini.locator(`.rate-button.rate-${index}`).click();
}
async function mastery(word) {
  await button(mini, "标熟" + word.text).click();
}
async function question() {
  await idle();
  const s = await until(
    ({ session }) =>
      session?.phase === "quiz" &&
      session.offers?.[
        session.mode === "test"
          ? session.direction
          : session.questions[0].direction
      ]?.turn === session.answers.length,
  );
  const q = s.session.questions[0],
    dir = s.session.mode === "test" ? s.session.direction : q.direction;
  const options = s.session.offers[dir].options;
  await mini.waitForFunction(
    (options) =>
      JSON.stringify(
        [
          ...document.querySelectorAll(
            ".answer-option:not(.unknown-option) > span",
          ),
        ].map((el) => el.textContent),
      ) === JSON.stringify(options),
    options,
  );
  return {
    s,
    q,
    dir,
    options,
    correct: dir === "foreign" ? q.word.meaning : q.word.text,
  };
}
const strength = (target) =>
  target.evaluate(() =>
    Number(
      document.documentElement.style.getPropertyValue("--readability-strength"),
    ),
  );
try {
  await launch();
  await start("learn", 3, 2);
  const endMini = button(mini, "结束学习");
  await button(page, "继续学习").waitFor();
  assert.equal(await button(page, "结束学习").count(), 0);
  assert.equal(
    await endMini.evaluate((el) =>
      el.nextElementSibling.getAttribute("aria-label"),
    ),
    "切换小窗口置顶",
  );
  const wordBox = await mini.locator(".mini-word-line h1").boundingBox();
  const markBox = await button(mini, "标熟" + words[10].text).boundingBox();
  const wordArea = await mini.locator(".mini-word-row").boundingBox();
  await shot(mini, "01-learn-controls");
  assert.ok(
    markBox.x > wordBox.x + wordBox.width &&
      markBox.y < wordBox.y + wordBox.height &&
      Math.abs(markBox.x + markBox.width - wordArea.x - wordArea.width) < 2,
    JSON.stringify({ wordBox, markBox, wordArea }),
  );
  await mastery(words[10]);
  await button(mini, "标熟" + words[11].text).waitFor();
  await rate(2);
  await button(mini, "标熟" + words[12].text).waitFor();
  await rate(3);
  await button(mini, "标熟" + words[0].text).waitFor();
  await mastery(words[0]);
  await button(mini, "标熟" + words[1].text).waitFor();
  const beforeEnd = await until((s) => s.session.excluded?.length === 2);
  assert.deepEqual(
    beforeEnd.session.queue.map((c) => c.word.id),
    [words[1].id, words[11].id],
  );
  await button(page, "查看" + book.name).click();
  for (const word of [words[0], words[10]])
    assert.equal(
      await button(page, "取消标熟" + word.text).getAttribute("aria-pressed"),
      "true",
    );
  await button(page, "关闭弹窗").click();
  await endMini.click();
  await mini.getByRole("heading", { name: "本轮学习已结束" }).waitFor();
  const ended = await until((s) => s.session.phase === "done");
  assert.equal(ended.records.length, 1);
  assert.equal(ended.records[0].status, "提前结束");
  assert.equal(ended.records[0].phase, "learn");
  assert.equal(ended.records[0].newCount, 1);
  assert.equal(ended.records[0].reviewCount, 0);
  assert.equal(ended.progress[words[11].id].learningStage, 2);
  assert.equal(ended.progress[words[10].id].learned, undefined);
  await shot(mini, "02-ended-learning");
  await button(mini, "查看学习记录").click();
  await page
    .getByRole("dialog", { name: "学习记录" })
    .getByText("未开始", { exact: true })
    .waitFor();
  await shot(page, "03-early-record");
  await button(page, "关闭弹窗").click();
  checks.push(
    "小窗新词与复习标熟立即剔除，词库同步；小窗提前结算保留学习阶段、原计划、已完成与跳过",
  );

  await start("learn", 2);
  await rate(3);
  await rate(3);
  const first = await question();
  await mastery(first.q.word);
  const second = await question();
  assert.ok(
    second.s.session.questions.every((q) => q.word.id !== first.q.word.id),
  );
  assert.ok(second.s.session.completed.includes(first.q.word.id));
  const wrong = second.options.findIndex((text) => text !== second.correct);
  await mini.locator(".answer-option").nth(wrong).click();
  await mini.locator(".answer-selected[data-result=wrong]").waitFor();
  await endMini.click();
  await mini.getByRole("heading", { name: "本轮学习已结束" }).waitFor();
  await wait(450);
  const result = await until((s) => s.session.phase === "done");
  assert.equal(result.records[0].status, "提前结束");
  assert.equal(result.records[0].phase, "quiz");
  assert.equal(result.records[0].answers[0].result, "wrong");
  assert.equal(await button(mini, "继续").count(), 0);
  checks.push(
    "小窗巩固中标熟移除双方向；反馈动画期间立即提前结算，保留作答且无旧动画回弹",
  );

  let recent = (await saved()).choiceHistory[id];
  for (let round = 0; round < 2; round++) {
    await start("test");
    await button(mini, "结束学习").waitFor({ state: "hidden" });
    assert.equal(await mini.locator(".word-mastery-toggle").count(), 0);
    for (let i = 0; i < 5; i++) {
      const current = await question();
      const progressBar = mini.getByRole("progressbar", { name: "测试进度" });
      assert.equal(await progressBar.innerText(), "");
      assert.equal(
        await mini.locator(".mini-progress-line").innerText(),
        `${i + 1} / ${current.s.session.questions.length + i}`,
      );
      assert.equal(await progressBar.getAttribute("aria-valuenow"), String(i));
      assert.equal(
        await progressBar.getAttribute("aria-valuemax"),
        String(current.s.session.questions.length + i),
      );
      if (i === 0) {
        assert.equal(current.q.word.id, words[0].id);
        assert.equal(current.s.progress[words[0].id].mastered, true);
        if (round === 0) {
          const answer = mini
            .locator(".answer-option")
            .filter({ hasText: words[0].meaning });
          const body = answer.locator(".answer-text");
          assert.equal(
            await body
              .evaluate((el) => ({
                lines: Math.round(
                  el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
                ),
                scrollable: el.scrollHeight > el.clientHeight,
              }))
              .then(({ lines, scrollable }) => lines === 2 && scrollable),
            true,
          );
          assert.equal(
            new Set(
              await mini
                .locator(".answer-option")
                .evaluateAll((buttons) =>
                  buttons.map((el) => el.getBoundingClientRect().height),
                ),
            ).size,
            1,
          );
          await shot(mini, "10-long-option");
          const rect = await body.boundingBox();
          await mini.mouse.move(rect.x + rect.width - 2, rect.y + 3);
          await mini.mouse.down();
          await mini.mouse.move(
            rect.x + rect.width - 2,
            rect.y + rect.height - 3,
            {
              steps: 4,
            },
          );
          await mini.mouse.up();
          assert.ok((await body.evaluate((el) => el.scrollTop)) > 0);
          assert.equal((await saved()).session.answers.length, 0);
          await body.evaluate((el) => {
            el.scrollTop = 0;
          });
          await answer.press("PageDown");
          assert.ok((await body.evaluate((el) => el.scrollTop)) > 0);
          await body.hover();
          await mini.mouse.wheel(0, 120);
          await mini.waitForFunction(() =>
            [...document.querySelectorAll(".answer-text")].some(
              (el) => el.scrollTop > el.clientHeight,
            ),
          );
          assert.equal((await saved()).session.answers.length, 0);
        }
      }
      assert.equal(current.options.length, 3);
      assert.equal(new Set(current.options).size, 3);
      assert.ok(current.options.includes(current.correct));
      assert.ok(
        current.options
          .filter((label) => label !== current.correct)
          .every((label) => !recent.flat().includes(label)),
      );
      sampled.push({
        round: round + 1,
        word: current.q.word.text,
        options: current.options,
        correct: current.correct,
      });
      recent = current.s.choiceHistory[id];
      if (round === 0 && i === 2) {
        await app.close();
        app = null;
        await launch();
        const opened = app.waitForEvent("window");
        await button(page, "继续测试").click();
        mini = await opened;
        mini.on("pageerror", (error) => errors.push(error.message));
        assert.deepEqual((await question()).options, current.options);
        assert.equal(
          await mini
            .getByRole("progressbar", { name: "测试进度" })
            .getAttribute("aria-valuenow"),
          String(i),
        );
        assert.deepEqual((await saved()).choiceHistory[id], recent);
        const direction = button(mini, "切换出题方向");
        await direction.click();
        await until((s) => s.session.direction === "chinese");
        const reversed = await question();
        assert.equal(reversed.correct, current.q.word.text);
        assert.ok(reversed.options.includes(reversed.correct));
        await direction.click();
        await until((s) => s.session.direction === "spelling");
        await mini.getByRole("textbox", { name: "补全拼写" }).waitFor();
        await direction.click();
        await until((s) => s.session.direction === "foreign");
        assert.deepEqual((await question()).options, current.options);
        recent = reversed.s.choiceHistory[id];
        assert.deepEqual((await saved()).choiceHistory[id], recent);
      }
      const position = current.options.indexOf(current.correct);
      await mini.keyboard.press(
        round === 0 && i === 0 ? "4" : String(position + 1),
      );
      await until((s) => s.session.answers.length === i + 1);
      if (round === 0 && i === 0) {
        assert.equal((await saved()).session.answers[0].result, "unknown");
        assert.equal(await progressBar.getAttribute("aria-valuenow"), "1");
      }
    }
    await idle();
    if (round === 0) await shot(mini, "11-test-progress");
    await mini.getByRole("button", { name: "结束测试", exact: true }).click();
    await mini.getByRole("heading", { name: "本次测试已结束" }).waitFor();
    assert.equal(
      await mini
        .getByRole("progressbar", { name: "测试进度" })
        .getAttribute("aria-valuenow"),
      "5",
    );
    recent = (await saved()).choiceHistory[id];
  }
  checks.push(
    "独立测试两轮各连续5题，同长度词且候选充足时干扰项零近期重复；标熟词仍可测试，按键与显示一致，重启与方向往返保持选项",
  );
  await button(mini, "查看测试报告").click();
  const report = () => page.getByRole("dialog", { name: "测试报告" });
  const openRetest = () => button(report(), "测试筛选词");
  const retest = () => page.getByRole("dialog", { name: "测试筛选词" });
  const filter = () => report().getByRole("combobox", { name: "筛选测试结果" });
  await filter().click();
  await page.getByRole("option", { name: "错误", exact: true }).click();
  assert.ok(await openRetest().isDisabled());
  await filter().click();
  await page.getByRole("option", { name: "正确", exact: true }).click();
  const source = (await saved()).records[0];
  await openRetest().click();
  await retest().getByText("正确 · 5 词", { exact: true }).waitFor();
  await shot(page, "12-retest-setup");
  await button(retest(), "取消").click();
  assert.equal(await filter().innerText(), "正确");
  assert.ok(await openRetest().evaluate((el) => el === document.activeElement));
  assert.deepEqual((await saved()).records[0], source);
  await button(report(), "关闭弹窗").click();

  await button(page, "设置").click();
  await button(page, "窗口配置").click();
  const alpha = page.getByRole("slider", { name: "窗口透明度", exact: true });
  const enhancement = page.getByRole("switch", {
    name: "低透明度增强",
    exact: true,
  });
  await alpha.press("Home");
  assert.equal(await enhancement.getAttribute("aria-checked"), "true");
  assert.equal(await strength(page), 1);
  await enhancement.press("Space");
  assert.equal(await enhancement.getAttribute("aria-checked"), "false");
  assert.equal(await strength(page), 0);
  assert.equal(await alpha.inputValue(), "0.05");
  assert.equal(
    await mini.evaluate(() =>
      document.documentElement.style.getPropertyValue("--surface-opacity"),
    ),
    "1",
  );
  await shot(page, "04-main-enhancement-off");
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await alpha.press("Home");
  await mini.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue(
        "--readability-strength",
      ) === "1",
  );
  await shot(page, "05-mini-enhancement-on");
  await enhancement.click();
  await mini.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue(
        "--readability-strength",
      ) === "0",
  );
  assert.equal(
    await mini.evaluate(() =>
      document.documentElement.style.getPropertyValue("--surface-opacity"),
    ),
    "0.05",
  );
  await enhancement.click();
  await until((s) => s.windowAppearance.mini.readabilityEnabled === true);
  const appearance = (await saved()).windowAppearance;
  assert.equal(appearance.main.readabilityEnabled, false);
  await app.close();
  app = null;
  await launch();
  assert.deepEqual((await saved()).windowAppearance, appearance);
  checks.push(
    "透明度胶囊开关键盘可操作；两窗独立，关闭后保持相同背景透明度；开关重启保留",
  );

  // The mini renderer's built-in book load can be delayed or fail independently of the main dialog.
  const opened = app.waitForEvent("window");
  await page.evaluate(() => window.desktop.command("mini"));
  mini = await opened;
  await mini.locator(".mini-shell").waitFor();
  await mini.evaluate((id) => {
    const original = window.fetch.bind(window);
    window.fetch = (input, ...rest) =>
      String(input).endsWith(`/${id}.json`)
        ? new Promise((_, reject) => {
            window.rejectChoiceLoad = () => {
              window.fetch = original;
              reject(new Error("Simulated read failure"));
            };
          })
        : original(input, ...rest);
  }, builtin.id);
  await button(page, "选择" + builtin.name).click();
  await until((s) => s.selected === builtin.id);
  await start("test", 0, 0, true);
  await mini.getByText("正在准备选项", { exact: true }).waitFor();
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((win) =>
      win.webContents.getURL().endsWith("#mini"),
    );
    const { x, y } = window.getBounds();
    window.setBounds({ x, y, width: 350, height: 150 });
  });
  await mini.waitForFunction(() => innerWidth === 350, undefined, {
    timeout: 7000,
  });
  await shot(mini, "06-options-waiting");
  await mini.evaluate(() => window.rejectChoiceLoad());
  await mini.getByRole("alert").filter({ hasText: "词库读取失败" }).waitFor();
  await shot(mini, "07-options-error");
  await button(mini, "重试").click();
  await question();
  await shot(mini, "08-options-recovered");
  checks.push("词库加载等待与失败均无占位假选项，重试后恢复真实选项");
  await button(page, "选择" + book.name).click();
  await until((s) => s.selected === id);
  const builtinSource = (await saved()).records[0];
  assert.equal(builtinSource.bookId, builtin.id);
  await button(page, "设置").click();
  await button(page, "窗口配置").click();
  await page
    .getByRole("slider", { name: "窗口透明度", exact: true })
    .press("End");
  await start("learn", 3, 2, false, true);
  const randomized = (await saved()).session;
  assert.equal(randomized.order, "乱序学习");
  assert.equal(
    randomized.queue.filter((card) => card.kind === "new").length,
    3,
  );
  assert.equal(
    randomized.queue.filter((card) => card.kind === "review").length,
    2,
  );
  checks.push(
    "新词顺序可在开始弹窗切换，任务保存抽取结果；长选项仅滚动自身，测试按实际作答填充并可重启续做",
  );
  await app.close();
  app = null;
  await launch();
  await button(page, "任务记录").click();
  await page.locator(`[id="record-${builtinSource.id}"]`).click();
  await filter().click();
  await page.getByRole("option", { name: "未答", exact: true }).click();
  const unanswered = builtinSource.answers.filter((a) => a.result === "unanswered");
  assert.ok(unanswered.length > 30);
  await shot(page, "13-report-filtered");
  await button(report(), "下一页结果").click();
  await openRetest().click();
  await retest().getByText(`未答 · ${unanswered.length} 词`, { exact: true }).waitFor();
  await retest().getByText(/开始后会中止当前学习/).waitFor();
  await retest().getByRole("combobox", { name: "出题顺序" }).click();
  await page.getByRole("option", { name: "顺序测试", exact: true }).click();
  await retest().getByRole("combobox", { name: "出题方向" }).click();
  await page.getByRole("option", { name: "中文 → 词汇", exact: true }).click();
  await page.evaluate((bookId) => {
    const original = window.fetch.bind(window);
    window.fetch = (input, ...rest) =>
      String(input).endsWith(`/${bookId}.json`)
        ? new Promise((_, reject) => {
            window.rejectRetestLoad = () => {
              window.fetch = original;
              reject(new Error("Simulated report source failure"));
            };
          })
        : original(input, ...rest);
  }, builtin.id);
  await button(retest(), "开始测试").click();
  await retest().getByRole("status").filter({ hasText: "正在读取词库" }).waitFor();
  await shot(page, "14-retest-waiting");
  await page.evaluate(() => window.rejectRetestLoad());
  await retest().getByRole("alert").filter({ hasText: "无法读取词库" }).waitFor();
  await shot(page, "15-retest-error");
  assert.equal((await saved()).session.id, randomized.id);
  const retestOpened = app.waitForEvent("window");
  await button(retest(), "开始测试").click();
  mini = await retestOpened;
  mini.on("pageerror", (error) => errors.push(error.message));
  const replay = await question();
  assert.equal(replay.s.session.mode, "test");
  assert.equal(replay.s.session.bookId, builtin.id);
  assert.equal(replay.s.session.direction, "chinese");
  assert.deepEqual(
    replay.s.session.questions.map((q) => q.word.id),
    unanswered.map((a) => a.word.id),
  );
  assert.equal(replay.s.session.answers.length, 0);
  assert.deepEqual(replay.s.records.find((r) => r.id === builtinSource.id), builtinSource);
  assert.equal(replay.s.records.find((r) => r.id === randomized.id)?.status, "已中止");
  checks.push("测试进度条与题号分离；测试报告按完整筛选范围重测，空筛选、取消、读取失败及重试行为正确");
  await button(mini, "结束测试").click();
  await mini.getByRole("heading", { name: "本次测试已结束" }).waitFor();
  await start("learn", 1, 0);
  const beforeLearning = await saved();
  const learnedWord = beforeLearning.session.queue[0].word;
  await button(mini, "标熟" + learnedWord.text).waitFor();
  await rate(3);
  await until((s) => s.progress[learnedWord.id]?.learned);
  // A main-window settings save can have been prepared before the mini answer arrived.
  const delayedSettings = structuredClone(beforeLearning);
  delayedSettings.learningDefaults.newCount = 17;
  await page.evaluate(
    ({ next, previous }) => window.desktop.save(next, previous),
    { next: delayedSettings, previous: beforeLearning },
  );
  const afterSettings = await saved();
  assert.equal(afterSettings.progress[learnedWord.id]?.learned, true);
  assert.equal(afterSettings.session.phase, "quiz");
  assert.equal(afterSettings.learningDefaults.newCount, 17);
  checks.push("延迟到达的主窗设置写入保留小窗刚完成的新词和当前阶段");
  const legacy = await saved();
  delete legacy.addedBuiltinBooks;
  await app.close();
  app = null;
  fs.writeFileSync(path.join(runtime, "state.json"), JSON.stringify(legacy));
  await launch();
  const migrated = await saved();
  assert.equal(migrated.selected, legacy.selected);
  assert.deepEqual(
    migrated.progress,
    Object.fromEntries(
      Object.entries(legacy.progress).map(([id, progress]) => [
        id,
        { ...progress, reviewCount: progress.reviewCount ?? 0 },
      ]),
    ),
  );
  assert.deepEqual(migrated.session, legacy.session);
  assert.deepEqual(migrated.records, legacy.records);
  for (const kana of ["JapaneseHiragana", "JapaneseKatakana"]) {
    const basicId = `${kana}_Basic`;
    const name = kana === "JapaneseHiragana" ? "平假名基础版" : "片假名基础版";
    assert.equal(migrated.books.find((book) => book.id === basicId)?.total, 14);
    const source = JSON.parse(fs.readFileSync(path.join(root, `words-list/jp/${basicId}.json`), "utf8"));
    const runtimeWords = JSON.parse(fs.readFileSync(path.join(root, `public/data/${basicId}.json`), "utf8"));
    assert.equal(source.length, 14);
    assert.equal(runtimeWords.length, 14);
    assert.equal(source[0].name, "aiueo");
    assert.equal(new Set(source.map((word) => [...word.notation].sort().join(""))).size, 14);
    await page.getByRole("combobox", { name: "当前词库", exact: true }).click();
    await page.getByRole("option", { name, exact: true }).click();
    await button(page, "查看" + name).click();
    const detail = page.getByRole("dialog", { name, exact: true });
    assert.equal(await detail.locator(".word-table tbody tr").count(), 14);
    await shot(page, `${kana}-basic`);
    await button(detail, "关闭弹窗").click();
    await start("learn", 14, 0);
    const current = (await saved()).session;
    assert.equal(current.all.length, 14);
    assert.equal(current.all[0].word.meaning, "aiueo");
    assert.equal(new Set(current.all.map((card) => card.word.id)).size, 14);
    await mini.locator(".mini-word-line h1").filter({ hasText: source[0].notation }).waitFor();
    await button(mini, "结束学习").click();
    await mini.getByRole("heading", { name: "本轮学习已结束" }).waitFor();
  }
  await button(page, "查看片假名基础版").click();
  await button(page.getByRole("dialog", { name: "片假名基础版", exact: true }), "删除词库").click();
  await button(page.getByRole("dialog", { name: "删除整个词库？", exact: true }), "确认操作").click();
  await app.close();
  app = null;
  await launch();
  assert.equal((await saved()).books.filter((book) => book.id === "JapaneseHiragana_Basic").length, 1);
  assert.equal((await saved()).books.filter((book) => book.id === "JapaneseKatakana_Basic").length, 0);
  checks.push("两本假名基础版各14条标准音行，可在词库查看和学习；旧数据只补充新词库，重启去重且删除后不再添加");
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, sampled }, null, 2),
  );
  console.log(checks.join("\n"));
} finally {
  await app?.close();
}

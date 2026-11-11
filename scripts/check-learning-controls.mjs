import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "evidence/learning-controls");
const runtime = path.join(root, `.runtime/learning-controls-${Date.now()}`);
const id = "custom-quiz-variety";
const words = Array.from({ length: 180 }, (_, i) => ({
  id: `${id}:${i}`,
  text: `term-${String(i).padStart(3, "0")}`,
  meaning: `释义 ${i}`,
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
async function start(mode, fresh = 0, review = 0, all = false) {
  const opened = mini ? null : app.waitForEvent("window");
  await button(page, mode === "learn" ? "学习" : "测试").click();
  const dialog = page.getByRole("dialog", {
    name: mode === "learn" ? "开始一轮学习" : "开始独立测试",
  });
  if (mode === "learn") {
    await dialog.getByLabel("新词数量").fill(String(fresh));
    await dialog.getByLabel("复习数量").fill(String(review));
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
const shot = (target, name) =>
  target.screenshot({
    path: path.join(out, name + ".png"),
    animations: "disabled",
  });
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
      if (i === 0) {
        assert.equal(current.q.word.id, words[0].id);
        assert.equal(current.s.progress[words[0].id].mastered, true);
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
        assert.deepEqual((await saved()).choiceHistory[id], recent);
        const direction = button(mini, "切换出题方向");
        await direction.click();
        await until((s) => s.session.direction === "chinese");
        const reversed = await question();
        assert.equal(reversed.correct, current.q.word.text);
        assert.ok(reversed.options.includes(reversed.correct));
        await direction.click();
        await until((s) => s.session.direction === "foreign");
        assert.deepEqual((await question()).options, current.options);
        recent = reversed.s.choiceHistory[id];
        assert.deepEqual((await saved()).choiceHistory[id], recent);
      }
      const position = current.options.indexOf(current.correct);
      await mini.keyboard.press(String(position + 1));
      await until((s) => s.session.answers.length === i + 1);
    }
    await idle();
    await mini.getByRole("button", { name: "结束测试", exact: true }).click();
    await mini.getByRole("heading", { name: "本次测试已结束" }).waitFor();
    recent = (await saved()).choiceHistory[id];
  }
  checks.push(
    "独立测试两轮各连续5题，同长度词且候选充足时干扰项零近期重复；标熟词仍可测试，按键与显示一致，重启与方向往返保持选项",
  );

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
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, sampled }, null, 2),
  );
  console.log(checks.join("\n"));
} finally {
  await app?.close();
}

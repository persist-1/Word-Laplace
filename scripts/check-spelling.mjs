import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import initialState from "../tests/fixtures/state.cjs";

const root = path.resolve(import.meta.dirname, "..");
const runtime = path.join(root, ".runtime", "spelling-" + Date.now());
const out = path.join(root, "evidence", "spelling");
const seed = initialState();
const id = "custom-spelling";
const words = [
  ["beautiful", "美丽的"],
  ["が", "表示主语的助词"],
  ["한글", "韩文"],
  ["I", "我"],
  [
    "あいうえお",
    "平假名第一行。" + "按词库中列出的顺序练习五个假名。".repeat(9),
  ],
].map(([text, meaning], i) => ({ id: id + ":" + i, text, meaning, phone: "" }));
const book = {
  ...seed.books[0],
  id,
  name: "多语练习",
  total: words.length,
  learned: 0,
};
const night = new Date();
night.setHours(23, 30, 0, 0);
const morning = new Date(night);
morning.setDate(morning.getDate() + 2);
morning.setHours(8, 20);
Object.assign(seed, {
  books: [book],
  selected: id,
  session: null,
  progress: {},
  extraWords: { [id]: words },
  records: [
    {
      ...seed.records[0],
      bookName: book.name,
      started: +night,
      ended: +morning,
      bookId: id,
    },
  ],
  windowPins: { main: false, mini: false },
  windowAppearance: {
    main: { theme: "default", opacity: 1, fontSize: "medium" },
    mini: { theme: "default", opacity: 1, fontSize: "large" },
  },
  learningMotion: { transition: "fade", answer: "glow" },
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

let app, page, mini;
const errors = [];
const button = (target, name) =>
  target.getByRole("button", { name, exact: true });
const check = (name) => page.getByRole("checkbox", { name, exact: true });
const saved = () => page.evaluate(() => window.desktop.load());
const input = () => mini.getByRole("textbox", { name: "补全拼写" });
const shot = async (target, name) => {
  await target.waitForTimeout(240);
  await target.screenshot({
    path: path.join(out, name + ".png"),
    animations: "disabled",
  });
};
async function launch() {
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(e.message));
  await button(page, "设置").waitFor();
  mini = null;
}
async function begin(target, name) {
  const opened = mini ? null : app.waitForEvent("window");
  await button(target, name).click();
  if (opened) {
    mini = await opened;
    mini.setDefaultTimeout(6000);
    mini.on("pageerror", (e) => errors.push(e.message));
  }
  await mini.locator(".mini-shell").waitFor();
}
async function learn(count) {
  await button(page, "学习").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("新词数量").fill(String(count));
  await dialog.getByLabel("复习数量").fill("0");
  await begin(dialog, "开始学习");
  for (let i = 0; i < count; i++) await mini.locator(".rate-3").click();
}
async function ready() {
  await mini.locator('.spelling-bar[aria-busy="false"]').waitFor();
  assert.equal(
    await input().evaluate((el) => document.activeElement === el),
    true,
  );
  const q = (await saved()).session.questions[0];
  assert.equal(await mini.locator(".mini-meaning").innerText(), q.word.meaning);
  assert.equal(await mini.locator(".spelling-slot").count(), q.blanks.length);
  assert.equal(await mini.locator(".answer-option").count(), 0);
  return q.blanks.map((i) => Array.from(q.word.text)[i]).join("");
}
// Apply the same appearance broadcast as the settings window, without
// persisting the temporary backdrop or changing the task under test.
async function checkSpellingFrame(name) {
  const state = await saved();
  const appearance = state.windowAppearance.mini;
  async function show(theme, opacity, enabled) {
    const next = structuredClone(state);
    Object.assign(next.windowAppearance.mini, {
      theme,
      opacity,
      readabilityEnabled: enabled,
    });
    await app.evaluate(({ BrowserWindow }, next) => {
      const win = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().endsWith("#mini"),
      );
      win.webContents.send("state:update", next);
    }, next);
    await mini.waitForFunction(
      ([theme, opacity, enabled]) => {
        const root = document.documentElement;
        const strength = Number(
          root.style.getPropertyValue("--readability-strength"),
        );
        return (
          root.dataset.theme === theme &&
          root.style.getPropertyValue("--surface-opacity") ===
            String(opacity) &&
          Math.abs(strength - (enabled ? (1 - opacity) / 0.95 : 0)) < 0.0001
        );
      },
      [theme, opacity, enabled],
    );
  }
  const backdrop = await mini.addStyleTag({
    content:
      "body { background: linear-gradient(110deg, #502351, #bc421a 43%, #371e41 68%, #16151e) }",
  });
  try {
    for (const [theme, opacity, enabled] of [
      ["default", 0.05, true],
      ["carbon", 0.45, true],
      ["carbon", 0.05, false],
      ["default", 1, true],
    ]) {
      await show(theme, opacity, enabled);
      await input().focus();
      if (opacity === 0.05 && enabled) await shot(mini, name);
      const frame = await input().evaluate((el) => {
        const field = el.parentElement;
        const count = el.nextElementSibling;
        const style = getComputedStyle(el);
        const outer = getComputedStyle(field);
        const box = field.getBoundingClientRect();
        const text = el.getBoundingClientRect();
        const counter = count.getBoundingClientRect();
        return {
          innerShadow: style.boxShadow,
          innerBorder: style.borderRightWidth,
          innerOutline: style.outlineStyle,
          outerBorder: outer.borderRightWidth,
          outerShadow: outer.boxShadow,
          leftGap: counter.left - text.right,
          rightGap: box.right - counter.right,
          centered:
            Math.abs(
              (counter.top + counter.bottom - text.top - text.bottom) / 2,
            ) < 1,
          slotColor: getComputedStyle(document.querySelector(".spelling-slot"))
            .color,
          promptColor: getComputedStyle(
            document.querySelector(".spelling-area h1"),
          ).color,
        };
      });
      assert.equal(frame.innerShadow, "none", JSON.stringify(frame));
      assert.equal(frame.innerBorder, "0px");
      assert.equal(frame.innerOutline, "none");
      assert.ok(parseFloat(frame.outerBorder) > 0);
      assert.ok(frame.centered && frame.leftGap > 0 && frame.rightGap > 0);
      if (opacity === 0.05 && enabled) {
        assert.match(frame.outerShadow, /rgb\(16, 25, 21\)/);
        assert.equal(frame.slotColor, frame.promptColor);
      }
    }
  } finally {
    await backdrop.evaluate((el) => el.remove());
    await show(
      appearance.theme,
      appearance.opacity,
      appearance.readabilityEnabled !== false,
    );
  }
}
async function select(label, value) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: value, exact: true }).click();
}

try {
  await launch();
  await button(page, "任务记录").click();
  await page.locator(".record-row").first().click();
  assert.match(
    await page.locator(".report-title").innerText(),
    /23:30 — .+ 08:20/,
  );
  await shot(page, "01-interval");
  await button(page, "关闭弹窗").click();
  await button(page, "设置").click();
  assert.ok(await check("双向巩固").isChecked());
  for (const label of ["看原词选中文", "看中文选原词", "拼写测试"])
    await check(label).check();
  await page.getByText("每词 5 题", { exact: true }).waitFor();
  await page.locator(".toast").waitFor({ state: "hidden" });
  await shot(page, "02-settings");
  for (const label of ["双向巩固", "看原词选中文", "看中文选原词"])
    await check(label).uncheck();
  await learn(2);
  const letters = await ready();
  const blanks = (await saved()).session.questions[0].blanks;
  await shot(mini, "03-prompt");
  await checkSpellingFrame("12-learning-transparent");
  await check("拼写测试").uncheck();
  await page.getByText("跳过检验", { exact: true }).waitFor();
  await app.close();
  await launch();
  await begin(page, "继续学习");
  assert.equal(await ready(), letters);
  assert.deepEqual((await saved()).session.questions[0].blanks, blanks);
  assert.deepEqual((await saved()).learningChecks, []);
  await input().fill("xxxx");
  assert.ok(await button(mini, "提交").isDisabled());
  await shot(mini, "04-overflow");
  await input().press("Backspace");
  await input().press("Enter");
  await button(mini, "继续").waitFor();
  await shot(mini, "05-retry");
  await button(mini, "继续").click();
  assert.equal(await ready(), "が");
  await shot(mini, "06-kana");
  const cdp = await mini.context().newCDPSession(mini);
  await cdp.send("Input.imeSetComposition", {
    text: "が",
    selectionStart: 1,
    selectionEnd: 1,
  });
  await input().dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert.equal((await saved()).session.answers.length, 1);
  await cdp.send("Input.insertText", { text: "が" });
  assert.equal(await input().inputValue(), "が");
  await input().press("Enter");
  const retry = await ready();
  await input().pressSequentially(retry.toUpperCase());
  await shot(mini, "07-typed");
  await button(mini, "提交").click();
  await button(mini, "查看学习记录").waitFor();
  const record = (await saved()).records[0];
  assert.deepEqual(
    record.answers.map((a) => a.result),
    ["wrong", "correct", "correct"],
  );
  assert.equal(record.total, 2);
  assert.deepEqual(record.checks, ["spelling"]);
  await learn(1);
  await button(mini, "查看学习记录").waitFor();
  const before = await saved();
  assert.equal(before.records[0].newCount, 1);
  assert.deepEqual(before.records[0].checks, []);
  assert.equal(before.records[0].answers.length, 0);
  await button(mini, "查看学习记录").click();
  await page.getByText("已跳过", { exact: true }).waitFor();
  assert.equal(await page.locator(".report-toolbar").count(), 0);
  await button(page, "关闭弹窗").click();
  await button(page, "测试").click();
  await select("词汇范围", "全部词汇");
  await select("出题顺序", "顺序测试");
  await select("出题方向", "拼写测试");
  await shot(page, "08-test");
  await begin(page.getByRole("dialog"), "开始测试");
  await ready();
  await input().fill("xxx");
  await checkSpellingFrame("13-test-transparent");
  await input().press("Enter");
  assert.equal(await ready(), "が");
  await button(mini, "不知道").click();
  const korean = await ready();
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().endsWith("#mini"),
    );
    const { x, y } = win.getBounds();
    win.setBounds({ x, y, width: 350, height: 150 });
  });
  await mini.waitForFunction(() => innerWidth === 350);
  await shot(mini, "09-korean");
  await checkSpellingFrame("14-small-transparent");
  await input().fill(korean);
  await input().press("Enter");
  assert.equal(await ready(), "I");
  await button(mini, "结束测试").click();
  await button(mini, "查看测试报告").click();
  await page.locator(".report-title").waitFor();
  const after = await saved();
  assert.deepEqual(after.progress, before.progress);
  const report = after.records[0];
  assert.equal(report.total, 5);
  assert.deepEqual(
    report.answers.map((a) => a.result),
    ["wrong", "unknown", "correct", "unanswered", "unanswered"],
  );
  assert.ok(report.answers.every((a) => a.direction === "spelling"));
  assert.equal(
    await page
      .locator(".answer-choice")
      .getByText("拼写测试", { exact: true })
      .count(),
    5,
  );
  await shot(page, "10-report");
  await button(page, "测试筛选词").click();
  assert.match(
    await page.getByRole("combobox", { name: "出题方向" }).innerText(),
    /拼写测试/,
  );
  await button(
    page.getByRole("dialog", { name: "测试筛选词" }),
    "取消",
  ).click();
  await button(page, "关闭弹窗").click();
  await button(page, "设置").click();
  for (const label of ["双向巩固", "看中文选原词", "看原词选中文", "拼写测试"])
    await check(label).check();
  await learn(1);
  const directions = ["foreign", "chinese", "chinese", "foreign", "spelling"];
  for (let i = 0; i < 4; i++) {
    await mini
      .locator('.mini-answer-bar[aria-busy="false"] .answer-option')
      .first()
      .waitFor();
    const live = (await saved()).session;
    assert.deepEqual(
      live.questions.map((q) => q.direction),
      directions.slice(i),
    );
    const q = live.questions[0];
    const correct = q.direction === "foreign" ? q.word.meaning : q.word.text;
    assert.equal(
      await mini
        .locator(".mini-phase-strip li")
        .last()
        .getAttribute("aria-label"),
      "学习检验，已完成 " + i + " / 5",
    );
    await mini
      .locator(".answer-option")
      .filter({ has: mini.getByText(correct, { exact: true }) })
      .click();
  }
  assert.equal(await ready(), "I");
  await input().fill("i");
  await input().press("Enter");
  await button(mini, "查看学习记录").waitFor();
  assert.deepEqual(
    (await saved()).records[0].answers.map((a) => a.direction),
    directions,
  );
  for (const label of ["双向巩固", "看原词选中文", "看中文选原词"])
    await check(label).uncheck();
  await button(page, "窗口配置").click();
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await page.getByRole("radio", { name: "碳纤维", exact: true }).click();
  await learn(1);
  const kana = await ready();
  assert.equal(
    await mini
      .locator(".spelling-area .mini-meaning")
      .evaluate((el) => el.scrollHeight > el.clientHeight),
    true,
  );
  await shot(mini, "11-dark-long");
  const area = mini.locator(".spelling-area");
  assert.ok(
    await area.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  );
  const hint = area.locator(".mini-meaning");
  const wordTop = (await area.locator("h1").boundingBox()).y;
  await hint.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  assert.ok(await hint.evaluate((el) => el.scrollTop > 0));
  assert.equal((await area.locator("h1").boundingBox()).y, wordTop);
  await input().fill(kana);
  await button(mini, "提交").click();
  await button(mini, "查看学习记录").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "跨日、配置、续题、退格、输入法合成、队尾重考、跳过、独立测试和报告通过",
  );
} catch (err) {
  console.error(errors);
  for (const target of [page, mini])
    if (target && !target.isClosed())
      console.error(await target.locator("body").innerText());
  throw err;
} finally {
  await app?.close();
}

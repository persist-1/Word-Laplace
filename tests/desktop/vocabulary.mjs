import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "evidence/vocabulary");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(root, ".runtime"), { recursive: true });
const env = {
  ...process.env,
  LAPACE_RUNTIME: fs.mkdtempSync(path.join(root, ".runtime", "vocabulary-")),
};
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "LAPACE_TEST_SEED",
  "LAPACE_DEV_URL",
  "LAPACE_DEMO_RUNTIME",
])
  delete env[key];
const app = await electron.launch({ args: [root], env });
const p = await app.firstWindow();
const errors = [];
function watch(page) {
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(e.message));
}
watch(p);
const saved = () => p.evaluate(() => window.desktop.load());
const role = (page, role, name) => page.getByRole(role, { name, exact: true });
const click = (name, page = p) => role(page, "button", name).click();
async function select(label, name) {
  await role(p, "combobox", label).click();
  await role(p, "option", name).click();
}
async function shot(name, page = p) {
  await page.waitForTimeout(220);
  await page.screenshot({
    path: path.join(out, name + ".png"),
    animations: "disabled",
  });
}
let mini;
try {
  await role(p, "button", "设置").waitFor();
  const state = await saved();
  assert.deepEqual(
    state.books.filter((b) => b.id.startsWith("ja-jlpt-")).map((b) => b.total),
    [725, 666, 1761, 1938, 3542],
  );
  const topics = state.books.filter((b) => b.id.startsWith("ja-topic-"));
  assert.equal(topics.length, 22);
  assert.equal(state.books.length, 8 + topics.length);
  assert.equal(state.records.length, 0);
  await shot("default-groups");
  await click("查看分组主题日语合集");
  assert.equal(await p.locator(".group-member").count(), topics.length);
  await shot("topic-group");
  await click("关闭弹窗");
  await select("词库视图", "全部词库");
  await select("当前词库", "日语 N5 词汇");
  await click("查看日语 N5 词汇");
  const search = role(p, "textbox", "搜索单词");
  await search.fill("おかね");
  await role(p, "button", "编辑お金").waitFor();
  await shot("01-search");
  const flat = role(p, "button", "查看声调 おかね 0");
  await flat.press("Enter");
  await p.locator(".pitch-contour").waitFor();
  await shot("pitch-flat");
  await p.keyboard.press("Escape");
  await p.locator(".pitch-popup:popover-open").waitFor({ state: "hidden" });
  assert.ok(await flat.evaluate((el) => document.activeElement === el));
  await click("编辑お金");
  const input = p.getByLabel("读音", { exact: true });
  assert.equal(await input.inputValue(), "おかね");
  const accent = role(p, "textbox", "声调");
  assert.equal(await accent.inputValue(), "0");
  await accent.fill("4");
  await click("保存修改");
  await p.getByText("读音共 3 拍，声调请输入 0–3 的整数").waitFor();
  await shot("pitch-invalid");
  await input.fill("okane");
  assert.equal(await accent.inputValue(), "");
  await click("保存修改");
  await p.getByText("日语读音请填写完整假名").waitFor();
  await shot("02-error");
  await input.fill("おかね");
  await accent.fill("０");
  await click("保存修改");
  await role(p, "button", "编辑お金").waitFor();
  await flat.waitFor();
  await click("编辑お金");
  await accent.fill("");
  await click("保存修改");
  await role(p, "button", "编辑お金").waitFor();
  assert.equal(await flat.count(), 0);
  await click("编辑お金");
  await accent.fill("0");
  await click("保存修改");
  await flat.waitFor();
  await search.fill("あたま");
  await role(p, "button", "查看声调 あたま 2、3").click();
  await p
    .locator(".pitch-popup:popover-open .pitch-contour svg")
    .last()
    .waitFor();
  assert.equal(
    await p.locator(".pitch-popup:popover-open .pitch-contour svg").count(),
    2,
  );
  await shot("pitch-multiple");
  await click("关闭声调");
  await click("关闭弹窗");
  await click("设置");
  await role(p, "checkbox", "双向巩固").uncheck();
  for (const name of ["看原词选读音", "看读音选原词", "拼写测试"])
    await role(p, "checkbox", name).check();
  await p.locator(".toast").waitFor({ state: "hidden" });
  await shot("03-checks");
  await click("学习");
  await p.getByLabel("新词数量", { exact: true }).fill("1");
  await p.getByLabel("复习数量", { exact: true }).fill("0");
  const opened = app.waitForEvent("window");
  await click("开始学习");
  mini = await opened;
  watch(mini);
  await mini.locator(".rate-3").waitFor();
  assert.equal(await mini.locator(".mini-word-line h1").innerText(), "会う");
  assert.equal(await mini.locator(".phonetic").innerText(), "あう");
  await shot("04-learn", mini);
  const tone = role(mini, "button", "查看声调 あう 1");
  assert.equal(await mini.locator(".pitch-popup:popover-open").count(), 0);
  await role(p, "tab", "通用").click();
  const toggle = role(p, "checkbox", "小窗显示日语声调");
  await toggle.uncheck();
  await tone.waitFor({ state: "hidden" });
  await toggle.check();
  await tone.waitFor();
  await shot("pitch-settings");
  await tone.click();
  await mini.locator(".pitch-contour").waitFor();
  await shot("pitch-learn", mini);
  await mini.keyboard.press("Escape");
  const grip = mini.locator('.mini-grip[data-corner="se"]');
  for (let i = 0; i < 9; i++) await grip.press("ArrowLeft");
  await mini.waitForFunction(() => innerWidth === 350);
  await shot("pitch-min", mini);
  await tone.press("Enter");
  await mini.locator(".pitch-contour").waitFor();
  await shot("pitch-min-open", mini);
  const bounds = await mini.locator(".pitch-popup:popover-open").boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 351);
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 151);
  await mini.keyboard.press("Escape");
  await grip.press("Home");
  await mini.waitForFunction(() => innerWidth === 560);
  await mini.locator(".rate-3").click();
  const choose = async (value, name) => {
    const item = mini
      .locator(".answer-option")
      .filter({ has: mini.getByText(value, { exact: true }) });
    await item.waitFor();
    assert.equal(
      await mini.locator(".answer-option:not(.unknown-option)").count(),
      3,
    );
    assert.ok(
      await mini
        .locator(".mini-word-area")
        .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
      "Short question should fit",
    );
    if (name === "05-reading" || name === "09-test")
      assert.equal(await mini.locator(".pitch-trigger").count(), 0);
    if (name === "06-written") assert.ok(await tone.isVisible());
    await shot(name, mini);
    await item.click();
  };
  await choose("あう", "05-reading");
  await choose("会う", "06-written");
  const spelling = role(mini, "textbox", "补全拼写");
  await spelling.waitFor();
  const q = (await saved()).session.questions[0];
  assert.equal(q.word.reading, "あう");
  assert.equal(await mini.locator(".mini-meaning").innerText(), "会う · 见面");
  assert.equal(await mini.locator(".pitch-trigger").count(), 0);
  await shot("07-spell", mini);
  await spelling.fill("ん");
  await spelling.press("Enter");
  await mini.locator(".feedback-word .pitch-trigger").waitFor();
  await shot("pitch-feedback", mini);
  await click("继续", mini);
  await spelling.waitFor();
  const retry = (await saved()).session.questions[0];
  assert.equal(await mini.locator(".pitch-trigger").count(), 0);
  await spelling.fill(retry.blanks.map((i) => retry.word.reading[i]).join(""));
  await spelling.press("Enter");
  await role(mini, "button", "查看学习记录").waitFor();
  const completed = await saved();
  assert.deepEqual(
    completed.records[0].answers.map((a) => a.result),
    ["correct", "correct", "wrong", "correct"],
  );
  await click("测试");
  await select("词汇范围", "全部词汇");
  await select("出题顺序", "顺序测试");
  await select("出题方向", "原词 → 读音");
  await p.getByText("共 725 词 · 可测试 557 词").waitFor();
  await shot("08-eligible");
  await click("开始测试");
  await choose("あう", "09-test");
  await mini.locator(".mini-word-line h1").filter({ hasText: "青" }).waitFor();
  await click("结束测试", mini);
  await click("查看测试报告", mini);
  await p.locator(".report-title").waitFor();
  const finished = await saved();
  assert.equal(finished.records[0].total, 557);
  assert.equal(finished.records[0].answers[0].correct, "あう");
  assert.equal(
    finished.records[0].answers.filter((a) => a.result === "unanswered").length,
    556,
  );
  assert.deepEqual(finished.progress, completed.progress);
  await p.locator(".answer-row .pitch-trigger").first().waitFor();
  await shot("10-report");
  await click("关闭弹窗");
  await click("词库管理");
  for (const n of ["numbers", 4, 3, 2, 1]) {
    const name = n === "numbers" ? "主题日语-数字" : "日语 N" + n + " 词汇";
    await select("当前词库", name);
    await click("学习");
    await p.getByLabel("新词数量", { exact: true }).fill("1");
    await p.getByLabel("复习数量", { exact: true }).fill("0");
    await click("开始学习");
    await mini.locator(".rate-3").waitFor();
    const word = (await saved()).session.queue[0].word;
    assert.equal(word.language, "ja");
    assert.ok(word.reading);
    assert.equal(
      await mini.locator(".mini-word-line h1").innerText(),
      word.text,
    );
    if (n === "numbers") {
      assert.equal(word.text, "一");
      await role(mini, "button", "查看声调 いち 2").waitFor();
    }
    await shot(n === "numbers" ? "learn-numbers" : "learn-n" + n, mini);
    await click("结束学习", mini);
    await role(mini, "button", "查看学习记录").waitFor();
  }
  await click("测试");
  await select("词汇范围", "全部词汇");
  await select("出题顺序", "顺序测试");
  await select("出题方向", "读音 → 原词");
  await p.getByText("共 3542 词 · 可测试 2881 词").waitFor();
  await click("开始测试");
  await mini.locator(".answer-option").first().waitFor();
  const first = (await saved()).session.questions[0].word;
  await choose(first.text, "11-n1-test");
  await mini
    .locator(".mini-progress-line")
    .filter({ hasText: "2 /" })
    .waitFor();
  await click("结束测试", mini);
  await role(mini, "button", "查看测试报告").waitFor();
  assert.equal((await saved()).records[0].total, 2881);

  await app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [file],
      });
    },
    path.join(root, "words-list/ja/ja-jlpt-n5.json"),
  );
  await click("导入词库");
  await role(p, "button", "查看日语 N5 词汇（2）").waitFor();
  const imported = await saved(),
    copy = imported.books.at(-1);
  assert.equal(copy.language, "ja");
  assert.equal(imported.extraWords[copy.id].length, 725);
  assert.equal(imported.extraWords[copy.id][0].reading, "あう");
  assert.deepEqual(imported.extraWords[copy.id][0].ja.pitchAccent, [1]);
  assert.equal(
    imported.extraWords[copy.id][0].id.split(":")[1],
    q.word.id.split(":")[1],
  );
  // Exercise the densest built-in pattern on an isolated, editable import.
  await click("查看" + copy.name);
  await click("编辑会う");
  await role(p, "textbox", "词汇").fill("切り替える");
  await input.fill("きりかえる");
  await accent.fill("0,3,4");
  await role(p, "textbox", "中文释义").fill("切换");
  await click("保存修改");
  await role(p, "button", "编辑切り替える").waitFor();
  await click("关闭弹窗");
  await select("当前词库", copy.name);
  await click("学习");
  await p.getByLabel("新词数量", { exact: true }).fill("1");
  await click("开始学习");
  await mini.locator(".rate-3").waitFor();
  for (let i = 0; i < 9; i++) await grip.press("ArrowLeft");
  await mini.waitForFunction(() => innerWidth === 350);
  await click("查看声调 きりかえる 0、3、4", mini);
  await mini.locator(".pitch-contour").nth(2).waitFor();
  await shot("pitch-min-triple", mini);
  const popup = mini.locator(".pitch-popup:popover-open");
  assert.ok(
    await popup.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  );
  const rect = await popup.boundingBox();
  const actions = await mini.locator(".rate-3").boundingBox();
  assert.ok(rect.y + rect.height <= actions.y);
  await mini.keyboard.press("Escape");
  await grip.press("Home");
  await click("结束学习", mini);
  await role(mini, "button", "查看学习记录").waitFor();
  await select("当前词库", "主题日语-数字");
  await click("测试");
  await select("词汇范围", "全部词汇");
  await select("出题顺序", "顺序测试");
  await select("出题方向", "原词 → 读音");
  await click("开始测试");
  await mini.locator(".answer-option").first().waitFor();
  assert.equal((await saved()).session.bookId, "ja-topic-numbers");
  assert.equal(await mini.locator(".pitch-trigger").count(), 0);
  await choose("いち", "test-numbers");
  await mini.locator(".mini-word-line h1").filter({ hasText: "二" }).waitFor();
  await click("结束测试", mini);
  await role(mini, "button", "查看测试报告").waitFor();
  assert.equal((await saved()).records[0].answers[0].result, "correct");
  assert.deepEqual(errors, []);
  console.log(
    "JLPT and topic books: search, editing, readings, spelling, learning and independent tests passed",
  );
} catch (error) {
  console.error((await p.locator("body").innerText()).slice(-350));
  if (mini) console.error((await mini.locator("body").innerText()).slice(-240));
  throw error;
} finally {
  await app.close();
}

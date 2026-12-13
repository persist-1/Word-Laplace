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
    state.books.filter((b) => b.language === "ja").map((b) => b.total),
    [725, 666, 1761, 1938, 3542],
  );
  assert.equal(state.books.length, 8);
  assert.equal(state.records.length, 0);
  await select("当前词库", "日语 N5 词汇");
  await click("查看日语 N5 词汇");
  const search = role(p, "textbox", "搜索单词");
  await search.fill("おかね");
  await role(p, "button", "编辑お金").waitFor();
  await shot("01-search");
  await click("编辑お金");
  const input = p.getByLabel("读音", { exact: true });
  assert.equal(await input.inputValue(), "おかね");
  await input.fill("okane");
  await click("保存修改");
  await p.getByText("日语读音请填写完整假名").waitFor();
  await shot("02-error");
  await input.fill("おかね");
  await click("保存修改");
  await role(p, "button", "编辑お金").waitFor();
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
  await shot("07-spell", mini);
  await spelling.fill(q.blanks.map((i) => q.word.reading[i]).join(""));
  await spelling.press("Enter");
  await role(mini, "button", "查看学习记录").waitFor();
  const completed = await saved();
  assert.deepEqual(
    completed.records[0].answers.map((a) => a.result),
    ["correct", "correct", "correct"],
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
  await shot("10-report");
  await click("关闭弹窗");
  await click("词库管理");
  for (const n of [4, 3, 2, 1]) {
    const name = "日语 N" + n + " 词汇";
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
    await shot("learn-n" + n, mini);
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
  assert.equal(
    imported.extraWords[copy.id][0].id.split(":")[1],
    q.word.id.split(":")[1],
  );
  assert.deepEqual(errors, []);
  console.log(
    "JLPT search, editing, both reading directions, spelling, learning and independent report passed",
  );
} catch (error) {
  console.error((await p.locator("body").innerText()).slice(-350));
  if (mini) console.error((await mini.locator("body").innerText()).slice(-240));
  throw error;
} finally {
  await app.close();
}

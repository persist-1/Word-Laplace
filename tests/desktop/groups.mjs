import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import initial from "../fixtures/state.cjs";
const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "evidence/groups");
const runtime = path.join(root, ".runtime", "groups-" + Date.now());
const seed = initial();
const a = "基础词汇",
  b = "核心词汇",
  c = "日语入门",
  name = "每日练习";
const tables = [
  [
    ["apple", "苹果"],
    ["rain", "雨"],
  ],
  [
    ["apple", "苹果"],
    ["read", "阅读"],
    ["book", "书"],
  ],
  [
    ["猫", "猫"],
    ["本", "书"],
  ],
];
const books = [a, b, c].map((label, i) => ({
  ...seed.books[0],
  name: label,
  cover: ["Aa", "B", "あ"][i],
  tone: i,
  id: "custom-g" + i,
  total: tables[i].length,
  lang: i === 2 ? "日语" : "英语",
  learned: 0,
}));
Object.assign(seed, {
  books: [...books, ...seed.books],
  selected: books[0].id,
  session: null,
  records: [],
  progress: {},
  windowPins: { main: false, mini: false },
  learningMotion: { transition: "none", answer: "none" },
  windowAppearance: {
    main: { theme: "default", opacity: 1, fontSize: "medium" },
    mini: { theme: "default", opacity: 1, fontSize: "medium" },
  },
  extraWords: Object.fromEntries(
    books.map((book, i) => [
      book.id,
      tables[i].map(([text, meaning], j) => ({
        text,
        meaning,
        phone: "",
        id: book.id + ":" + j,
      })),
    ]),
  ),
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
let app, p, m;
const errors = [];
const saved = () => p.evaluate(() => window.desktop.load());
const role = (target, r, name) => target.getByRole(r, { name, exact: true });
const btn = (name, target = p) => role(target, "button", name);
const click = (name, target = p) => btn(name, target).click();
const box = (name) => role(p, "checkbox", name);
const dialog = () => p.locator("dialog[open]").last();
const shot = async (name, target = p) => {
  await target.waitForTimeout(220);
  await target.screenshot({
    path: path.join(out, name + ".png"),
    animations: "disabled",
  });
};
async function launch() {
  app = await electron.launch({ args: [root], env });
  p = await app.firstWindow();
  m = null;
  p.setDefaultTimeout(5500);
  p.on("pageerror", (e) => errors.push(e.message));
  await btn("新建分组").waitFor();
}
async function size(w, h) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) =>
      BrowserWindow.getAllWindows()
        .find((w) => !w.webContents.getURL().endsWith("#mini"))
        .setSize(w, h),
    [w, h],
  );
}
async function create(label, items) {
  await click("新建分组");
  await p.getByLabel("分组名称").fill(label);
  for (const item of items) await box(item).check();
  if (label === name) await shot("01-create");
  await click("创建分组");
  await btn("添加词库").waitFor();
}
const close = () => click("关闭弹窗", dialog());
async function select(label, value) {
  await role(p, "combobox", label).click();
  await role(p, "option", value).click();
}
async function start(label, target = dialog()) {
  const opened = m ? null : app.waitForEvent("window");
  await click(label, target);
  if (opened) {
    m = await opened;
    m.setDefaultTimeout(6000);
    m.on("pageerror", (e) => errors.push(e.message));
  }
  await m.locator(".mini-shell").waitFor();
}
async function order(list) {
  const read = () =>
    p.locator(".member-view > span > strong").allTextContents();
  for (let i = 0; i < 20; i++) {
    if (JSON.stringify(await read()) === JSON.stringify(list)) return;
    await p.waitForTimeout(60);
  }
  assert.deepEqual(await read(), list);
}
try {
  await launch();
  await size(960, 540);
  const presets = (await saved()).groups;
  assert.deepEqual(presets.map((g) => g.name), [
    "雅思合集", "JLPT词库", "主题日语合集",
  ]);
  await click("查看分组雅思合集");
  await order(["雅思听力基础", "雅思核心词汇"]);
  await p.locator(".rank-handle").first().press("ArrowDown");
  await order(["雅思核心词汇", "雅思听力基础"]);
  await close();
  await create(name, [a, b, c]);
  await order([a, b, c]);
  await shot("02-grid");
  const handles = p.locator(".rank-handle");
  await handles.nth(0).dragTo(handles.nth(2));
  await order([b, c, a]);
  await click("组内行式显示");
  await handles.nth(2).dragTo(handles.nth(0));
  await order([a, b, c]);
  await handles.first().press("ArrowDown");
  await order([b, a, c]);
  await shot("03-list");
  await click("查看" + a, dialog());
  await role(p, "dialog", a).waitFor();
  await close();
  await close();
  await shot("04-home");
  assert.equal(await btn("查看" + a).count(), 0);
  await click("行式显示");
  await shot("05-home-list");
  await click("卡片显示");
  await select("词库视图", "全部词库");
  await btn("查看" + a).waitFor();
  await select("词库视图", "分组视图");
  await create("空分组", []);
  await close();
  assert.ok(await btn("选择分组空分组").isDisabled());
  for (const mode of ["学习", "测试"]) {
    await click(mode);
    const picker = role(dialog(), "combobox", "词库");
    await picker.click();
    await click("分组词库", dialog().locator(".scope-tabs:visible"));
    const empty = role(dialog(), "option", "空分组");
    assert.equal(await empty.getAttribute("aria-disabled"), "true");
    await empty.click({ force: true });
    assert.equal(await picker.innerText(), a);
    assert.equal(await picker.getAttribute("aria-expanded"), "true");
    assert.equal(await role(dialog(), "option", a).count(), 0);
    await role(dialog(), "option", name).click();
    assert.equal(await picker.innerText(), name);
    await picker.click();
    await click("单独词库", dialog().locator(".scope-tabs:visible"));
    assert.equal(await role(dialog(), "option", name).count(), 0);
    await role(dialog(), "option", a).click();
    assert.equal(await picker.innerText(), a);
    await close();
  }
  await click("查看分组空分组");
  await click("添加词库");
  await box(a).check();
  await click("添加");
  await order([a]);
  await click("重命名分组");
  await p.getByLabel("分组名称").fill("共享分组");
  await click("保存");
  await close();
  await role(p, "combobox", "当前词库").click();
  await click("分组词库", p.locator(".scope-tabs:visible"));
  await p.getByLabel("搜索当前词库").fill(a);
  assert.equal(await p.getByRole("option").count(), 2);
  await shot("06-select");
  await role(p, "option", name).click();
  await click("设置");
  await size(1440, 810);
  await role(p, "tab", "学习配置").press("End");
  await box("合并重复词汇").waitFor();
  await p.locator(".toast").waitFor({ state: "hidden" });
  await shot("07-settings");
  assert.ok(!(await box("合并重复词汇").isChecked()));
  await box("合并重复词汇").check();
  await role(p, "tab", "通用").press("Home");
  await box("双向巩固").uncheck();
  await role(p, "tab", "学习配置").press("ArrowRight");
  assert.equal(await box("双向巩固").count(), 0);
  await select("词汇范围", "全部词汇");
  await select("出题顺序", "顺序测试");
  await select("出题方向", "拼写测试");
  await shot("08-test-defaults");
  await click("学习");
  const setup = dialog();
  await setup.getByLabel("新词数量").fill("6");
  await setup.getByLabel("复习数量").fill("0");
  await shot("09-start");
  await start("开始学习");
  await m.locator(".rate-3").waitFor();
  const task = (await saved()).session;
  assert.deepEqual(
    task.all.map((t) => t.word.text),
    ["apple", "read", "book", "rain", "猫", "本"],
  );
  await m.locator(".rate-3").click();
  const progress = (await saved()).progress;
  assert.ok(progress["custom-g0:0"].learned && progress["custom-g1:0"].learned);
  await click("词库管理");
  await click("查看分组" + name);
  await click("从分组移出" + a);
  await order([b, c]);
  await close();
  assert.deepEqual(
    (await saved()).session.group.members.map((b) => b.name),
    [b, a, c],
  );
  await app.close();
  await launch();
  assert.deepEqual(
    (await saved()).groups.find((g) => g.name === "雅思合集").bookIds,
    ["IELTS_Basic", "IELTS_Listen_Basic"],
  );
  await start("继续学习", p);
  await m.locator(".rate-3").waitFor();
  assert.equal((await saved()).session.queue.length, 5);
  for (let i = 0; i < 5; i++) await m.locator(".rate-3").click();
  await click("查看学习记录", m);
  await p.locator(".learning-word-details summary").click();
  await shot("10-report");
  assert.match(
    await p.locator(".learning-word-details").innerText(),
    /核心词汇、基础词汇/,
  );
  await close();
  await click("词库管理");
  await click("查看分组" + name);
  await click("添加词库");
  await box(a).check();
  await click("添加");
  await close();
  await click("测试");
  assert.equal(await role(p, "combobox", "出题方向").innerText(), "拼写测试");
  await start("开始测试");
  await m.locator(".spelling-field").waitFor();
  assert.equal((await saved()).session.questions.length, 6);
  await click("不知道", m);
  await click("结束测试", m);
  await click("查看测试报告", m);
  await p.locator(".report-title").waitFor();
  await shot("11-test-report");
  await click("测试筛选词");
  await click("开始测试", dialog());
  await m.locator(".spelling-field").waitFor();
  assert.equal((await saved()).session.questions.length, 6);
  assert.equal(
    (await saved()).session.questions.find((q) => q.word.text === "apple").word
      .linked.length,
    2,
  );
  await click("结束测试", m);
  await click("设置");
  await role(p, "tab", "通用").click();
  await box("合并重复词汇").uncheck();
  await click("测试");
  await start("开始测试");
  await m.locator(".spelling-field").waitFor();
  assert.equal((await saved()).session.questions.length, 7);
  await click("切换出题方向", m);
  await m.locator(".answer-option").first().waitFor();
  const offered = (await saved()).session.offers.foreign.options;
  assert.equal(offered.length, 3);
  assert.ok(offered.every((o) => ["苹果", "阅读", "书", "雨"].includes(o)));
  await click("结束测试", m);
  await click("词库管理");
  await click("查看分组共享分组");
  await click("解散分组");
  await shot("12-dissolve");
  await dialog().locator("button.primary,button.danger").last().click();
  assert.ok((await saved()).progress["custom-g0:0"].learned);
  assert.equal((await saved()).groups.length, presets.length + 1);
  await click("设置");
  await click("窗口配置");
  await role(p, "radio", "碳纤维").click();
  await role(p, "slider", "字体大小").press("End");
  await size(960, 540);
  await click("学测配置");
  await p.locator(".toast").waitFor({ state: "hidden" });
  await shot("13-dark-settings");
  await click("词库管理");
  const longName = "日语与英语综合练习 · 初级词汇复习计划".repeat(2);
  const extra = seed.books.slice(3, 10);
  await create(longName, [a, ...extra.map((b) => b.name)]);
  await p.waitForFunction(
    () => document.querySelectorAll(".group-member").length === 8,
  );
  await shot("14-dark-members");
  await close();
  await p.locator(".toast").waitFor({ state: "hidden" });
  await shot("15-dark-home");
  assert.equal(
    await p
      .locator(".library-tools")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  assert.equal(await p.locator(".cover-count").first().innerText(), "+3");
  for (const cover of await p.locator(".cover-tray .book-cover strong").all()) {
    assert.ok(
      await cover.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }
  await click("选择分组" + longName);
  await click("学习");
  const beforeRead = await saved();
  const delayRead = () =>
    p.evaluate((id) => {
      const real = window.fetch.bind(window);
      window.fetch = (input, ...args) =>
        String(input).endsWith("/" + id + ".json")
          ? new Promise((_, reject) => {
              window.failLoad = () => {
                window.fetch = real;
                reject(new Error("delayed read"));
              };
            })
          : real(input, ...args);
    }, extra[0].id);
  await delayRead();
  await click("开始学习", dialog());
  await click("取消读取", dialog());
  await p.evaluate(() => window.failLoad());
  assert.deepEqual((await saved()).session, beforeRead.session);
  await click("学习");
  await delayRead();
  await click("开始学习", dialog());
  await p.locator(".loading-inline").waitFor();
  await shot("16-waiting");
  await p.evaluate(() => window.failLoad());
  await btn("重试", dialog()).waitFor();
  await shot("17-failure");
  assert.ok(
    await dialog().evaluate(
      (el) =>
        el.querySelector(".inline-error").getBoundingClientRect().bottom <=
        el.querySelector(".modal-footer").getBoundingClientRect().top,
    ),
  );
  assert.deepEqual((await saved()).session, beforeRead.session);
  await click("重试", dialog());
  await m.locator(".rate-3").waitFor();
  assert.equal((await saved()).session.group.members.length, 8);
  await click("查看分组" + longName);
  await click("查看" + a, dialog());
  await click("删除词库", dialog());
  await dialog()
    .getByText(/当前分组任务将中止/)
    .waitFor();
  await click("确认操作", dialog());
  await order(extra.map((b) => b.name));
  const cleared = await saved();
  assert.ok(cleared.groups.every((g) => !g.bookIds.includes(books[0].id)));
  assert.equal(cleared.session, null);
  assert.equal(cleared.records[0].status, "已中止");
  assert.ok(cleared.progress["custom-g1:0"].learned);
  assert.deepEqual(errors, []);
  console.log(
    "Groups, ordering, shared progress, restart, test defaults, duplicate toggle and reports passed.",
  );
} catch (e) {
  console.error(errors);
  await shot("failure");
  console.error((await p.locator("body").innerText()).slice(-600));
  throw e;
} finally {
  await app?.close();
}

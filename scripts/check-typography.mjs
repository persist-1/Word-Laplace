import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url),
  root = path.resolve(import.meta.dirname, ".."),
  runtime = path.join(root, `.runtime/typography-${Date.now()}`),
  out = path.join(root, "evidence/typography");
fs.mkdirSync(runtime, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const seed = require("../tests/fixtures/state.cjs")();
seed.windowAppearance = {
  main: { theme: "default", opacity: 1 },
  mini: { theme: "default", opacity: 1 },
};
seed.session = null;
fs.writeFileSync(path.join(runtime, "state.json"), JSON.stringify(seed));
const env = { ...process.env, LAPACE_RUNTIME: runtime };
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "LAPACE_DEV_URL",
  "LAPACE_DEMO_RUNTIME",
  "LAPACE_TEST_SEED",
])
  delete env[key];
let app, page, mini;
const errors = [],
  checks = [],
  fontEvidence = {};
const saved = () => page.evaluate(() => window.desktop.load());
async function launch(dpr = 1) {
  app = await electron.launch({
    args: [root, `--force-device-scale-factor=${dpr}`],
    env,
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
}
async function settings() {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
}
async function choose(option) {
  await page.getByRole("combobox", { name: "中文字体", exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
async function shot(name, target = page) {
  await target.locator(".toast").waitFor({ state: "hidden" });
  await target.evaluate(() => document.fonts.ready);
  await target.screenshot({
    path: path.join(out, `${name}.png`),
    animations: "disabled",
  });
}
async function fonts(target) {
  await target.evaluate(async () => {
    document.getElementById("font-probe")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "font-probe";
    wrap.style.cssText =
      "position:fixed;left:-10000px;top:0;font:14px var(--font-sans)";
    for (const [id, text] of [
      ["han", "学习词汇"],
      ["latin", "Abc xyz 123"],
      ["kana", "かなカナ"],
    ]) {
      const el = document.createElement("span");
      el.id = id;
      el.textContent = text;
      wrap.append(el);
    }
    document.body.append(wrap);
    await document.fonts.ready;
  });
  const client = await target.context().newCDPSession(target);
  await client.send("DOM.enable");
  await client.send("CSS.enable");
  const { root: doc } = await client.send("DOM.getDocument");
  const result = {};
  for (const id of ["han", "latin", "kana"]) {
    const { nodeId } = await client.send("DOM.querySelector", {
      nodeId: doc.nodeId,
      selector: "#" + id,
    });
    result[id] = (
      await client.send("CSS.getPlatformFontsForNode", { nodeId })
    ).fonts.map(({ familyName, isCustomFont, glyphCount }) => ({
      familyName,
      isCustomFont,
      glyphCount,
    }));
  }
  await target.evaluate(() => document.getElementById("font-probe").remove());
  await client.detach();
  return result;
}
async function layout() {
  const bounds = await page.locator(".typography-field").evaluateAll((fields) =>
    fields.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
    }),
  );
  assert.equal(bounds.length, 2);
  assert.ok(bounds[1].x > bounds[0].right);
  assert.ok(Math.abs(bounds[0].y - bounds[1].y) < 1);
  assert.equal(
    await page
      .locator("html")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  for (const selector of [
    ".settings-tabs button",
    ".typography-field strong",
    ".select-trigger",
  ]) {
    const sizes = await page
      .locator(selector)
      .evaluateAll((els) =>
        els.map((el) => parseFloat(getComputedStyle(el).fontSize)),
      );
    assert.ok(sizes.every(Number.isInteger), JSON.stringify(sizes));
    assert.ok(sizes.every((n) => n >= 10));
  }
}
try {
  await launch();
  const initial = await saved();
  assert.equal(initial.windowAppearance.main.chineseFont, "system");
  assert.equal(initial.windowAppearance.mini.chineseFont, "system");
  fontEvidence.system = await fonts(page);
  await shot("01-system-library");
  await settings();
  await layout();
  await shot("02-font-controls-system");
  await choose("朱雀仿宋");
  await page.waitForFunction(
    () => document.documentElement.dataset.chineseFont === "zhuque",
  );
  fontEvidence.zhuque = await fonts(page);
  assert.ok(
    fontEvidence.zhuque.han.some(
      (font) => font.isCustomFont && /zhuque/i.test(font.familyName),
    ),
    JSON.stringify(fontEvidence),
  );
  assert.deepEqual(fontEvidence.zhuque.latin, fontEvidence.system.latin);
  assert.deepEqual(fontEvidence.zhuque.kana, fontEvidence.system.kana);
  const beforeMini = await saved();
  for (const field of ["progress", "records", "session"])
    assert.deepEqual(beforeMini[field], initial[field]);
  assert.equal(beforeMini.windowAppearance.mini.chineseFont, "system");
  await shot("03-font-controls-zhuque");
  const miniReady = app.waitForEvent("window");
  await page.evaluate(() => window.desktop.command("mini"));
  mini = await miniReady;
  await mini.locator(".mini-shell").waitFor();
  assert.equal(
    await mini.locator("html").getAttribute("data-chinese-font"),
    "system",
  );
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await choose("朱雀仿宋");
  await mini.waitForFunction(
    () => document.documentElement.dataset.chineseFont === "zhuque",
  );
  fontEvidence.mini = await fonts(mini);
  assert.ok(
    fontEvidence.mini.han.some((font) => /zhuque/i.test(font.familyName)),
  );
  await shot("04-mini-zhuque", mini);
  await page.getByRole("button", { name: "开始学习", exact: true }).click();
  const start = page.getByRole("dialog", { name: "开始一轮学习", exact: true });
  await start.getByLabel("新词数量", { exact: true }).fill("1");
  await start.getByLabel("复习数量", { exact: true }).fill("0");
  await start.getByRole("button", { name: "开始学习", exact: true }).click();
  await mini.locator(".mini-word-line h1").waitFor();
  await shot("04-mini-zhuque-learning", mini);
  const meaningFonts = await mini.context().newCDPSession(mini);
  await meaningFonts.send("DOM.enable");
  await meaningFonts.send("CSS.enable");
  const { root: miniDocument } = await meaningFonts.send("DOM.getDocument");
  const { nodeId: meaningNode } = await meaningFonts.send("DOM.querySelector", {
    nodeId: miniDocument.nodeId,
    selector: ".mini-meaning",
  });
  assert.ok(
    (
      await meaningFonts.send("CSS.getPlatformFontsForNode", {
        nodeId: meaningNode,
      })
    ).fonts.some((font) => /zhuque/i.test(font.familyName)),
  );
  await meaningFonts.detach();
  await choose("系统黑体");
  await mini.waitForFunction(
    () => document.documentElement.dataset.chineseFont === "system",
  );
  assert.equal(
    await page.locator("html").getAttribute("data-chinese-font"),
    "zhuque",
  );
  checks.push(
    "实际字体引擎确认汉字使用朱雀，英文数字与假名保持原字体；两窗独立，旧配置迁移且任务进度不变",
  );
  await page.getByRole("tab", { name: "主窗口", exact: true }).click();
  await choose("系统黑体");
  await page.waitForFunction(
    () => document.documentElement.dataset.chineseFont === "system",
  );
  await page.evaluate(() => {
    window.originalFontLoad = document.fonts.load.bind(document.fonts);
    document.fonts.load = () =>
      new Promise((resolve, reject) => {
        window.resolveFont = resolve;
        window.rejectFont = reject;
      });
  });
  await choose("朱雀仿宋");
  await page.getByText("载入字体", { exact: true }).waitFor();
  await shot("05-font-waiting");
  await page.evaluate(() =>
    window.rejectFont(new Error("Simulated font read failure")),
  );
  await page.getByText("字体载入失败", { exact: true }).waitFor();
  await shot("06-font-failure");
  assert.equal((await saved()).windowAppearance.main.chineseFont, "system");
  await page.evaluate(() => {
    document.fonts.load = window.originalFontLoad;
  });
  await page.getByRole("button", { name: "重试", exact: true }).click();
  await page.waitForFunction(
    () => document.documentElement.dataset.chineseFont === "zhuque",
  );
  await choose("系统黑体");
  await page.evaluate(() => {
    document.fonts.load = () =>
      new Promise((resolve) => {
        window.resolveFont = resolve;
      });
  });
  await choose("朱雀仿宋");
  await page.getByText("载入字体", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await page.evaluate(() => {
    window.resolveFont([{}]);
    document.fonts.load = window.originalFontLoad;
  });
  await page.waitForTimeout(50);
  assert.equal((await saved()).windowAppearance.main.chineseFont, "system");
  checks.push("字体载入等待、失败重试及切换栏目后迟到结果不写入");
  await page.getByRole("tab", { name: "主窗口", exact: true }).click();
  await choose("朱雀仿宋");
  await page.getByRole("radio", { name: "鎏金影", exact: true }).click();
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => !win.webContents.getURL().endsWith("#mini"))
      .setSize(960, 540),
  );
  for (const [key, name] of [
    ["Home", "small"],
    ["ArrowRight", "medium"],
    ["End", "large"],
  ]) {
    await page
      .getByRole("slider", { name: "字体大小", exact: true })
      .press(key);
    await layout();
    await shot(`07-${name}-dark-minimum`);
  }
  const final = await saved();
  await app.close();
  app = null;
  for (const dpr of [1, 1.25, 1.5]) {
    await launch(dpr);
    await settings();
    await layout();
    assert.equal((await saved()).windowAppearance.main.chineseFont, "zhuque");
    assert.equal((await saved()).windowAppearance.mini.chineseFont, "system");
    for (const field of ["progress", "records", "session"])
      assert.deepEqual((await saved())[field], final[field]);
    fontEvidence[`dpr-${dpr}`] = await page.evaluate(() => devicePixelRatio);
    await shot(`08-render-scale-${dpr}`);
    await app.close();
    app = null;
  }
  checks.push(
    "三档整数文字、浅深色最小窗口、重启保存，Chromium 100/125/150%渲染比例检查",
  );
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, fontEvidence, errors }, null, 2),
  );
  console.log(
    JSON.stringify(
      { passed: true, checks, fontEvidence, evidence: out },
      null,
      2,
    ),
  );
} finally {
  await app?.close();
}

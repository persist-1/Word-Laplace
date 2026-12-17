import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { assertIconCenters } from "./assertions/icon-centers.mjs";
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../.."),
  runtime = path.join(root, `.runtime/words-${Date.now()}`),
  out = path.join(root, "evidence/words");
fs.mkdirSync(runtime, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const seed = require("../fixtures/state.cjs")();
const id = "custom-word-check";
const names = [
  "Apple",
  "Amber",
  "Aqua",
  "Birch",
  "Cedar",
  "海",
  "pneumonoultramicroscopicsilicovolcanoconiosis",
];
const words = Array.from({ length: 185 }, (_, i) => ({
  id: `${id}:${i}`,
  text: names[i] || `Word${String(i).padStart(3, "0")}`,
  meaning:
    i === 6
      ? "用于检查长词、多行释义与操作按钮的排列。".repeat(12)
      : `释义 ${i}`,
  phone: i < 5 ? "ˈwɜːd" : "",
}));
const book = {
  id,
  name: "状态与词汇",
  total: words.length,
  learned: 0,
  lang: "英语",
  cover: "Aa",
  subtitle: "WORDS",
  tone: 0,
};
const builtIn = { ...seed.books[0], learned: 0 };
seed.books = [book, builtIn];
seed.selected = id;
seed.extraWords = { [id]: words };
seed.progress = {
  [`${id}:0`]: { learned: true, learnedAt: 1, reviewCount: 3 },
  [`${id}:2`]: { learned: true, mastered: true, reviewCount: 0 },
  [`${id}:3`]: { learned: true, reviewedAt: 1, reviewCount: 2 },
  [`${id}:4`]: { mastered: true },
};
seed.records = [];
seed.session = null;
seed.wordChanges = {};
seed.deletedWords = [];
seed.windowAppearance = {
  main: { theme: "default", opacity: 1, fontSize: "medium" },
  mini: { theme: "default", opacity: 1, fontSize: "medium" },
};
seed.windowPins = { main: false, mini: false };
seed.learningMotion = { transition: "none", answer: "none" };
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
  checks = [];
const saved = () => page.evaluate(() => window.desktop.load());
async function launch() {
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
}
async function push(state) {
  await page.evaluate((state) => window.desktop.save(state), state);
  await app.evaluate(
    ({ BrowserWindow }, state) =>
      BrowserWindow.getAllWindows().forEach((win) =>
        win.webContents.send("state:update", state),
      ),
    state,
  );
}
async function shot(name) {
  await assertIconCenters(page);
  await page.screenshot({
    path: path.join(out, `${name}.png`),
    animations: "disabled",
  });
}
async function openBook() {
  await page
    .getByRole("button", { name: "查看" + book.name, exact: true })
    .click();
  await page.locator(".word-table tbody tr").first().waitFor();
}
async function closeBook() {
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
}
async function choose(label, option) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
const row = (name) =>
  page.locator(".word-table tbody tr").filter({
    has: page.locator(".word-text", { hasText: new RegExp(`^${name}$`) }),
  });
try {
  await launch();
  const card = page.locator(".book-card").filter({
    has: page.getByRole("button", { name: "查看" + book.name, exact: true }),
  });
  assert.equal(await card.locator('[data-stat="learned"]').innerText(), "3");
  assert.equal(await card.locator('[data-stat="reviewed"]').innerText(), "5");
  for (const stat of await card.locator(".shimmer-number").all()) {
    const style = await stat.evaluate((el) => {
      const s = getComputedStyle(el.querySelector(".type-glint"), "::before");
      return {
        weight: Number(getComputedStyle(el).fontWeight),
        animation: s.animationName,
        duration: s.animationDuration,
        clip: s.backgroundClip,
      };
    });
    assert.ok(style.weight >= 600);
    assert.equal(style.animation, "word-ripple");
    assert.equal(style.duration, "1.6s");
    assert.equal(style.clip, "text");
  }
  await shot("09-library-card-review-total");
  await page.getByRole("button", { name: "行式显示", exact: true }).click();
  assert.equal(await card.locator('[data-stat="reviewed"]').innerText(), "5");
  await shot("10-library-list-review-total");
  await page.getByRole("button", { name: "卡片显示", exact: true }).click();
  await openBook();
  assert.equal(await page.locator(".word-table tbody tr").count(), 30);
  assert.match(await row("Apple").innerText(), /复习\s*3\s*次/);
  assert.ok(
    Number(
      await row("Apple")
        .locator(".stat-number")
        .evaluate((el) => getComputedStyle(el).fontWeight),
    ) >= 600,
  );
  const effects = await row("Aqua")
    .locator(".word-text")
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        clip: getComputedStyle(el.querySelector(".type-glint"), "::before")
          .backgroundClip,
        stroke: s.webkitTextStrokeWidth,
        animations: s.animationName,
        color: s.color,
      };
    });
  assert.equal(effects.clip, "text");
  assert.equal(effects.stroke, "0.18px");
  assert.notEqual(effects.color, "rgba(0, 0, 0, 0)");
  assert.match(effects.animations, /word-halo/);
  const wave = await row("Aqua")
    .locator(".word-text")
    .evaluate((el) => {
      const glyphs = [...el.querySelectorAll(".ripple-glyph")];
      const baseline = glyphs.map((node) => node.offsetTop);
      for (const animation of el.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = 192;
      }
      const rises = glyphs.map(
        (node) => new DOMMatrix(getComputedStyle(node).transform).m42,
      );
      const halo = el
        .getAnimations()
        .find((animation) => animation.animationName === "word-halo");
      halo.currentTime = 1400; // Third row starts 1.4s into each cycle.
      const rest = getComputedStyle(el).textShadow;
      halo.currentTime = 1400 + 392;
      const flash = getComputedStyle(el).textShadow;
      for (const animation of el.getAnimations({ subtree: true }))
        animation.play();
      return { text: el.innerText, baseline, rises, rest, flash };
    });
  assert.equal(wave.text, "Aqua");
  assert.equal(new Set(wave.baseline).size, 1);
  assert.ok(wave.rises[0] < wave.rises[1] && wave.rises[1] < wave.rises[2]);
  assert.notEqual(wave.rest, wave.flash);
  assert.match(wave.flash, /0px 0px 8px/);
  const animation = await row("Apple")
    .locator(".word-text")
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        names: s.animationName,
        durations: getComputedStyle(el.querySelector(".type-glint"), "::before")
          .animationDuration,
        breeze: getComputedStyle(el, "::after").animationName,
      };
    });
  assert.ok(!animation.names.includes("word-sway"));
  assert.match(animation.durations, /1.6s/);
  assert.equal(animation.breeze, "word-gust");
  assert.ok(
    !(await row("Aqua").locator(".word-text").getAttribute("class")).includes(
      "word-reviewed",
    ),
  );
  const aqua = row("Aqua").locator(".word-text");
  for (const peak of [false, true]) {
    await aqua.evaluate((el, peak) => {
      for (const animation of el.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime =
          animation.animationName === "word-halo"
            ? 1400 + (peak ? 392 : 0)
            : peak
              ? 192
              : 0;
      }
    }, peak);
    const word = await aqua.boundingBox();
    await page.screenshot({
      path: path.join(out, peak ? "11-halo-peak.png" : "11-halo-rest.png"),
      clip: {
        x: word.x - 10,
        y: word.y - 8,
        width: word.width + 20,
        height: word.height + 16,
      },
      scale: "device",
    });
  }
  await aqua.evaluate((el) => {
    for (const animation of el.getAnimations({ subtree: true }))
      animation.play();
  });
  await shot("01-word-states-light");
  for (const theme of [
    "default",
    "lake",
    "youth-sea",
    "gilded",
    "carbon",
    "harbor",
  ]) {
    const current = await saved();
    current.windowAppearance.main.theme = theme;
    await push(current);
    await page.waitForFunction(
      (theme) => document.documentElement.dataset.theme === theme,
      theme,
    );
    await page.waitForTimeout(220);
    const colors = await row("Aqua")
      .locator(".word-text")
      .evaluate((el) => {
        const probe = document.createElement("span");
        probe.style.color = "var(--primary)";
        document.body.append(probe);
        const primary = getComputedStyle(probe).color;
        probe.remove();
        // Color interpolation may serialize as color(srgb) instead of rgb().
        const ctx = document.createElement("canvas").getContext("2d");
        const rgba = (color) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data];
        };
        return {
          primary: rgba(primary),
          stroke: rgba(getComputedStyle(el).webkitTextStrokeColor),
        };
      });
    assert.deepEqual(colors.stroke, colors.primary);
    if (theme === "lake" || theme === "gilded") {
      await page.locator(".word-text").evaluateAll((els) =>
        els
          .flatMap((el) => el.getAnimations({ subtree: true }))
          .forEach((a) => {
            a.pause();
            a.currentTime = 400;
          }),
      );
      await page.screenshot({
        path: path.join(out, `11-${theme}-wind-frame.png`),
      });
      assert.equal(
        await row("Apple")
          .locator(".word-text")
          .evaluate((el) => getComputedStyle(el).transform),
        "none",
      );
      await page
        .locator(".word-text")
        .evaluateAll((els) =>
          els
            .flatMap((el) => el.getAnimations({ subtree: true }))
            .forEach((a) => a.play()),
        );
    }
  }
  const resetTheme = await saved();
  resetTheme.windowAppearance.main.theme = "default";
  await push(resetTheme);
  checks.push(
    "卡片与行式统计均显示累计复习5次，数字和已学词每1.6秒逐字起伏并叠加流光，六主题描边和闪烁光晕随主题色变化，复习词保留风痕",
  );
  await row("Amber")
    .getByRole("button", { name: "标熟Amber", exact: true })
    .click();
  let state = await saved();
  assert.equal(state.progress[`${id}:1`].mastered, true);
  assert.equal(state.progress[`${id}:1`].learned, undefined);
  await row("Amber")
    .getByRole("button", { name: "取消标熟Amber", exact: true })
    .click();
  assert.equal((await saved()).progress[`${id}:1`].mastered, false);
  checks.push("字体本体流光与字体描边光晕可叠加，标熟可撤销且不制造已学进度");
  await page.getByRole("button", { name: "筛选单词", exact: true }).click();
  const filter = page.getByRole("dialog", { name: "筛选单词", exact: true });
  await filter.getByRole("button", { name: "已学习", exact: true }).click();
  await filter.getByRole("button", { name: "已标熟", exact: true }).click();
  await filter.getByRole("button", { name: "A", exact: true }).click();
  await shot("02-word-filters");
  await filter.getByRole("button", { name: "应用筛选", exact: true }).click();
  assert.equal(await page.locator(".word-table tbody tr").count(), 1);
  assert.ok(await row("Aqua").count());
  await page.getByRole("button", { name: "筛选单词", exact: true }).click();
  await filter.getByRole("button", { name: "未学习", exact: true }).click();
  await page.keyboard.press("Escape");
  assert.ok(await row("Aqua").count());
  assert.equal(
    await page.getByRole("dialog", { name: book.name, exact: true }).count(),
    1,
  );
  await page.getByRole("button", { name: "清除筛选", exact: true }).click();
  await page
    .getByRole("textbox", { name: "搜索单词", exact: true })
    .fill("APPLE");
  assert.ok(await row("Apple").count());
  await page
    .getByRole("textbox", { name: "搜索单词", exact: true })
    .fill("没有这个词");
  await shot("03-empty-results");
  assert.equal(await page.locator(".word-table tbody tr").count(), 0);
  await page.getByRole("textbox", { name: "搜索单词", exact: true }).fill("");
  checks.push("学习、标熟、首字母组合筛选，Escape放弃草稿，大小写搜索及空结果");
  await page.locator(".page-jump-trigger").click();
  await page.getByRole("textbox", { name: "跳转页码" }).fill("999");
  await page.getByRole("button", { name: "确认跳转" }).click();
  await page.getByRole("alert").waitFor();
  await shot("04-invalid-page");
  await page.getByRole("textbox", { name: "跳转页码" }).fill("7");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(".word-table tbody tr").count(), 5);
  await choose("每页单词数量", "90 词 / 页");
  assert.equal(await page.locator(".word-table tbody tr").count(), 90);
  await choose("每页单词数量", "150 词 / 页");
  assert.equal(await page.locator(".word-table tbody tr").count(), 150);
  await choose("每页单词数量", "30 词 / 页");
  const footer = await page.locator(".book-detail .pagination").boundingBox();
  await page.locator(".word-table").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  assert.deepEqual(
    await page.locator(".book-detail .pagination").boundingBox(),
    footer,
  );
  await page.locator(".word-table").evaluate((el) => {
    el.scrollTop = 0;
  });
  checks.push(
    "页码直接输入及错误恢复，30/90/150每页数量，列表独立滚动且分页常驻",
  );
  state = await saved();
  state.windowAppearance.main = {
    theme: "gilded",
    opacity: 1,
    fontSize: "large",
  };
  await push(state);
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(
      (w) => !w.webContents.getURL().endsWith("#mini"),
    );
    win.setSize(960, 540);
  });
  await page.waitForFunction(() => innerWidth === 960);
  assert.equal(
    await page
      .locator(".book-detail")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  assert.ok(
    (
      await page
        .getByRole("button", { name: "标熟Apple", exact: true })
        .boundingBox()
    ).width > 0,
  );
  await shot("05-dark-large-narrow");
  await page.getByRole("button", { name: "筛选单词", exact: true }).click();
  await shot("06-dark-filters");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await row("Apple")
      .locator(".word-text")
      .evaluate((el) => getComputedStyle(el, "::after").animationName),
    "none",
  );
  assert.equal(
    await card
      .locator('[data-stat="reviewed"]')
      .locator(".ripple-glyph")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  assert.equal(
    await row("Aqua")
      .locator(".word-text")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await closeBook();
  state = await saved();
  state.windowAppearance.main = {
    theme: "default",
    opacity: 1,
    fontSize: "medium",
  };
  await push(state);
  // Load waits and recoverable failure use the actual built-in book loader.
  await choose("词库视图", "全部词库");
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 850));
      if (String(args[0]).includes("/data/"))
        return new Response("", { status: 503 });
      return original(...args);
    };
  });
  await page
    .getByRole("button", { name: "查看" + builtIn.name, exact: true })
    .click();
  await page.getByText("读取词库", { exact: true }).waitFor();
  assert.equal(await page.locator(".book-detail .pagination").isVisible(), false);
  await shot("07-loading");
  await page.getByText("词库读取失败", { exact: true }).waitFor();
  assert.equal(await page.locator(".book-detail .spinner").count(), 0);
  assert.equal(await page.locator(".book-detail .pagination").isVisible(), false);
  await shot("08-load-failure");
  await closeBook();
  await page.reload();
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  checks.push("深色/大字号/最小窗口实际渲染，减少动态效果，等待及读取失败状态");
  // Start an actual learning task and mark a pending word while it is active.
  await page.getByRole("button", { name: "学习", exact: true }).click();
  const start = page.getByRole("dialog", { name: "开始一轮学习", exact: true });
  await start.getByLabel("新词数量").fill("1");
  await start.getByLabel("复习数量").fill("1");
  const miniReady = app.waitForEvent("window");
  await start.getByRole("button", { name: "开始学习", exact: true }).click();
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => !w.webContents.getURL().endsWith("#mini"))
      ?.show();
  });
  await page.waitForFunction(() =>
    window.desktop.load().then((s) => s.session?.queue.length === 2),
  );
  mini = await miniReady;
  await mini.locator(".mini-shell").waitFor();
  state = await saved();
  assert.ok(
    !state.session.all.some(
      (c) => c.word.id === `${id}:2` || c.word.id === `${id}:4`,
    ),
  );
  await openBook();
  await row("Amber")
    .getByRole("button", { name: "标熟Amber", exact: true })
    .click();
  await page.waitForFunction(
    (wordId) =>
      window.desktop
        .load()
        .then((s) => s.session.queue.every((c) => c.word.id !== wordId)),
    `${id}:1`,
  );
  await mini.getByRole("heading", { name: "Apple", exact: true }).waitFor();
  await mini.locator(".rate-button").last().click();
  await page.waitForFunction(
    (wordId) =>
      window.desktop.load().then((s) => s.progress[wordId].reviewCount === 4),
    `${id}:0`,
  );
  state = await saved();
  assert.equal(state.session.phase, "quiz");
  assert.ok(state.session.questions.every((q) => q.word.id === `${id}:0`));
  await row("Apple")
    .getByRole("button", { name: "标熟Apple", exact: true })
    .click();
  await page.waitForFunction(() =>
    window.desktop.load().then((s) => s.session.phase === "done"),
  );
  state = await saved();
  assert.equal(state.records[0].reviewCount, 1);
  assert.ok(
    state.records[0].words.find((c) => c.word.id === `${id}:1`).excluded,
  );
  await closeBook();
  assert.equal(await card.locator('[data-stat="reviewed"]').innerText(), "6");
  await page.getByRole("button", { name: "测试", exact: true }).click();
  await choose("词汇范围", "全部词汇");
  await page
    .getByRole("dialog", { name: "开始独立测试", exact: true })
    .getByRole("button", { name: "开始测试", exact: true })
    .click();
  await page.waitForFunction(() =>
    window.desktop.load().then((s) => s.session?.mode === "test"),
  );
  state = await saved();
  assert.equal(state.session.questions.length, 185);
  await openBook();
  await row("Cedar")
    .getByRole("button", { name: "取消标熟Cedar", exact: true })
    .click();
  await row("Cedar")
    .getByRole("button", { name: "标熟Cedar", exact: true })
    .click();
  assert.equal((await saved()).session.questions.length, 185);
  await app.close();
  app = null;
  await launch();
  await openBook();
  assert.match(await row("Apple").innerText(), /复习\s*4\s*次/);
  assert.equal(
    await row("Amber")
      .getByRole("button", { name: "取消标熟Amber", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal((await saved()).session.questions.length, 185);
  checks.push(
    "当前队列立即移除标熟词、末尾巩固同步跳过、旧词完成仅计一次、独立测试不受影响、重启保留",
  );
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, runtime, errors }, null, 2),
  );
  console.log(JSON.stringify({ passed: true, checks, evidence: out }, null, 2));
} finally {
  await app?.close();
}

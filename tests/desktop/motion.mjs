import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(import.meta.dirname, "../.."),
  runtime = `.runtime/motion-${Date.now()}`,
  out = path.join(root, "evidence/motion");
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
let app, page, mini;
const errors = [],
  checks = [];
const saved = () => page.evaluate(() => window.desktop.load());
async function launch() {
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
}
async function settings(tab) {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: tab, exact: true }).click();
}
async function opacity(value) {
  const slider = page.getByLabel("窗口透明度", { exact: true });
  await slider.press("Home");
  for (let i = 1; i < value / 0.05; i++) await slider.press("ArrowRight");
}
async function shot(name, target = page) {
  await target.screenshot({
    path: path.join(out, `${name}.png`),
    animations: "allow",
    omitBackground: true,
  });
}
async function idle() {
  await mini.locator('.mini-answer-bar[aria-busy="false"]').waitFor();
}
async function monitor(target) {
  await target.evaluate(() => {
    window.motionLog = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      window.motionLog.push({
        time: performance.now(),
        duration: options.duration,
        className: this.className,
        frames,
      });
      return original.call(this, frames, options);
    };
  });
}
try {
  await launch();
  const initial = await saved();
  await app.close();
  // Exercise migration through the real renderer bootstrap; preserve all task data.
  const legacy = { ...initial, theme: "lake", opacity: 0.65 };
  delete legacy.windowAppearance;
  legacy.learningMotion = { transition: "drift", answer: "glow" };
  delete legacy.testMotion;
  legacy.shortcuts.restore = "Ctrl+Alt+0";
  fs.writeFileSync(
    path.join(root, runtime, "state.json"),
    JSON.stringify(legacy),
  );
  await launch();
  const migrated = await saved();
  assert.deepEqual(migrated.windowAppearance, {
    main: {
      theme: "lake",
      opacity: 0.65,
      fontSize: "medium",
      chineseFont: "zhuque",
    },
    mini: {
      theme: "lake",
      opacity: 0.65,
      fontSize: "medium",
      chineseFont: "zhuque",
    },
  });
  assert.deepEqual(migrated.learningMotion, legacy.learningMotion);
  assert.deepEqual(migrated.testMotion, legacy.learningMotion);
  assert.deepEqual(migrated.records, initial.records);
  assert.deepEqual(migrated.progress, initial.progress);
  assert.equal(migrated.session, initial.session);
  assert.equal("restore" in migrated.shortcuts, false);
  checks.push(
    "legacy theme/opacity seed both windows without changing task data; removed shortcut is unregistered",
  );
  await settings("窗口配置");
  const tabs = page.getByRole("tablist", { name: "窗口配置栏目", exact: true });
  const rects = await tabs.getByRole("tab").evaluateAll((items) =>
    items.map((el) => ({
      x: el.getBoundingClientRect().x,
      y: el.getBoundingClientRect().y,
    })),
  );
  assert.equal(rects.length, 3);
  assert.ok(rects.every((rect) => rect.y === rects[0].y));
  assert.ok(rects[0].x < rects[1].x && rects[1].x < rects[2].x);
  await page.getByRole("radio", { name: "鎏金影", exact: true }).click();
  await opacity(0.8);
  await shot("01-main-appearance");
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await page.getByRole("radio", { name: "湖中影", exact: true }).click();
  await opacity(0.5);
  await shot("02-mini-appearance");
  assert.deepEqual((await saved()).windowAppearance, {
    main: {
      theme: "gilded",
      opacity: 0.8,
      fontSize: "medium",
      chineseFont: "zhuque",
    },
    mini: {
      theme: "lake",
      opacity: 0.5,
      fontSize: "medium",
      chineseFont: "zhuque",
    },
  });
  assert.equal(await page.locator("html").getAttribute("data-theme"), "gilded");
  assert.equal(
    await page.locator("[role=radio][aria-checked=true]").count(),
    1,
  );
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  assert.equal(await page.getByLabel("窗口透明度", { exact: true }).count(), 0);
  assert.equal(await page.getByRole("radio").count(), 0);
  await settings("状态与快捷键");
  await page.getByRole("tab", { name: "通用", exact: true }).click();
  assert.equal(
    await page.getByText("恢复不透明显示", { exact: true }).count(),
    0,
  );
  assert.equal(await page.getByText("主窗口尺寸", { exact: true }).count(), 0);
  await monitor(page);
  await settings("学测配置");
  const studyTab = (name) => page.getByRole("tab", { name, exact: true });
  const radios = (name) => page.getByRole("radio", { name, exact: true });
  const panel = page.locator("#study-panel");
  const studyTabs = page.getByRole("tablist", { name: "学测配置栏目" });
  assert.deepEqual(await studyTabs.getByRole("tab").allTextContents(), [
    "学习配置",
    "测试配置",
    "通用",
  ]);
  const top = await studyTabs.boundingBox();
  for (const name of ["学习配置", "测试配置", "通用"]) {
    await studyTab(name).click();
    const position = await studyTab(name).boundingBox();
    assert.ok(
      position.y >= top.y &&
        position.y + position.height <= top.y + top.height + 1,
    );
    assert.ok((await panel.boundingBox()).y >= top.y + top.height - 1);
    assert.equal(
      await panel.getByRole("radiogroup").count(),
      name === "通用" ? 0 : 2,
    );
    assert.equal(
      await panel.getByRole("combobox", { name: "默认词库" }).count(),
      Number(name === "通用"),
    );
    assert.equal(
      await panel.getByRole("checkbox", { name: "合并重复词汇" }).count(),
      Number(name === "通用"),
    );
    assert.equal(
      await panel.getByRole("combobox", { name: "出题方向" }).count(),
      Number(name === "测试配置"),
    );
    assert.equal(
      await panel.getByText("默认新词数量", { exact: true }).count(),
      Number(name === "学习配置"),
    );
  }
  await studyTab("通用").press("ArrowRight");
  assert.equal(
    await studyTab("学习配置").getAttribute("aria-selected"),
    "true",
  );
  assert.equal(
    await panel.locator(".preview-answer-chip[data-result=unknown]").count(),
    0,
  );
  await radios("柔和渐变").click();
  await studyTab("测试配置").click();
  assert.equal(await radios("轻移渐入").getAttribute("aria-checked"), "true");
  const chips = await page
    .locator('.motion-option[aria-label="星屑散开"] .preview-answer-chip')
    .evaluateAll((items) =>
      items.map((el) => ({
        x: el.getBoundingClientRect().x,
        y: el.getBoundingClientRect().y,
      })),
    );
  assert.equal(chips.length, 3);
  await studyTab("学习配置").click();
  assert.ok(chips.every((chip) => chip.y === chips[0].y));
  assert.ok(chips[0].x < chips[1].x && chips[1].x < chips[2].x);
  assert.ok(
    (await page.evaluate(() => window.motionLog)).some(
      (item) =>
        item.className.includes("preview-transition") && item.duration === 200,
    ),
  );
  await page.evaluate(() => {
    window.motionLog = [];
  });
  const fade = page.getByRole("radio", { name: "柔和渐变", exact: true });
  await fade.hover();
  await page.waitForTimeout(1900);
  const previewLog = await page.evaluate(() =>
    window.motionLog.filter((item) =>
      item.className.includes("preview-transition"),
    ),
  );
  assert.ok(previewLog.length >= 3);
  const intervals = previewLog
    .slice(1)
    .map((item, i) => item.time - previewLog[i].time);
  assert.ok(
    intervals.every((ms) => ms >= 880 && ms < 1200),
    JSON.stringify(intervals),
  );
  await page.getByRole("heading", { name: "设置", exact: true }).hover();
  const stoppedCount = await page.evaluate(() => window.motionLog.length);
  await page.waitForTimeout(1100);
  assert.equal(
    await page.evaluate(() => window.motionLog.length),
    stoppedCount,
  );
  await page.getByRole("radio", { name: "星屑散开", exact: true }).click();
  assert.deepEqual((await saved()).learningMotion, {
    transition: "fade",
    answer: "particles",
  });
  assert.deepEqual((await saved()).testMotion, legacy.learningMotion);
  await shot("03-learning-animation-options");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 540),
  );
  await page
    .getByRole("radio", { name: "星屑散开", exact: true })
    .scrollIntoViewIfNeeded();
  await shot("04-animation-options-minimum");
  assert.equal(
    await page
      .locator("html")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1120, 630),
  );
  checks.push(
    "window tabs are horizontal; independent appearances; animation previews start automatically and hover loops include a 700ms rest then stop on leave",
  );

  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page.getByLabel("新词数量", { exact: true }).fill("2");
  await page.getByLabel("复习数量", { exact: true }).fill("0");
  const opened = app.waitForEvent("window");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  mini = await opened;
  mini.on("pageerror", (e) => errors.push(e.message));
  await mini.locator(".mini-word-line h1").waitFor();
  await mini.waitForFunction(() => document.getAnimations().length === 0);
  assert.equal(await mini.locator("html").getAttribute("data-theme"), "lake");
  assert.equal(
    await mini
      .locator("html")
      .evaluate((el) => el.style.getPropertyValue("--surface-opacity")),
    "0.5",
  );
  for (const target of [page, mini]) {
    const pin = target.getByRole("button", {
      name: target === page ? "切换主窗口置顶" : "切换小窗口置顶",
      exact: true,
    });
    assert.equal(await pin.getAttribute("aria-pressed"), "false");
    assert.equal(
      await pin.locator("svg").evaluate((el) => getComputedStyle(el).fill),
      "none",
    );
    await pin.click();
    await target.waitForFunction(
      () =>
        document.querySelector(".pin-toggle").getAttribute("aria-pressed") ===
        "true",
    );
    assert.notEqual(
      await pin.locator("svg").evaluate((el) => getComputedStyle(el).fill),
      "none",
    );
  }
  assert.deepEqual(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => win.isAlwaysOnTop()),
    ),
    [true, true],
  );
  await shot("05-mini-pin-solid", mini);
  await monitor(mini);
  await mini.getByRole("button", { name: "4 已经牢记", exact: false }).click();
  const transitionLog = await mini.evaluate(() => window.motionLog);
  assert.ok(
    transitionLog.some(
      (item) =>
        item.className.includes("mini-word-area") &&
        item.duration === 200 &&
        item.frames[0].opacity === 0 &&
        item.frames[0].transform === "none",
    ),
  );
  await mini.getByRole("button", { name: "4 已经牢记", exact: false }).click();
  await mini.locator(".quiz-answers").waitFor();
  async function answer(result, name) {
    await idle();
    const state = await saved(),
      q = state.session.questions[0],
      direction =
        state.session.mode === "test" ? state.session.direction : q.direction;
    const correct = direction === "foreign" ? q.word.meaning : q.word.text;
    const buttons = mini.locator(".answer-option:not(.unknown-option)"),
      texts = await buttons.allTextContents();
    const correctIndex = texts.findIndex(
      (text) => text.slice(1).trim() === correct,
    );
    const index =
      result === "unknown"
        ? 3
        : result === "correct"
          ? correctIndex
          : (correctIndex + 1) % texts.length;
    if (result === "unknown")
      await mini.getByRole("button", { name: "不知道", exact: false }).click();
    else await buttons.nth(index).click();
    const effect = mini.locator(
      `.answer-selected[data-result=${result}] .answer-effect`,
    );
    await effect.waitFor();
    assert.ok(
      await effect.evaluate(
        (el, kind) => el.classList.contains("effect-" + kind),
        name.endsWith("particles") ? "particles" : "glow",
      ),
    );
    // Pause only the visual effect mid-frame for inspection; application timing stays real.
    await effect.evaluate((el) =>
      el.getAnimations({ subtree: true }).forEach((animation) => {
        animation.pause();
        animation.currentTime = 130;
      }),
    );
    assert.equal(
      (await saved()).session.answers.length,
      state.session.answers.length + 1,
    );
    assert.equal((await saved()).session.answers.at(-1).result, result);
    await mini.keyboard.press("1");
    assert.equal(
      (await saved()).session.answers.length,
      state.session.answers.length + 1,
    );
    await shot(name, mini);
  }
  await answer("wrong", "06-review-wrong-particles");
  await mini.getByRole("button", { name: "继续", exact: true }).waitFor();
  await mini.getByRole("button", { name: "继续", exact: true }).click();
  await answer("correct", "07-review-correct-particles");
  await idle();
  // Switch during a reaction: the previous word and timer must not reappear.
  await page.getByRole("combobox", { name: "当前词库", exact: true }).click();
  await mini.locator(".answer-option").first().click();
  await mini.locator('.mini-answer-bar[aria-busy="true"]').waitFor();
  await page.getByRole("option", { name: "日语 N5 词汇", exact: true }).click();
  await mini
    .getByRole("heading", { name: "准备好学几个词？", exact: true })
    .waitFor();
  await mini.waitForTimeout(500);
  assert.equal(await mini.locator(".feedback-word").count(), 0);
  assert.equal((await saved()).session, null);
  await page.getByRole("button", { name: "测试", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始测试", exact: true })
    .click();
  await mini.locator(".quiz-answers").waitFor();
  await mini.evaluate(() => {
    window.motionLog = [];
  });
  await answer("unknown", "08-test-unknown-glow");
  await idle();
  assert.ok(
    (await mini.evaluate(() => window.motionLog)).some(
      (entry) =>
        entry.className.includes("mini-word-area") &&
        entry.frames[0].transform === "translateY(6px)",
    ),
  );
  await settings("学测配置");
  await studyTab("测试配置").click();
  await radios("星屑散开").click();
  await answer("correct", "09-test-correct-particles");
  await radios("灵光一现").click();
  await idle();
  await settings("窗口配置");
  await page.getByRole("radio", { name: "素野", exact: true }).click();
  await opacity(1);
  assert.equal(await mini.locator("html").getAttribute("data-theme"), "lake");
  assert.equal(
    await mini
      .locator("html")
      .evaluate((el) => el.style.getPropertyValue("--surface-opacity")),
    "0.5",
  );
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await page.getByRole("radio", { name: "碳纤维", exact: true }).click();
  await opacity(0.9);
  await mini.waitForFunction(
    () =>
      document.documentElement.dataset.theme === "carbon" &&
      document.documentElement.style.getPropertyValue("--surface-opacity") ===
        "0.9",
  );
  assert.equal(
    await page.locator("html").getAttribute("data-theme"),
    "default",
  );
  assert.equal(
    await page
      .locator("html")
      .evaluate((el) => el.style.getPropertyValue("--surface-opacity")),
    "1",
  );
  await settings("学测配置");
  await studyTab("测试配置").click();
  await page
    .getByRole("radiogroup", { name: "答题反馈动画", exact: true })
    .scrollIntoViewIfNeeded();
  await page.locator(".toast").waitFor({ state: "hidden" });
  await shot("10-light-motion-options");
  await answer("wrong", "11-dark-test-wrong-glow");
  await idle();
  await page
    .getByRole("radiogroup", { name: "单词切换动画", exact: true })
    .getByRole("radio", { name: "关闭", exact: true })
    .click();
  await page
    .getByRole("radiogroup", { name: "答题反馈动画", exact: true })
    .getByRole("radio", { name: "关闭", exact: true })
    .click();
  await mini.evaluate(() => {
    window.motionLog = [];
  });
  const beforeKeyboard = (await saved()).session.answers.length;
  await mini.keyboard.press("4");
  assert.equal((await saved()).session.answers.length, beforeKeyboard + 1);
  assert.equal(await mini.locator(".answer-effect").count(), 0);
  assert.equal(await mini.evaluate(() => window.motionLog.length), 0);
  checks.push(
    "200ms word entry; correct/wrong/unknown colors and effects stay on selected button; immediate save, repeat guard, wrong-answer recovery and both animation-off choices",
  );
  await mini.waitForFunction(() => document.getAnimations().length === 0);
  assert.equal(
    await mini
      .locator(".mini-word-line h1")
      .evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((win) => win.getOpacity() === 1),
    ),
    true,
  );
  await studyTab("学习配置").click();
  assert.equal(await radios("柔和渐变").getAttribute("aria-checked"), "true");
  assert.equal(await radios("星屑散开").getAttribute("aria-checked"), "true");
  const persisted = await saved();
  assert.deepEqual(persisted.learningMotion, {
    transition: "fade",
    answer: "particles",
  });
  assert.deepEqual(persisted.testMotion, {
    transition: "none",
    answer: "none",
  });
  await app.close();
  await launch();
  const restored = await saved();
  assert.deepEqual(restored.windowAppearance, persisted.windowAppearance);
  assert.deepEqual(restored.learningMotion, persisted.learningMotion);
  assert.deepEqual(restored.testMotion, persisted.testMotion);
  checks.push(
    "Separate learning and test transitions, answer feedback, tab content, migration and restart",
  );
  assert.deepEqual(restored.session, persisted.session);
  assert.deepEqual(restored.records, persisted.records);
  checks.push(
    "window appearance, animation choices, task and answers survive restart; text and native windows remain opaque",
  );
  assert.deepEqual(errors, []);
  fs.rmSync(path.join(out, "failure.png"), { force: true });
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ passed: true, checks, rendererErrors: errors }, null, 2),
  );
  console.log(
    "Independent appearance, pin feedback and learning motion checks passed.",
  );
} catch (error) {
  await (mini || page)
    ?.screenshot({ path: path.join(out, "failure.png") })
    .catch(() => {});
  throw error;
} finally {
  await app?.close();
}

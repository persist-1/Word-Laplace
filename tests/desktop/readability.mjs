import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../.."),
  out = path.join(root, "evidence/readability-gradient"),
  runtime = `.runtime/readability-${Date.now()}`;
fs.mkdirSync(out, { recursive: true });
const env = { ...process.env, LAPACE_RUNTIME: runtime, LAPACE_TEST_SEED: "1" };
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "LAPACE_DEV_URL",
  "LAPACE_DEMO_RUNTIME",
])
  delete env[key];
let app, page, mini, mainId, miniId, bgId;
let currentBackdrop = { css: "#fff", text: "" };
let nativeCaptures = 0,
  renderedCaptures = 0;
const errors = [],
  checks = [],
  samples = [];
const saved = () => page.evaluate(() => window.desktop.load());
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
async function launch() {
  app = await electron.launch({ args: [root], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
  mainId = await app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].id,
  );
}
async function settings() {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
}
async function shot(name, target = page) {
  await target.locator(".toast").waitFor({ state: "hidden" });
  await target.screenshot({
    path: path.join(out, `${name}.png`),
    animations: "disabled",
    omitBackground: true,
  });
}
async function theme(id, opacity = 0.05) {
  const state = await saved();
  for (const kind of ["main", "mini"])
    state.windowAppearance[kind] = {
      ...state.windowAppearance[kind],
      theme: id,
      opacity,
    };
  await push(state);
  await mini.waitForFunction(
    ([id, opacity]) =>
      document.documentElement.dataset.theme === id &&
      document.documentElement.style.getPropertyValue("--surface-opacity") ===
        String(opacity),
    [id, opacity],
  );
  assert.equal(
    await page.locator("html").getAttribute("data-readability"),
    "progressive",
  );
  const strength = await mini.evaluate(() =>
    Number(
      document.documentElement.style.getPropertyValue("--readability-strength"),
    ),
  );
  assert.ok(Math.abs(strength - (1 - opacity) / 0.95) < 0.000001);
}
async function verify(target, selectors) {
  const result = await target.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const el = document.querySelector(selector);
        if (!el) throw Error("Missing " + selector);
        const s = getComputedStyle(el);
        return {
          selector,
          color: s.color,
          stroke: s.webkitTextStrokeColor,
          width: parseFloat(s.webkitTextStrokeWidth),
          order: s.paintOrder,
          opacity: s.opacity,
        };
      }),
    selectors,
  );
  for (const el of result) {
    assert.ok(el.width >= 0.9, JSON.stringify(el));
    assert.ok(el.order.includes("stroke"), JSON.stringify(el));
    assert.equal(el.opacity, "1");
    assert.notEqual(el.color, el.stroke);
  }
  return result;
}
async function gradientMetrics(target, title, control) {
  return target.evaluate(
    ([title, control]) => {
      const ctx = document.createElement("canvas").getContext("2d");
      function rgba(value) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      }
      const word = getComputedStyle(document.querySelector(title));
      const button = getComputedStyle(document.querySelector(control));
      const icon = getComputedStyle(document.querySelector("svg"));
      const edge = getComputedStyle(
        document.querySelector(".mini-shell, .app-shell"),
        "::after",
      );
      return {
        strength: Number(
          document.documentElement.style.getPropertyValue(
            "--readability-strength",
          ),
        ),
        title: rgba(word.color),
        stroke: parseFloat(word.webkitTextStrokeWidth),
        opacity: word.opacity,
        button: rgba(button.borderColor),
        icon: rgba(icon.color),
        iconFilter: icon.filter,
        edge: rgba(edge.borderColor),
      };
    },
    [title, control],
  );
}
function assertLinear(points, titleWidth) {
  const start = points[0],
    end = points.at(-1);
  for (const sample of points) {
    const t = sample.strength;
    assert.ok(
      Math.abs(sample.stroke - titleWidth * t) < 0.0001,
      JSON.stringify(sample),
    );
    assert.equal(sample.opacity, "1");
    assert.ok(Math.abs(sample.edge[3] - 255 * t) <= 1);
    for (const key of ["title", "button", "icon"])
      for (let i = 0; i < 3; i++)
        assert.ok(
          Math.abs(
            sample[key][i] - (start[key][i] * (1 - t) + end[key][i] * t),
          ) <= 2,
          JSON.stringify({ key, sample, start, end }),
        );
  }
}
async function backdrop(css, text = "") {
  currentBackdrop = { css, text };
  await app.evaluate(
    async ({ BrowserWindow }, { id, css, text }) =>
      BrowserWindow.fromId(id).webContents.executeJavaScript(
        `document.body.style.background=${JSON.stringify(css)};document.querySelector('div').textContent=${JSON.stringify(text)};`,
      ),
    { id: bgId, css, text },
  );
}
async function show(which) {
  await app.evaluate(
    ({ BrowserWindow }, { mainId, miniId, bgId, which }) => {
      BrowserWindow.fromId(bgId).show();
      BrowserWindow.fromId(bgId).moveTop();
      for (const [name, id] of [
        ["main", mainId],
        ["mini", miniId],
      ]) {
        const w = BrowserWindow.fromId(id);
        if (name === which) {
          w.show();
          w.moveTop();
          w.focus();
        } else w.hide();
      }
    },
    { mainId, miniId, bgId, which },
  );
  await new Promise((r) => setTimeout(r, 500));
}
async function native(name, id) {
  await new Promise((r) => setTimeout(r, 350));
  const base64 = await app.evaluate(
    async ({ BrowserWindow, desktopCapturer, screen }, id) => {
      const w = BrowserWindow.fromId(id),
        b = w.getBounds(),
        d = screen.getDisplayMatching(b);
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: {
          width: Math.round(d.bounds.width * d.scaleFactor),
          height: Math.round(d.bounds.height * d.scaleFactor),
        },
      });
      const source = sources.find((s) => s.display_id === String(d.id));
      if (!source || source.thumbnail.isEmpty()) return null;
      const size = source.thumbnail.getSize(),
        sx = size.width / d.bounds.width,
        sy = size.height / d.bounds.height;
      return source.thumbnail
        .crop({
          x: Math.round((b.x - d.bounds.x - 12) * sx),
          y: Math.round((b.y - d.bounds.y - 12) * sy),
          width: Math.round((b.width + 24) * sx),
          height: Math.round((b.height + 24) * sy),
        })
        .toPNG()
        .toString("base64");
    },
    id,
  );
  if (!base64) {
    // A locked/unavailable Windows desktop can return an empty thumbnail.
    // Render only the test backdrop behind the real UI, and report the fallback.
    const target = id === mainId ? page : mini;
    await target.evaluate(({ css, text }) => {
      const bg = document.createElement("div");
      bg.id = "readability-test-backdrop";
      bg.style.cssText =
        "position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;font:900 44px/1.5 sans-serif;white-space:pre-wrap;color:white;text-shadow:2px 2px black";
      bg.style.background = css;
      bg.textContent = text;
      document.body.prepend(bg);
    }, currentBackdrop);
    try {
      await target.screenshot({
        path: path.join(out, name + ".png"),
        animations: "disabled",
      });
    } finally {
      await target.evaluate(() =>
        document.getElementById("readability-test-backdrop")?.remove(),
      );
    }
    renderedCaptures++;
    return;
  }
  nativeCaptures++;
  fs.writeFileSync(
    path.join(out, name + ".png"),
    Buffer.from(base64, "base64"),
  );
}
try {
  await launch();
  const initial = await saved();
  await settings();
  assert.equal(await page.locator(".theme-column").count(), 2);
  assert.equal(
    await page
      .locator('.theme-column[aria-label="深色主题"]')
      .getByRole("radio", { name: "静泊", exact: true })
      .count(),
    1,
  );
  await page.getByRole("radio", { name: "静泊", exact: true }).click();
  const alpha = page.getByRole("slider", { name: "窗口透明度", exact: true });
  await alpha.press("Home");
  assert.equal(await alpha.getAttribute("min"), ".05");
  assert.equal(await alpha.inputValue(), "0.05");
  assert.equal((await saved()).windowAppearance.main.opacity, 0.05);
  assert.equal((await saved()).windowAppearance.mini.opacity, 1);
  await shot("01-harbor-normal-theme-low-alpha");
  const opened = app.waitForEvent("window");
  await page.getByRole("button", { name: "学习", exact: true }).click();
  const start = page.getByRole("dialog", { name: "开始一轮学习", exact: true });
  await start.getByLabel("新词数量").fill("1");
  await start.getByLabel("复习数量").fill("0");
  await start.getByRole("button", { name: "开始学习", exact: true }).click();
  mini = await opened;
  mini.on("pageerror", (e) => errors.push(e.message));
  await mini.locator(".mini-word-line h1").waitFor();
  miniId = await app.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().endsWith("#mini"),
      ).id,
  );
  const task = await saved();
  await theme("harbor");
  const glyphs = await verify(mini, [
    ".mini-word-line h1",
    ".mini-meaning",
    ".mini-book",
    ".mini-progress-line",
    ".rate-button",
    ".rate-button kbd",
  ]);
  samples.push({ theme: "harbor", glyphs });
  assert.notEqual(
    await mini
      .locator(".mini-header svg")
      .first()
      .evaluate((el) => getComputedStyle(el).filter),
    "none",
  );
  const alphaPixels = await app.evaluate(
    async ({ BrowserWindow }, { mainId, miniId }) => {
      const result = {};
      for (const [name, id, x, y] of [
        ["main", mainId, 900, 90],
        // Sample the blank left padding; the right side now contains 标熟.
        ["mini", miniId, 8, 95],
      ]) {
        const w = BrowserWindow.fromId(id),
          im = await w.webContents.capturePage();
        result[name] = {
          nativeOpacity: w.getOpacity(),
          alpha: im.crop({ x, y, width: 1, height: 1 }).toBitmap()[3],
        };
      }
      return result;
    },
    { mainId, miniId },
  );
  for (const v of Object.values(alphaPixels)) {
    assert.equal(v.nativeOpacity, 1);
    assert.ok(v.alpha < 40, JSON.stringify(alphaPixels));
  }
  samples.push({ alphaPixels });
  checks.push(
    "静泊归入普通深色栏；5%透明度无保底抬高；文字/数字/图标轮廓独立不透明，两窗配置独立",
  );
  await page.getByRole("button", { name: "词库管理", exact: true }).click();
  bgId = await app.evaluate(
    async ({ BrowserWindow, screen }, { mainId, miniId }) => {
      const a = screen.getPrimaryDisplay().workArea,
        x = a.x + 30,
        y = a.y + 30;
      const bg = new BrowserWindow({
        x,
        y,
        width: 1100,
        height: 730,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        backgroundColor: "#fff",
        webPreferences: { contextIsolation: true, nodeIntegration: false },
      });
      await bg.loadURL(
        "data:text/html," +
          encodeURIComponent(
            "<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}div{font:900 44px/1.5 sans-serif;white-space:pre-wrap;color:white;text-shadow:2px 2px black}</style><div></div>",
          ),
      );
      const main = BrowserWindow.fromId(mainId),
        mini = BrowserWindow.fromId(miniId);
      main.setBounds({ x: x + 40, y: y + 80, width: 960, height: 540 });
      mini.setBounds({ x: x + 240, y: y + 240, width: 560, height: 240 });
      main.setAlwaysOnTop(true);
      mini.setAlwaysOnTop(true);
      return bg.id;
    },
    { mainId, miniId },
  );
  const scenes = [
    ["white", "#fff", ""],
    ["black", "#000", ""],
    [
      "neon",
      "conic-gradient(#ff0033,#ffef00,#00ff70,#0044ff,#ff00dd,#ff0033)",
      "",
    ],
    [
      "checker",
      "repeating-conic-gradient(#fff 0 25%,#000 0 50%) 0 0 / 16px 16px",
      "",
    ],
    [
      "captions",
      "repeating-linear-gradient(30deg,#112035 0 60px,#efdcab 60px 100px,#ce2048 100px 150px,#24b9c6 150px 190px)",
      "快速变化的字幕 FAST VIDEO 012345\n".repeat(15),
    ],
  ];
  const ids = ["default", "lake", "youth-sea", "gilded", "carbon", "harbor"];
  await show("mini");
  await backdrop("#fff");
  for (const id of ids) {
    const miniPoints = [],
      mainPoints = [];
    for (const opacity of [
      1, 0.905, 0.81, 0.715, 0.62, 0.525, 0.46, 0.45, 0.44, 0.43, 0.335, 0.24,
      0.145, 0.05,
    ]) {
      await theme(id, opacity);
      miniPoints.push({
        opacity,
        ...(await gradientMetrics(mini, ".mini-word-line h1", ".rate-button")),
      });
      mainPoints.push({
        opacity,
        ...(await gradientMetrics(
          page,
          ".heading-text h1",
          ".button.secondary",
        )),
      });
      if (
        ["default", "harbor"].includes(id) &&
        [1, 0.715, 0.525, 0.46, 0.45, 0.44, 0.24, 0.05].includes(opacity)
      )
        await native(`00-gradient-${id}-${Math.round(opacity * 1000)}`, miniId);
    }
    assertLinear(miniPoints, 2.4);
    assertLinear(mainPoints, 1.6);
    samples.push({
      theme: id,
      gradient: { mini: miniPoints, main: mainPoints },
    });
  }
  checks.push(
    "六主题、两窗从100%至5%连续采样；字色、描边、图标/窗口轮廓与按钮边缘按同一线性强度变化，46%/45%/44%无模式切换",
  );
  for (const id of ids) {
    await theme(id);
    await verify(mini, [".mini-word-line h1", ".mini-meaning", ".rate-button"]);
    for (const [name, css, text] of scenes) {
      await backdrop(css, text);
      await native(`02-${id}-mini-${name}`, miniId);
    }
  }
  await show("main");
  for (const id of ids) {
    await theme(id);
    await verify(page, [
      ".heading-text h1",
      ".book-info h2",
      ".book-progress",
      ".pagination",
    ]);
    for (const [name, css, text] of scenes.filter(([n]) =>
      ["white", "black", "captions"].includes(n),
    )) {
      await backdrop(css, text);
      await native(`03-${id}-main-${name}`, mainId);
    }
  }
  await theme("harbor");
  await backdrop("#fff");
  await settings();
  const opacitySlider = page.getByRole("slider", {
    name: "窗口透明度",
    exact: true,
  });
  await opacitySlider.press("End");
  const dragBox = await opacitySlider.boundingBox();
  const dragSamples = [];
  for (const direction of ["down", "up"]) {
    const reverse = direction === "up";
    const startX = dragBox.x + (reverse ? 7 : dragBox.width - 7);
    const endX = dragBox.x + (reverse ? dragBox.width - 7 : 7);
    const y = dragBox.y + dragBox.height / 2;
    await page.mouse.move(startX, y);
    await page.mouse.down();
    let previous = reverse ? 0.05 : 1;
    for (let step = 0; step <= 19; step++) {
      await page.mouse.move(startX + ((endX - startX) * step) / 19, y);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const opacity = Number(await opacitySlider.inputValue());
      const metrics = await gradientMetrics(
        page,
        ".heading-text h1",
        ".button.secondary",
      );
      assert.ok(Math.abs(metrics.strength - (1 - opacity) / 0.95) < 0.000001);
      assert.ok(reverse ? opacity >= previous : opacity <= previous);
      assert.equal((await saved()).windowAppearance.mini.opacity, 0.05);
      dragSamples.push({ direction, opacity, ...metrics });
      previous = opacity;
    }
    await page.mouse.up();
    assert.equal(Number(await opacitySlider.inputValue()), reverse ? 1 : 0.05);
  }
  samples.push({ sliderDrag: dragSamples });
  checks.push(
    "真实滑条指针往返拖动100%→5%→100%，效果实时跟随，无阈值翻转、滞后或对另一窗口的影响",
  );
  await opacitySlider.press("Home");
  await native("04-settings-white", mainId);
  await page.getByRole("combobox", { name: "中文字体", exact: true }).click();
  await native("05-dropdown-white", mainId);
  await page.getByRole("option", { name: "系统黑体", exact: true }).click();
  await page.evaluate(() => {
    window.originalFontLoad = document.fonts.load.bind(document.fonts);
    document.fonts.load = () =>
      new Promise((resolve, reject) => {
        window.rejectFont = reject;
      });
  });
  await page.getByRole("combobox", { name: "中文字体", exact: true }).click();
  await page.getByRole("option", { name: "朱雀仿宋", exact: true }).click();
  await page.getByText("载入字体", { exact: true }).waitFor();
  await native("05a-font-waiting-white", mainId);
  await page.evaluate(() => window.rejectFont(new Error("Test font failure")));
  await page.getByText("字体载入失败", { exact: true }).waitFor();
  await verify(page, [".font-load-status", ".font-load-status button"]);
  await native("05b-font-failure-white", mainId);
  await page.evaluate(() => {
    document.fonts.load = window.originalFontLoad;
  });
  await page.getByRole("button", { name: "重试", exact: true }).click();
  await page.waitForFunction(
    () => document.documentElement.dataset.chineseFont === "zhuque",
  );
  await native("05c-zhuque-white", mainId);
  await page.getByRole("combobox", { name: "中文字体", exact: true }).click();
  await page.getByRole("option", { name: "系统黑体", exact: true }).click();
  await page.getByRole("button", { name: "状态与快捷键", exact: true }).click();
  await native("06-shortcuts-white", mainId);
  await show("mini");
  await mini
    .getByRole("button", { name: "切换小窗口置顶", exact: true })
    .click();
  assert.equal(
    await mini
      .getByRole("button", { name: "切换小窗口置顶", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await native("07-pin-solid-white", miniId);
  await mini
    .getByRole("button", { name: "切换小窗口置顶", exact: true })
    .click();
  // Restore capture stacking only; the saved pin preference remains false.
  await app.evaluate(
    ({ BrowserWindow }, id) => BrowserWindow.fromId(id).setAlwaysOnTop(true),
    miniId,
  );
  await show("mini");
  await mini.locator(".rate-button.rate-3").click();
  await mini.locator(".answer-option").first().waitFor();
  await native("08-quiz-white", miniId);
  await backdrop("#000");
  await native("08-quiz-black", miniId);
  const quiz = await saved();
  await theme("default", 1);
  assert.equal(
    await mini.locator("html").getAttribute("data-readability"),
    "progressive",
  );
  assert.equal(
    await mini
      .locator(".answer-option")
      .first()
      .evaluate((el) => getComputedStyle(el).webkitTextStrokeWidth),
    "0px",
  );
  await theme("harbor", 0.05);
  const final = await saved();
  assert.deepEqual(final.session, quiz.session);
  assert.deepEqual(final.records, task.records);
  checks.push(
    "六主题在白、黑、霓虹色、细棋盘和字幕下原生桌面截图；主窗、设置、下拉框、快捷键、小窗学习与巩固、置顶实心状态；字体载入等待、失败与重试",
  );
  await theme("harbor", 1);
  await show("main");
  await settings();
  await page.locator(".theme-column").last().scrollIntoViewIfNeeded();
  await native("09-harbor-normal-opaque", mainId);
  await theme("harbor", 0.05);
  await app.close();
  app = null;
  await launch();
  assert.equal((await saved()).windowAppearance.main.opacity, 0.05);
  assert.equal((await saved()).windowAppearance.main.theme, "harbor");
  assert.equal(
    await page.locator("html").getAttribute("data-readability"),
    "progressive",
  );
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify(
      {
        passed: true,
        checks,
        samples,
        captures: { native: nativeCaptures, rendered: renderedCaptures },
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify(
      {
        passed: true,
        checks,
        captures: { native: nativeCaptures, rendered: renderedCaptures },
        evidence: out,
      },
      null,
      2,
    ),
  );
} finally {
  await app?.close();
}

import { _electron as electron } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import extract from "@electron-internal/extract-zip";
import * as asar from "@electron/asar";
import { NtExecutable, NtExecutableResource } from "resedit";
import { filesIn, sha256 } from "../../scripts/packaging/archive.mjs";
const root = path.resolve(import.meta.dirname, "../.."),
  release = path.join(root, "release");
const zip = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(
      release,
      JSON.parse(
        fs.readFileSync(path.join(release, "latest-release.json"), "utf8"),
      ).archive,
    );
const id = crypto.randomUUID(),
  relocated = path.join(root, ".runtime", `打包验证 空格 & ${id}`),
  out = path.join(root, "evidence/package");
fs.mkdirSync(relocated, { recursive: true });
fs.mkdirSync(out, { recursive: true });
await extract(zip, { dir: relocated });
const appDir = path.join(relocated, "word-laplace"),
  executable = path.join(appDir, "word-laplace.exe"),
  manifest = JSON.parse(
    fs.readFileSync(path.join(appDir, "manifest.json"), "utf8"),
  );
const checks = [],
  errors = [];
assert.deepEqual(
  filesIn(appDir)
    .filter((file) => file !== "manifest.json")
    .sort(),
  manifest.files.map((file) => file.path).sort(),
);
for (const file of manifest.files) {
  assert.equal(fs.statSync(path.join(appDir, file.path)).size, file.bytes);
  assert.equal(
    await sha256(path.join(appDir, file.path)),
    file.sha256,
    file.path,
  );
}
const archive = path.join(appDir, "resources/app.asar"),
  packed = asar.listPackage(archive).map(name => name.replaceAll("\\", "/"));
assert.ok(packed.includes("/electron/main.cjs"));
assert.ok(packed.includes("/dist/index.html"));
for (const iconName of ["app-icon.png", "tray.png"]) {
  assert.deepEqual(
    asar.extractFile(archive, `dist/${iconName}`),
    fs.readFileSync(path.join(root, "public", iconName)),
    `${iconName} must match the generated W. artwork`,
  );
}
assert.equal(
  packed.some((name) =>
    /^\/(?:demo_v1|data|tests|scripts|node_modules|\.runtime|\.cache|evidence)(?:\/|$)/.test(
      name,
    ),
  ),
  false,
);
const resources = NtExecutableResource.from(
  NtExecutable.from(fs.readFileSync(executable)),
);
const ico = fs.readFileSync(path.join(root, "build/app.ico")),
  count = ico.readUInt16LE(4),
  entry = 6 + (count - 1) * 16,
  icon = ico.subarray(
    ico.readUInt32LE(entry + 12),
    ico.readUInt32LE(entry + 12) + ico.readUInt32LE(entry + 8),
  );
assert.ok(
  resources.entries.some(
    (item) => item.type === 3 && Buffer.from(item.bin).equals(icon),
  ),
  "Executable must contain the generated W. icon",
);
assert.equal(fs.existsSync(path.join(appDir, "data")), false);
checks.push(
  "ZIP extracted to a Chinese/spaces/& path; every file hash matches manifest; ASAR allowlist excludes prototype, test fixtures and user data; PE contains W. icon",
);
const marker = "--laplace-check-instance=" + id,
  env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.LAPACE_DEV_URL;
delete env.LAPACE_RUNTIME;
delete env.LAPACE_DEMO_RUNTIME;
delete env.LAPACE_TEST_SEED;
let app, page, mini, runtime;
async function launch() {
  app = await electron.launch({
    executablePath: executable,
    args: [marker],
    env,
  });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("heading", { name: "词库", exact: true }).waitFor();
}
const saved = () => page.evaluate(() => window.desktop.load());
async function shot(name, target = page) {
  await target.locator(".toast").waitFor({ state: "hidden" });
  await target.screenshot({
    path: path.join(out, name + ".png"),
    animations: "disabled",
    omitBackground: true,
  });
}
try {
  await launch();
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true);
  assert.equal(await app.evaluate(({ app }) => app.getVersion()), manifest.version);
  runtime = path.dirname(
    await app.evaluate(({ app }) => app.getPath("userData")),
  );
  const initial = await saved();
  assert.equal(initial.records.length, 0);
  assert.deepEqual(initial.progress, {});
  assert.ok(initial.books.every((book) => book.learned === 0));
  await shot("01-clean-application");
  await page
    .getByRole("button", { name: "关于 word-laplace", exact: true })
    .click();
  const about = page.getByRole("dialog");
  assert.doesNotMatch(await about.textContent(), /原型|示例|demo_v1/);
  assert.equal(await about.locator("details").getAttribute("open"), null);
  await about.locator("summary").click();
  await about.getByText(`版本 ${manifest.version}`, { exact: true }).waitFor();
  await about.locator("summary").click();
  await shot("02-about-application");
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  const mainId = await app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].id,
  );
  await app.evaluate(
    ({ BrowserWindow }, id) => BrowserWindow.fromId(id).minimize(),
    mainId,
  );
  const duplicate = spawn(executable, [marker], {
    env,
    windowsHide: true,
    stdio: "ignore",
  });
  const exit = await Promise.race([
    new Promise((resolve, reject) => {
      duplicate.once("exit", resolve);
      duplicate.once("error", reject);
    }),
    new Promise((_, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Duplicate process did not exit")),
        12000,
      );
      timer.unref();
    }),
  ]);
  assert.equal(exit, 0);
  assert.deepEqual(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => ({
        id: win.id,
        visible: win.isVisible(),
        minimized: win.isMinimized(),
      })),
    ),
    [{ id: mainId, visible: true, minimized: false }],
  );
  checks.push(
    "standalone packaged app starts with zero fake progress/history; About is updated and collapsed; repeated OS process restores exactly one existing window",
  );
  await page.getByRole("button", { name: "学习", exact: true }).click();
  await page.getByLabel("新词数量", { exact: true }).fill("1");
  await page.getByLabel("复习数量", { exact: true }).fill("0");
  const opened = app.waitForEvent("window");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "开始学习", exact: true })
    .click();
  mini = await opened;
  mini.on("pageerror", (e) => errors.push(e.message));
  await mini.locator(".mini-word-line h1").waitFor();
  await mini.getByRole("button", { name: "4 已经牢记", exact: false }).click();
  await mini.locator(".quiz-answers").waitFor();
  const header = mini.locator(".mini-header");
  const hint = header.locator(".mini-task-prompt");
  const end = header.getByRole("button", { name: "结束学习", exact: true });
  const pin = header.getByRole("button", { name: "切换小窗口置顶", exact: true });
  const [hintBox, endBox, pinBox] = await Promise.all([
    hint.boundingBox(),
    end.boundingBox(),
    pin.boundingBox(),
  ]);
  assert.ok(
    hintBox && endBox && pinBox,
    "小窗顶栏应显示答题提示、结束学习和置顶",
  );
  const hintGap = endBox.x - (hintBox.x + hintBox.width);
  const pinGap = pinBox.x - (endBox.x + endBox.width);
  assert.ok(
    hintGap >= 0 && hintGap < 16,
    `答题提示应位于结束学习左侧，实际间距 ${hintGap}px`,
  );
  assert.ok(
    pinGap >= 0 && pinGap < 16,
    `结束学习应紧邻置顶左侧，实际间距 ${pinGap}px`,
  );
  const border = await hint.evaluate((el) => {
    const c = getComputedStyle(el);
    return [
      c.borderTopWidth,
      c.borderLeftWidth,
      c.borderRightWidth,
      c.borderBottomWidth,
    ];
  });
  assert.deepEqual(border, ["0px", "0px", "0px", "1px"]);
  assert.equal(
    await mini
      .locator(".mini-book")
      .evaluate((el) => getComputedStyle(el).borderTopWidth),
    "1px",
  );
  await shot("03-mini-underlined-prompt", mini);
  for (let i = 0; i < 2; i++) {
    await mini.locator('.mini-answer-bar[aria-busy="false"]').waitFor();
    const state = await saved(),
      q = state.session.questions[0],
      correct = q.direction === "foreign" ? q.word.meaning : q.word.text;
    const options = mini.locator(".answer-option"),
      texts = await options.allTextContents();
    await options
      .nth(texts.findIndex((text) => text.slice(1).trim() === correct))
      .click();
  }
  await mini
    .getByRole("heading", { name: "本轮学习完成", exact: true })
    .waitFor();
  const complete = await saved();
  assert.equal(complete.records.length, 1);
  assert.equal(
    Object.values(complete.progress).filter((value) => value.learned).length,
    1,
  );
  await mini
    .getByRole("button", { name: "查看学习记录", exact: false })
    .click();
  await page.getByRole("heading", { name: "学习记录", exact: true }).waitFor();
  await shot("04-learning-report");
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "窗口配置", exact: true }).click();
  await page.getByRole("tab", { name: "小窗口", exact: true }).click();
  await page
    .getByRole("slider", { name: "字体大小", exact: true })
    .press("End");
  const words = JSON.parse(
      asar
        .extractFile(archive, path.join("dist", "data", "IELTS_Listen_Basic.json"))
        .toString(),
    ),
    word = words.toSorted((a, b) => b.meaning.length - a.meaning.length)[0];
  await page.evaluate(async (word) => {
    const state = await window.desktop.load(),
      card = { word, kind: "new", stage: 1 };
    state.session = {
      ...state.session,
      id: crypto.randomUUID(),
      mode: "learn",
      phase: "learn",
      bookId: "IELTS_Listen_Basic",
      bookName: "雅思听力基础",
      all: [card],
      queue: [card],
      completed: [],
      questions: [],
      answers: [],
    };
    await window.desktop.save(state);
  }, word);
  await mini
    .locator(".mini-word-line h1")
    .filter({ hasText: word.text })
    .waitFor();
  await shot("05-long-definition-large-font", mini);
  assert.equal(
    await mini
      .locator(".mini-progress-line")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          document.querySelector(".mini-answer-bar").getBoundingClientRect()
            .top,
      ),
    true,
  );
  // Give this recovery scenario a backup of the exact checkpoint being checked.
  await page.evaluate(async () => {
    const checkpoint = await window.desktop.load();
    await window.desktop.save(checkpoint);
    await window.desktop.save(checkpoint);
  });
  await app.close();
  app = null;
  // Compare with what was actually persisted. JSON omits undefined fields.
  const stateFile = path.join(runtime, "state.json");
  const stored = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  assert.deepEqual(
    JSON.parse(fs.readFileSync(stateFile + ".backup", "utf8")),
    stored,
  );
  // This fixture has no completed reviews. A missing count migrates to zero;
  // explicit counts and every other persisted field must still match exactly.
  const expectedProgress = Object.fromEntries(
    Object.entries(stored.progress).map(([id, progress]) => [
      id,
      { reviewCount: 0, ...progress },
    ]),
  );
  fs.writeFileSync(stateFile, "damaged-json-for-recovery-check");
  await launch();
  const recovered = await saved();
  assert.deepEqual(recovered.session, stored.session);
  assert.deepEqual(recovered.progress, expectedProgress);
  assert.deepEqual(recovered.records, stored.records);
  assert.ok(
    fs
      .readdirSync(runtime)
      .some((name) => name.startsWith("state.json.corrupt-")),
  );
  await page
    .getByRole("status")
    .filter({ hasText: "已从备份恢复学习数据" })
    .waitFor();
  checks.push(
    "learning/dual-direction quiz/report work in standalone app; main/mini share state; underlined prompt, end learning, and pin appear in order; long real definition stays scrollable with fixed progress/actions; valid backup restores damaged JSON without losing task/history",
  );
  assert.deepEqual(errors, []);
  assert.equal(fs.existsSync(path.join(appDir, "data")), false);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify(
      {
        passed: true,
        archive: path.basename(zip),
        sha256: await sha256(zip),
        checks,
        rendererErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Packaged ZIP, icon, relocated app, single instance, learning flow and recovery passed.",
  );
} catch (error) {
  await page
    ?.screenshot({ path: path.join(out, "failure.png") })
    .catch(() => {});
  throw error;
} finally {
  if (app) await app.close();
}

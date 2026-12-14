import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "evidence/storage");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(root, ".runtime"), { recursive: true });
const runtime = fs.mkdtempSync(path.join(root, ".runtime", "storage-ui-"));
const env = { ...process.env, LAPACE_RUNTIME: runtime };
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "LAPACE_TEST_SEED",
  "LAPACE_DEV_URL",
  "LAPACE_DEMO_RUNTIME",
])
  delete env[key];
const file = path.join(runtime, "state.json");
const read = () => JSON.parse(fs.readFileSync(file, "utf8"));
const app = await electron.launch({ args: [root], env });
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(6500);
  const saved = () => page.evaluate(() => window.desktop.load());
  await page.getByRole("button", { name: "设置", exact: true }).click();
  const count = page.getByLabel("默认新词数量", { exact: true });
  await count.waitFor();
  const before = read();
  // Block atomic replacement without changing permissions or touching the user's data.
  const blocker = file + ".tmp";
  fs.mkdirSync(blocker);
  await count.fill("13");
  await page.locator(".save-error").waitFor();
  assert.deepEqual(read(), before);
  assert.deepEqual(await saved(), before);
  assert.equal(await count.inputValue(), "13");
  await page.screenshot({ path: path.join(out, "01-write-error.png") });
  fs.rmdirSync(blocker);
  await page
    .locator(".save-error")
    .getByRole("button", { name: "重试" })
    .click();
  await page.locator(".save-error").waitFor({ state: "hidden" });
  assert.equal(read().learningDefaults.newCount, 13);
  assert.deepEqual(read().progress, before.progress);
  await page.reload();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  assert.equal(await count.inputValue(), "13");
  await page.screenshot({ path: path.join(out, "02-recovered.png") });

  // A successful retry must update the native binding as well as the snapshot.
  await page.getByRole("button", { name: "状态与快捷键", exact: true }).click();
  const binding = () =>
    app.evaluate(({ globalShortcut }) =>
      globalShortcut.isRegistered("Ctrl+Alt+Shift+3"),
    );
  fs.mkdirSync(blocker);
  await page
    .getByRole("button", { name: "修改显示／隐藏主窗口快捷键" })
    .click();
  await page.keyboard.press("Control+Alt+Shift+Digit3");
  await page.locator(".save-error").waitFor();
  assert.equal((await saved()).shortcuts.hideMain, before.shortcuts.hideMain);
  assert.equal(await binding(), false);
  fs.rmdirSync(blocker);
  await page.locator(".save-error button").click();
  await page.locator(".save-error").waitFor({ state: "hidden" });
  assert.equal(read().shortcuts.hideMain, "Ctrl+Alt+Shift+3");
  assert.equal(
    await binding(),
    true,
    "Retry did not register the saved shortcut",
  );

  // A separate sandboxed browser window runs the renderer's local-storage fallback.
  const opened = app.waitForEvent("window");
  await app.evaluate(({ BrowserWindow }) => {
    const win = new BrowserWindow({ width: 960, height: 540, show: false });
    void win.loadURL(
      BrowserWindow.getAllWindows()
        .find((w) => w !== win)
        .webContents.getURL(),
    );
  });
  const web = await opened;
  web.setDefaultTimeout(6500);
  await web.getByRole("button", { name: "设置", exact: true }).waitFor();
  await web.evaluate(() =>
    localStorage.setItem("word-laplace-state-v1", "broken"),
  );
  await web.reload();
  await web.getByRole("alert").waitFor();
  assert.equal(
    await web.evaluate(() => localStorage.getItem("word-laplace-state-v1")),
    "broken",
  );
  await web.screenshot({ path: path.join(out, "03-read-error.png") });
  await web.evaluate(() => localStorage.removeItem("word-laplace-state-v1"));
  await web.getByRole("button", { name: "重试" }).click();
  await web.getByRole("button", { name: "设置", exact: true }).waitFor();
  assert.equal(read().learningDefaults.newCount, 13);
  console.log(
    "Isolated write failure, real retry, reload and invalid startup data passed.",
  );
} finally {
  await app.close();
}
